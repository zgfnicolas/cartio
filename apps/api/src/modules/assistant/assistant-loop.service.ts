import type { AssistantQueryRequest } from '@cartio/shared';
import { z } from 'zod';
import type {
  AssistantToolExecution,
  AssistantToolExecutor,
  AssistantToolName,
} from './assistant-tools.ts';
import { ASSISTANT_TOOL_DEFINITIONS } from './assistant-tools.ts';
import type { AssistantModelAnswer } from './assistant-answer.schema.ts';
import {
  ASSISTANT_FINAL_INSTRUCTIONS,
  ASSISTANT_PLAN_PROMPT,
  ASSISTANT_REPAIR_INSTRUCTIONS,
  ASSISTANT_SYSTEM_PROMPT,
  ASSISTANT_TOOL_RESULTS_INTRO,
} from './assistant-prompt.ts';
import {
  createAssistantDeadline,
  raceWithAssistantDeadline,
  type AssistantDeadline,
} from './assistant-loop.deadline.ts';
import {
  byteLength,
  createErrorToolResult,
  FINAL_COMPLETION_TOKENS,
  fitsContext,
  MAX_CALLS_PER_ROUND,
  MAX_TOOL_CALLS,
  MAX_TOOL_RESULT_BYTES,
  MAX_TOOL_ROUNDS,
  MIN_FALLBACK_BUDGET_MS,
  parseAnswer,
  parseToolArguments,
  PLAN_COMPLETION_TOKENS,
  PROVIDER_TIMEOUT_MS,
  REASONING_EFFORT,
  REPAIR_COMPLETION_TOKENS,
  serializeToolResult,
  TOOL_COMPLETION_TOKENS,
} from './assistant-loop.rules.ts';
import type { AssistantPlan } from './assistant-plan.schema.ts';
import {
  applyPlanPatch,
  fallbackPlan,
  needsRefinement,
  parsePlan,
  planToToolCall,
  usableClarification,
  type PlannedClarification,
} from './assistant-plan.rules.ts';
import {
  AssistantLoopError,
  mapProviderError,
  AssistantProviderError,
} from './assistant-loop.errors.ts';

export { AssistantLoopError } from './assistant-loop.errors.ts';

export type AssistantConversationMessage =
  | { role: 'system' | 'user'; content: string }
  | {
      role: 'assistant';
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }>;
    }
  | { role: 'tool'; tool_call_id: string; content: string };

