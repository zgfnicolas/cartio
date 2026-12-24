import type { AssistantQueryRequest, AssistantToolName } from '@cartio/shared';
import { jsonSchema, NoSuchToolError, tool, type ToolSet } from 'ai';
import type { AssistantDeadline } from './assistant-loop.deadline.ts';
import { raceWithAssistantDeadline } from './assistant-loop.deadline.ts';
import {
  byteLength,
  createErrorToolResult,
  fitsContext,
  MAX_ARGUMENT_BYTES,
  MAX_CALLS_PER_ROUND,
  MAX_TOOL_CALLS,
  MAX_TOOL_RESULT_BYTES,
  serializeToolResult,
} from './assistant-loop.rules.ts';
import { ASSISTANT_MODEL_TOOL_SCHEMAS, normalizeModelArguments } from './assistant-tools.schema.ts';
import {
  ASSISTANT_TOOL_DEFINITIONS,
  type AssistantToolExecution,
  type AssistantToolExecutor,
} from './assistant-tools.ts';

export type AssistantProgressPhase = 'searching' | 'generating' | 'validating';
export type AssistantProgressHandler = (
  phase: AssistantProgressPhase,
  // Herramienta que el servidor está ejecutando; solo viaja con `searching` (#264).
  detail?: { tool: AssistantToolName },
) => void | Promise<void>;

/** Lo que el bucle acumula de las herramientas; `AssistantLoopResult` lo contiene. */
export type LoopToolState = {
  rounds: number;
  toolCalls: number;
  toolResults: AssistantToolExecution[];
  toolsUsed: AssistantToolName[];
  toolFailures: boolean;
};

/** Resultado tal como lo ve el modelo, para armar el único mensaje `<tool_results>` del paso final. */
export type ModelToolResult = { tool: string; result: unknown };

type InvalidCall = 'unknown_tool' | 'invalid_arguments';

export function getToolName(name: string): AssistantToolName | undefined {
  return ASSISTANT_TOOL_DEFINITIONS.find((definition) => definition.name === name)?.name;
}

/** Herramientas del propio cliente o búsquedas acotadas a sus comercios (#334). */
function usesPersonalData(name: AssistantToolName, rawArgs: unknown): boolean {
  if (name === 'my_favorites' || name === 'my_stamps') return true;
  return readArgField(rawArgs, 'scope') === 'mine';
}

/** Un campo de los argumentos sin validar: el modelo puede mandar cualquier cosa. */
function readArgField(rawArgs: unknown, key: string): unknown {
  if (typeof rawArgs !== 'object' || rawArgs === null) return undefined;
  return (rawArgs as Record<string, unknown>)[key];
}

function shouldExposeDistanceToModel(name: AssistantToolName, rawArgs: unknown): boolean {
  if (typeof rawArgs !== 'object' || rawArgs === null) return false;
  const record = rawArgs as Record<string, unknown>;
  if (name === 'search_merchants' || name === 'search_dishes') {
    if (record['near'] === true) return true;
    if (typeof record['placeSlug'] === 'string' && record['placeSlug'].length > 0) return true;
    const firstSort: unknown = Array.isArray(record['sort']) ? record['sort'][0] : undefined;
    if (
      typeof firstSort === 'object' &&
      firstSort !== null &&
      (firstSort as Record<string, unknown>)['by'] === 'distance'
    ) {
      return true;
    }
  }
  return false;
}

function omitDistance<T extends { distanceMeters?: number | undefined }>(
  row: T,
): Omit<T, 'distanceMeters'> {
  const copy = { ...row };
  delete copy.distanceMeters;
  return copy;
}

// RNF-09: el proveedor solo recibe distancias cuando la búsqueda filtra u ordena por cercanía;
// las tarjetas del servidor conservan `distanceMeters` en `result.toolResults`.
function stripDistanceForModel(execution: AssistantToolExecution): AssistantToolExecution {
  if (!execution.ok) return execution;
  if (execution.tool === 'search_merchants' || execution.tool === 'search_dishes') {
    return {
      ...execution,
      result: { results: execution.result.results.map(omitDistance) },
    } as AssistantToolExecution;
  }
  return execution;
}

/**
 * Herramientas del bucle (#323). Cada definición de `ASSISTANT_TOOL_DEFINITIONS` es una herramienta
 * de AI SDK con su esquema Zod y el mismo ejecutor del servidor; el bucle de AI SDK las llama y acá
 * se conservan los topes, el progreso y el registro que usa RN-30 para validar las citas.
 *
 * AI SDK parsea todas las llamadas de un paso antes de ejecutar ninguna, y corta él mismo las de una
 * herramienta desconocida o con JSON roto (`repairToolCall` es el único gancho que las ve). Por eso
 * esas se registran primero dentro de su ronda; el resultado para el usuario es el mismo.
 */