export type AssistantCompletionTool = {
  type: 'function';
  function: {
    name: AssistantToolName;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type AssistantCompletionRequest = {
  model: string;
  messages: AssistantConversationMessage[];
  maxCompletionTokens: number;
  tools?: AssistantCompletionTool[];
  toolChoice?: 'auto' | 'none';
  parallelToolCalls?: boolean;
  responseFormat?: { type: 'json_object' };
  reasoningEffort?: 'low' | 'medium' | 'high';
};

export type AssistantCompletionResponse = {
  message: {
    content: string | null;
    toolCalls: Array<{ id: string; name: string; arguments: string }>;
  };
  usage?: { promptTokens: number; completionTokens: number };
};

export type AssistantCompletionClient = {
  createChatCompletion: (
    request: AssistantCompletionRequest,
    options: { signal: AbortSignal; timeout: number; maxRetries: 0 },
  ) => Promise<AssistantCompletionResponse>;
};

export type AssistantLoopResult = {
  answer: AssistantModelAnswer;
  /** Plan de la pregunta (#276); falta si el modelo no devolvió uno válido o no se planifica. */
  plan?: AssistantPlan;
  /** Repregunta con opciones validadas (#278): el bucle corta sin buscar ni redactar. */
  clarification?: PlannedClarification;
  toolResults: AssistantToolExecution[];
  toolsUsed: AssistantToolName[];
  toolFailures: boolean;
  rounds: number;
  toolCalls: number;
  usage: { promptTokens: number; completionTokens: number };
};

/** Conversación corta de la pestaña (#278). */
export type AssistantConversation = {
  /** Bloque de datos con el contexto ya validado por el servidor (RN-30). */
  contextBlock?: string | undefined;
  /** `false` cuando ya hubo dos repreguntas seguidas (RN-31): la vuelta tiene que resolver. */
  allowClarification?: boolean | undefined;
};

export type AssistantProgressPhase = 'searching' | 'generating' | 'validating';
export type AssistantProgressHandler = (
  phase: AssistantProgressPhase,
  // Herramienta que el servidor está ejecutando; solo viaja con `searching` (#264).
  detail?: { tool: AssistantToolName },
) => void | Promise<void>;

type AssistantLoopDeps = {
  client: AssistantCompletionClient;
  tools: AssistantToolExecutor;
  model: string;
  fallbackModel: string;
  deadlineMs?: number;
  now?: () => number;
  /** Primera llamada con el plan de la pregunta (#276). Sin plan, el modelo elige las herramientas. */
  planning?: boolean;
};

type ModelState = {
  model: string;
  fallbackUsed: boolean;
};

type CompletionTemplate = Omit<AssistantCompletionRequest, 'model'>;

const modelTools = ASSISTANT_TOOL_DEFINITIONS.map((definition) => ({
  type: 'function' as const,
  function: {
    name: definition.name,
    description: definition.description,
    // Esquema de entrada: los campos con `.default()` no van en `required`. Groq valida los
    // argumentos contra este esquema y rechaza con `tool_use_failed` si falta alguno (#254).
    parameters: z.toJSONSchema(definition.parameters, { io: 'input' }),
  },
}));

function parseToolContent(content: string): unknown {
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return content;
  }
}

// El paso final no lleva el historial de tool_calls: con él, gpt-oss intenta otra llamada y Groq
// la rechaza con 400 porque el pedido ya no trae herramientas (#256). Los resultados van en un
// solo mensaje de datos (RN-30); el `<` se escapa para que una reseña no cierre el bloque.
function toFinalMessages(
  messages: AssistantCompletionRequest['messages'],
): AssistantCompletionRequest['messages'] {
  const toolNames = new Map<string, string>();
  const results: Array<{ tool: string; result: unknown }> = [];
  const conversation: AssistantCompletionRequest['messages'] = [];
  for (const message of messages) {
    if (message.role === 'assistant' && message.tool_calls) {
      for (const call of message.tool_calls) toolNames.set(call.id, call.function.name);
    } else if (message.role === 'tool') {
      results.push({
        // Defensa: el bucle solo agrega un mensaje tool después de su tool_call.
        tool: toolNames.get(message.tool_call_id) ?? 'unknown',
        result: parseToolContent(message.content),
      });
    } else {
      conversation.push(message);
    }
  }
  if (results.length > 0) {
    const data = JSON.stringify(results).replaceAll('<', '\\u003c');
    conversation.push({
      role: 'user',
      content: `${ASSISTANT_TOOL_RESULTS_INTRO}\n<tool_results>\n${data}\n</tool_results>`,
    });
  }
  return conversation;
}

function shouldExposeDistanceToModel(name: AssistantToolName, rawArgs: unknown): boolean {
  if (typeof rawArgs !== 'object' || rawArgs === null) return false;
  const record = rawArgs as Record<string, unknown>;
  if (name === 'search_merchants') return record.near === true;
  if (name === 'search_menu_items') return record.near === true || record.sort === 'distance';
  return false;
}

function omitDistance<T extends { distanceMeters?: number }>(row: T): Omit<T, 'distanceMeters'> {
  const copy = { ...row };
  delete copy.distanceMeters;
  return copy;
}

// RNF-09: Groq solo recibe distancias cuando la búsqueda filtra u ordena por cercanía;
// las tarjetas del servidor conservan `distanceMeters` en `result.toolResults`.
function stripDistanceForModel(execution: AssistantToolExecution): AssistantToolExecution {
  if (!execution.ok) return execution;
  if (execution.tool === 'search_merchants') {
    return {
      ...execution,
      result: { results: execution.result.results.map(omitDistance) },
    };
  }
  if (execution.tool === 'search_menu_items') {
    return {
      ...execution,
      result: { results: execution.result.results.map(omitDistance) },
    };
  }
  return execution;
}

function getToolName(name: string): AssistantToolName | undefined {
  return ASSISTANT_TOOL_DEFINITIONS.find((definition) => definition.name === name)?.name;
}

function addUsage(
  total: AssistantLoopResult['usage'],
  response: AssistantCompletionResponse,
): void {
  total.promptTokens += response.usage?.promptTokens ?? 0;
  total.completionTokens += response.usage?.completionTokens ?? 0;
}

export function createAssistantLoopService({
  client,
  tools,
  model,
  fallbackModel,
  deadlineMs = 20_000,
  now = () => performance.now(),
  planning = true,
}: AssistantLoopDeps) {
  async function complete(
    request: CompletionTemplate,
    state: ModelState,
    deadline: AssistantDeadline,
  ): Promise<AssistantCompletionResponse> {
    deadline.assertActive();
    const timeout = Math.min(PROVIDER_TIMEOUT_MS, deadline.remainingMs());
    if (timeout <= 0) throw new AssistantLoopError('deadline_exceeded');
    const options = { signal: deadline.signal, timeout, maxRetries: 0 as const };

    try {
      return await raceWithAssistantDeadline(
        client.createChatCompletion({ ...request, model: state.model }, options),
        deadline,
      );
    } catch (error) {
      deadline.assertActive();
      const mappedError = mapProviderError(error);
      const isTransient = error instanceof AssistantProviderError && error.reason === 'transient';
      if (
        state.model === model &&
        !state.fallbackUsed &&
        isTransient &&
        deadline.remainingMs() > MIN_FALLBACK_BUDGET_MS
      ) {
        state.fallbackUsed = true;
        state.model = fallbackModel;
        deadline.assertActive();
        const fallbackTimeout = Math.min(PROVIDER_TIMEOUT_MS, deadline.remainingMs());
        try {
          return await raceWithAssistantDeadline(
            client.createChatCompletion(
              { ...request, model: fallbackModel },
              { ...options, timeout: fallbackTimeout },
            ),
            deadline,
          );
        } catch (fallbackError) {
          deadline.assertActive();
          throw mapProviderError(fallbackError);
        }
      }
      throw mappedError;
    }
  }

  async function executeToolCall(
    call: AssistantCompletionResponse['message']['toolCalls'][number],
    roundIndex: number,
    totalCalls: number,
    input: AssistantQueryRequest,
    deadline: AssistantDeadline,
  ): Promise<{ execution: AssistantToolExecution; modelContent: string; failed: boolean }> {
    const name = getToolName(call.name);
    if (roundIndex >= MAX_CALLS_PER_ROUND || totalCalls >= MAX_TOOL_CALLS) {
      const execution = createErrorToolResult('tool_limit');
      return { execution, modelContent: '{"error":"tool_limit"}', failed: false };
    }
    const args = parseToolArguments(call.arguments);
    if (!name) {
      const execution = createErrorToolResult('unknown_tool');
      return { execution, modelContent: serializeToolResult(execution), failed: false };
    }
    if (!args.ok) {
      const execution = createErrorToolResult('invalid_arguments');
      return { execution, modelContent: serializeToolResult(execution), failed: false };
    }

    deadline.assertActive();
    const execution = await raceWithAssistantDeadline(
      tools.execute(name, args.value, input.location ? { location: input.location } : {}),
      deadline,
    );
    if (!execution.ok) {
      return {
        execution,
        modelContent: serializeToolResult(execution),
        failed: execution.error === 'tool_unavailable',
      };
    }

    const modelExecution = shouldExposeDistanceToModel(name, args.value)
      ? execution
      : stripDistanceForModel(execution);
    const modelContent = serializeToolResult(modelExecution);
    if (byteLength(modelContent) > MAX_TOOL_RESULT_BYTES) {
      const bounded = createErrorToolResult('result_too_large');
      return { execution: bounded, modelContent: serializeToolResult(bounded), failed: false };
    }
    return { execution, modelContent, failed: false };
  }

  async function generateAnswer(
    messages: AssistantCompletionRequest['messages'],
    state: ModelState,
    deadline: AssistantDeadline,
    usage: AssistantLoopResult['usage'],
  ): Promise<AssistantModelAnswer> {
    messages.push({ role: 'user', content: ASSISTANT_FINAL_INSTRUCTIONS });
    let response = await complete(
      {
        messages,
        maxCompletionTokens: FINAL_COMPLETION_TOKENS,
        responseFormat: { type: 'json_object' },
        // Solo acá: en las rondas de herramientas, con esfuerzo bajo el modelo intentaba llamar a una
        // herramienta inexistente (`json`) y Groq la rechazaba (#260).
        reasoningEffort: REASONING_EFFORT,
      },
      state,
      deadline,
    );
    addUsage(usage, response);
    let parsed = parseAnswer(response.message.content);
    if (parsed) return parsed;

    messages.push({ role: 'assistant', content: response.message.content ?? '' });
    messages.push({ role: 'user', content: ASSISTANT_REPAIR_INSTRUCTIONS });
    if (!fitsContext({ messages })) throw new AssistantLoopError('context_too_large');
    response = await complete(
      {
        messages,
        maxCompletionTokens: REPAIR_COMPLETION_TOKENS,
        responseFormat: { type: 'json_object' },
        reasoningEffort: REASONING_EFFORT,
      },
      state,
      deadline,
    );
    addUsage(usage, response);
    parsed = parseAnswer(response.message.content);
    if (!parsed) throw new AssistantLoopError('invalid_response');
    return parsed;
  }

  async function requestPlan(
    question: string,
    contextBlock: string | undefined,
    state: ModelState,
    deadline: AssistantDeadline,
    result: AssistantLoopResult,
  ): Promise<AssistantPlan | undefined> {
    const response = await complete(
      {
        messages: [
          { role: 'system', content: ASSISTANT_PLAN_PROMPT },
          ...(contextBlock ? [{ role: 'user' as const, content: contextBlock }] : []),
          { role: 'user', content: question },
        ],
        maxCompletionTokens: PLAN_COMPLETION_TOKENS,
        responseFormat: { type: 'json_object' },
        reasoningEffort: REASONING_EFFORT,
      },
      state,
      deadline,
    );
    addUsage(result.usage, response);
    // Un plan inválido no es un error: el modelo elige las herramientas como antes.
    return parsePlan(response.message.content);
  }

  // Ejecuta una ronda de llamadas (la del modelo o la del plan) y las agrega a la conversación.
  async function applyToolCalls(
    calls: AssistantCompletionResponse['message']['toolCalls'],
    assistantContent: string | null,
    messages: AssistantCompletionRequest['messages'],
    result: AssistantLoopResult,
    input: AssistantQueryRequest,
    deadline: AssistantDeadline,
    onProgress: AssistantProgressHandler | undefined,
  ): Promise<void> {
    result.rounds += 1;
    messages.push({
      role: 'assistant',
      content: assistantContent,
      tool_calls: calls.map(({ id, name, arguments: toolArguments }) => ({
        id,
        type: 'function',
        function: { name, arguments: toolArguments },
      })),
    });
    for (const [index, call] of calls.entries()) {
      const priorToolCalls = result.toolCalls;
      if (index < MAX_CALLS_PER_ROUND && priorToolCalls < MAX_TOOL_CALLS) {
        result.toolCalls += 1;
      }
      const name = getToolName(call.name);
      // RN-30: solo se informa el nombre de una herramienta que el servidor conoce y va a
      // ejecutar; un nombre inventado por el modelo nunca llega al cliente.
      if (index < MAX_CALLS_PER_ROUND && priorToolCalls < MAX_TOOL_CALLS && name) {
        await onProgress?.('searching', { tool: name });
      }
      const outcome = await executeToolCall(call, index, priorToolCalls, input, deadline);
      result.toolResults.push(outcome.execution);
      result.toolFailures ||= outcome.failed;
      if (
        index < MAX_CALLS_PER_ROUND &&
        priorToolCalls < MAX_TOOL_CALLS &&
        name &&
        !result.toolsUsed.includes(name)
      ) {
        result.toolsUsed.push(name);
      }
      const toolMessage = {
        role: 'tool' as const,
        tool_call_id: call.id,
        content: outcome.modelContent,
      };
      if (fitsContext({ messages: [...messages, toolMessage], tools: modelTools })) {
        messages.push(toolMessage);
      } else {
        result.toolResults[result.toolResults.length - 1] = createErrorToolResult('context_limit');
        messages.push({ ...toolMessage, content: '{"error":"context_limit"}' });
      }
    }
  }

  return {
    async run(
      input: AssistantQueryRequest,
      signal?: AbortSignal,
      onProgress?: AssistantProgressHandler,
      conversation: AssistantConversation = {},
    ): Promise<AssistantLoopResult> {
      const deadline = createAssistantDeadline(signal, now, deadlineMs);
      const { contextBlock, allowClarification = true } = conversation;
      const messages: AssistantCompletionRequest['messages'] = [
        { role: 'system', content: ASSISTANT_SYSTEM_PROMPT },
        ...(contextBlock ? [{ role: 'user' as const, content: contextBlock }] : []),
        { role: 'user', content: input.question },
      ];
      const state: ModelState = { model, fallbackUsed: false };
      const result: AssistantLoopResult = {
        answer: {
          answerable: false,
          message: '',
          recommendations: [],
        },
        toolResults: [],
        toolsUsed: [],
        toolFailures: false,
        rounds: 0,
        toolCalls: 0,
        usage: { promptTokens: 0, completionTokens: 0 },
      };

      try {
        let firstModelRound = 0;
        const patch = { clarificationAnswer: input.clarificationAnswer, refine: input.refine };
        const hasPatch = patch.clarificationAnswer !== undefined || patch.refine !== undefined;
        const requested = planning
          ? await requestPlan(input.question, contextBlock, state, deadline, result)
          : undefined;
        // Con un parche (respuesta a una repregunta o refinamiento) siempre hay plan: si el modelo no
        // devolvió uno válido se usa el mínimo, para que el filtro elegido igual se aplique.
        const base = requested ?? (planning && hasPatch ? fallbackPlan(input.question) : undefined);
        const plan = base && hasPatch ? applyPlanPatch(base, patch) : base;
        if (plan) result.plan = plan;
        // RN-30, RN-31: si el plan pide cercanía o distancia y falta la ubicación, cortamos antes
        // de repreguntar o gastar más rondas en Groq.
        if (plan && (plan.near || plan.sort === 'distance') && !input.location) {
          await onProgress?.('searching');
          result.toolResults.push(createErrorToolResult('location_unavailable'));
          result.answer = { answerable: false, message: '', recommendations: [] };
          return result;
        }
        // RN-31: se repregunta solo si la cuota lo permite y no se está contestando otra repregunta.
        const clarification =
          requested?.clarification && allowClarification && !hasPatch
            ? usableClarification(requested.clarification, input.location !== undefined)
            : undefined;
        if (clarification) {
          await onProgress?.('searching');
          result.clarification = clarification;
          return result;
        }
        if (plan) {
          const planned = planToToolCall(plan, input.question);
          // Se abre el stream recién con el plan aceptado (como con cualquier respuesta del proveedor).
          await onProgress?.('searching');
          if (!planned) {
            // out_of_scope: abstención sin herramientas ni más llamadas al modelo.
            result.answer = { answerable: false, message: '', recommendations: [] };
            return result;
          }
          // RN-31: esta es la primera de las tres rondas; la ejecuta el servidor, no el modelo.
          const call = {
            id: 'plan-1',
            name: planned.name,
            arguments: JSON.stringify(planned.arguments),
          };
          await applyToolCalls([call], null, messages, result, input, deadline, onProgress);
          firstModelRound = result.rounds;
          // Con resultados no hace falta otra ronda: se ahorra una llamada a Groq.
          const outcome = result.toolResults.at(-1);
          const resultCount =
            outcome?.ok && 'results' in outcome.result ? outcome.result.results.length : 1;
          if (!needsRefinement(plan, resultCount, result.toolFailures || outcome?.ok === false)) {
            firstModelRound = MAX_TOOL_ROUNDS;
          }
        }

        for (let round = firstModelRound; round < MAX_TOOL_ROUNDS; round += 1) {
          if (!fitsContext({ messages, tools: modelTools })) {
            throw new AssistantLoopError('context_too_large');
          }
          const response = await complete(
            {
              messages,
              maxCompletionTokens: TOOL_COMPLETION_TOKENS,
              tools: modelTools,
              toolChoice: 'auto',
              parallelToolCalls: false,
            },
            state,
            deadline,
          );
          addUsage(result.usage, response);
          const calls = response.message.toolCalls;
          if (calls.length === 0) break;

          // Sin ninguna herramienta conocida en la ronda igual se abre el stream con un estado
          // genérico; si no, cada llamada válida informa la suya antes de ejecutarse.
          if (calls.every((call) => getToolName(call.name) === undefined)) {
            await onProgress?.('searching');
          }
          await applyToolCalls(
            calls,
            response.message.content,
            messages,
            result,
            input,
            deadline,
            onProgress,
          );
        }

        const finalMessages = toFinalMessages(messages);
        if (!fitsContext({ messages: finalMessages })) {
          throw new AssistantLoopError('context_too_large');
        }
        await onProgress?.('generating');
        result.answer = await generateAnswer(finalMessages, state, deadline, result.usage);
        await onProgress?.('validating');
        return result;
      } catch (error) {
        if (error instanceof AssistantLoopError) throw error;
        deadline.assertActive();
        throw mapProviderError(error);
      } finally {
        deadline.dispose();
      }
    },
  };
}

export type AssistantLoopService = ReturnType<typeof createAssistantLoopService>;