export function createLoopTools({
  executor,
  input,
  deadline,
  state,
  onProgress,
  customerId,
  onPersonalData,
}: {
  executor: AssistantToolExecutor;
  input: AssistantQueryRequest;
  deadline: AssistantDeadline;
  state: LoopToolState;
  onProgress: AssistantProgressHandler | undefined;
  /** El cliente de la sesión (#334): lo pone el servidor; el modelo nunca lo manda ni lo ve. */
  customerId?: string | undefined;
  /** Se llama antes de ejecutar algo que lee datos del cliente (RN-42, RN-44). */
  onPersonalData?: (() => void) | undefined;
}) {
  const modelResults: ModelToolResult[] = [];
  let callIndex = 0;
  let roundOpen = false;
  let roundNamed = false;

  /**
   * Cierra la ronda abierta: si no tuvo ninguna herramienta conocida, igual se abre el stream con un
   * estado genérico (#264); si no, cada llamada válida ya informó la suya antes de ejecutarse.
   */
  async function endRound(): Promise<void> {
    if (roundOpen && !roundNamed) await onProgress?.('searching');
    roundOpen = false;
    roundNamed = false;
  }

  /** Empieza un paso del modelo: cierra el anterior y el índice por ronda vuelve a cero. */
  async function beginStep(): Promise<void> {
    await endRound();
    callIndex = 0;
  }

  async function runCall(
    rawName: string,
    rawArgs: unknown,
    messages: readonly unknown[],
    invalid?: InvalidCall,
  ): Promise<unknown> {
    if (!roundOpen) {
      roundOpen = true;
      state.rounds += 1;
    }
    const index = callIndex;
    callIndex += 1;
    const priorToolCalls = state.toolCalls;
    const allowed = index < MAX_CALLS_PER_ROUND && priorToolCalls < MAX_TOOL_CALLS;
    const name = getToolName(rawName);

    if (!allowed) {
      state.toolResults.push(createErrorToolResult('tool_limit'));
      modelResults.push({ tool: rawName, result: { error: 'tool_limit' } });
      return { error: 'tool_limit' };
    }
    state.toolCalls += 1;
    // RN-30: solo se informa el nombre de una herramienta que el servidor conoce; un nombre
    // inventado por el modelo nunca llega al cliente. Si la primera de la ronda es desconocida se abre
    // el stream con un estado genérico.
    if (name) {
      roundNamed = true;
      await onProgress?.('searching', { tool: name });
    }
    if (name && !state.toolsUsed.includes(name)) state.toolsUsed.push(name);

    const outcome = await execute(rawName, rawArgs, invalid);
    state.toolResults.push(outcome.execution);
    state.toolFailures ||= outcome.failed;

    const modelValue = outcome.modelValue;
    const toolMessage = { role: 'tool', content: JSON.stringify(modelValue) };
    if (
      !fitsContext({ messages: [...messages, toolMessage], tools: ASSISTANT_MODEL_TOOL_SCHEMAS })
    ) {
      state.toolResults[state.toolResults.length - 1] = createErrorToolResult('context_limit');
      modelResults.push({ tool: rawName, result: { error: 'context_limit' } });
      return { error: 'context_limit' };
    }
    modelResults.push({ tool: rawName, result: modelValue });
    return modelValue;
  }

  async function execute(
    rawName: string,
    rawArgs: unknown,
    invalid: InvalidCall | undefined,
  ): Promise<{ execution: AssistantToolExecution; modelValue: unknown; failed: boolean }> {
    const name = getToolName(rawName);
    const failure = (error: InvalidCall | 'result_too_large') => {
      const execution = createErrorToolResult(error);
      return { execution, modelValue: { error }, failed: false };
    };
    if (invalid) return failure(invalid);
    if (!name) return failure('unknown_tool');
    const args = normalizeModelArguments(name, rawArgs);
    if (byteLength(JSON.stringify(args) ?? '') > MAX_ARGUMENT_BYTES) {
      return failure('invalid_arguments');
    }

    deadline.assertActive();
    if (usesPersonalData(name, args)) onPersonalData?.();
    const execution = await raceWithAssistantDeadline(
      executor.execute(name, args, {
        ...(input.location && { location: input.location }),
        ...(customerId && { customerId }),
      }),
      deadline,
    );
    if (!execution.ok) {
      return {
        execution,
        modelValue: JSON.parse(serializeToolResult(execution)) as unknown,
        failed: execution.error === 'tool_unavailable',
      };
    }
    const modelExecution = shouldExposeDistanceToModel(name, args)
      ? execution
      : stripDistanceForModel(execution);
    if (byteLength(serializeToolResult(modelExecution)) > MAX_TOOL_RESULT_BYTES) {
      return failure('result_too_large');
    }
    return { execution, modelValue: modelExecution, failed: false };
  }

  const tools: ToolSet = Object.fromEntries(
    ASSISTANT_TOOL_DEFINITIONS.map((definition) => [
      definition.name,
      tool({
        description: definition.description,
        inputSchema: jsonSchema(
          ASSISTANT_MODEL_TOOL_SCHEMAS[definition.name] as Parameters<typeof jsonSchema>[0],
        ),
        execute: (args: unknown, options) => runCall(definition.name, args, options.messages),
      }),
    ]),
  );

  return {
    tools,
    modelResults,
    beginStep,
    endRound,
    /** Ejecuta una llamada que arma el servidor (la del plan), con los mismos topes y registro. */
    runServerCall: (name: string, args: unknown, messages: readonly unknown[]) =>
      runCall(name, args, messages),
    /**
     * Gancho `repairToolCall`: AI SDK ya decidió que la llamada es inválida (herramienta
     * desconocida o JSON roto). Se registra y no se repara (devuelve `null`).
     */
    async recordInvalidCall(options: {
      toolCall: { toolName: string; input: string };
      error: unknown;
      messages: readonly unknown[];
    }): Promise<null> {
      const invalid: InvalidCall = NoSuchToolError.isInstance(options.error)
        ? 'unknown_tool'
        : 'invalid_arguments';
      await runCall(options.toolCall.toolName, undefined, options.messages, invalid);
      return null;
    },
  };
}
