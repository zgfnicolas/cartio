import type {
  AssistantMemoryCandidate,
  AssistantQueryRequest,
  AssistantQuerySpec,
  AssistantRelaxedConstraint,
  AssistantToolName,
} from '@cartio/shared';
import { generateText, isStepCount, NoObjectGeneratedError, Output, type ModelMessage } from 'ai';
import type { AssistantModelAnswer } from './assistant-answer.schema.ts';
import {
  createAssistantDeadline,
  raceWithAssistantDeadline,
  type AssistantDeadline,
} from './assistant-loop.deadline.ts';
import {
  AssistantLoopError,
  AssistantProviderError,
  mapProviderError,
  unwrapAssistantError,
} from './assistant-loop.errors.ts';
import { createChainLoopModel, createLoopModel } from './assistant-loop.middleware.ts';
import {
  createErrorToolResult,
  FINAL_COMPLETION_TOKENS,
  fitsContext,
  MAX_LOOP_TOKENS,
  MAX_TOOL_ROUNDS,
  parseAnswer,
  PLAN_COMPLETION_TOKENS,
  REASONING_EFFORT,
  REPAIR_COMPLETION_TOKENS,
  TOOL_COMPLETION_TOKENS,
} from './assistant-loop.rules.ts';
import {
  createLoopTools,
  type AssistantProgressHandler,
  type ModelToolResult,
} from './assistant-loop.tools.ts';
import {
  applyPreferencesToSpec,
  parseMemoryCandidates,
  type AppliedMemory,
  type StoredMemory,
} from './assistant-memory.rules.ts';
import {
  buildCustomerMemoriesBlock,
  parseFactCandidates,
  parseFactsUsed,
  toFactRefs,
  type FactCandidate,
  type RecalledFactRef,
} from './assistant-memory-facts.rules.ts';
import type { AssistantModels } from './assistant-model.ts';
import type { AssistantPlanCacheService } from './assistant-plan-cache.service.ts';
import type { AssistantProviderChainService } from './assistant-provider-chain.service.ts';
import {
  ASSISTANT_FINAL_INSTRUCTIONS,
  ASSISTANT_REPAIR_INSTRUCTIONS,
  ASSISTANT_SYSTEM_PROMPT,
  ASSISTANT_TOOL_RESULTS_INTRO,
} from './assistant-prompt.ts';
import {
  DEFAULT_AGENT_VOCABULARY,
  DEFAULT_QUERY_UNDERSTANDING_PROMPT,
  FACT_PROMPT_SECTION,
  MEMORY_PROMPT_SECTION,
} from './assistant-query-understanding.prompt.ts';
import {
  applyReasonablePriceInterpretation,
  confirmBlockingClarification,
} from './assistant-clarification.rules.ts';
import {
  applyQuerySpecPatch,
  extractRawFactCandidates,
  extractRawFactsUsed,
  extractRawMemoryCandidates,
  fallbackQuerySpec,
  legacySortFromQuerySpec,
  needsQuerySpecRefinement,
  normalizeQuerySpec,
  parseRawQuerySpec,
  querySpecToToolCall,
  stripLinkedEntityFields,
  type PlannedQuerySpecClarification,
} from './assistant-query-understanding.rules.ts';
import type { AssistantQueryUnderstandingService } from './assistant-query-understanding.service.ts';
import {
  MAX_RELAXATION_ATTEMPTS,
  nextRelaxation,
  relaxationTarget,
} from './assistant-relaxation.rules.ts';

export type AssistantLoopUnderstanding = Pick<
  AssistantQueryUnderstandingService,
  'getPrompt' | 'understand'
> &
  Partial<
    Pick<AssistantQueryUnderstandingService, 'linkEntities' | 'getPlaces' | 'applyPreferences'>
  >;
import { ASSISTANT_MODEL_TOOL_SCHEMAS } from './assistant-tools.schema.ts';
import type { AssistantToolExecution, AssistantToolExecutor } from './assistant-tools.ts';

export { AssistantLoopError } from './assistant-loop.errors.ts';

export type PlanCacheStatus = 'exact' | 'semantic' | 'miss' | 'bypass';

export type AssistantLoopResult = {
  answer: AssistantModelAnswer;
  /** Especificación de búsqueda de la pregunta (#331); falta si el modelo no devolvió una válida. */
  plan?: AssistantQuerySpec;
  /** Estado del caché semántico de planes (`RN-45`, `#326`). */
  planCacheStatus: PlanCacheStatus;
  /** Repregunta con opciones validadas (#278): el bucle corta sin buscar ni redactar. */
  clarification?: PlannedQuerySpecClarification;
  /**
   * Restricciones que el servidor sacó para encontrar algo (#333). Cuando está, `plan` es la
   * especificación ya relajada: lo que se informa como buscado nunca incluye lo que se sacó (RN-30).
   */
  relaxed?: AssistantRelaxedConstraint[];
  /** Candidatos de memoria que propuso el modelo (RN-43); el servicio los clasifica antes de guardar. */
  memoryCandidates: AssistantMemoryCandidate[];
  /** Preferencias del cliente que el servidor aplicó a esta consulta (RN-43). */
  appliedMemories: AppliedMemory[];
  /** Datos libres que propuso el modelo (RN-43, #328), con las marcas ya traducidas a ids reales. */
  factCandidates: FactCandidate[];
  /** Ids de los datos libres que se le mostraron al modelo: solo esos pueden marcarse. */
  offeredFactIds: string[];
  /** Ids de los datos libres que el modelo dice haber usado: se les refresca el uso. */
  factsUsed: string[];
  toolResults: AssistantToolExecution[];
  toolsUsed: AssistantToolName[];
  toolFailures: boolean;
  rounds: number;
  toolCalls: number;
  usage: { promptTokens: number; completionTokens: number };
};

/** Conversación corta de la pestaña (#278). */
export type AssistantConversation = {
  /** El cliente de la sesión (#334): las herramientas personales leen solo sus datos. Nunca sale de la pregunta. */
  customerId?: string | undefined;
  /** Bloque de datos con el contexto ya validado por el servidor (RN-30). */
  contextBlock?: string | undefined;
  /** `false` cuando ya hubo dos repreguntas seguidas (RN-31): la vuelta tiene que resolver. */
  allowClarification?: boolean | undefined;
  /** `true` si se aplicaron memorias del cliente (#327/#328): desactiva el caché de planes. */
  hasMemoriesApplied?: boolean | undefined;
  /**
   * El cliente activó la memoria (RN-43): la comprensión también propone candidatos, no se usa el caché
   * de planes y se excluyen los proveedores que entrenan (el pedido puede traer datos de salud).
   */
  memoryEnabled?: boolean | undefined;
  /** Preferencias activas y vigentes del cliente; el servidor las mezcla con la especificación. */
  preferences?: readonly Pick<StoredMemory, 'id' | 'key' | 'value' | 'status'>[] | undefined;
  /** Datos libres recuperados para esta pregunta (RN-43, #328); el modelo los ve como contexto. */
  facts?: readonly { id: string; text: string }[] | undefined;
};

export type { AssistantProgressHandler, AssistantProgressPhase } from './assistant-loop.tools.ts';

type AssistantLoopDeps = {
  /** Sin cadena ni modelos el bucle responde "no disponible". */
  models?: AssistantModels | null | undefined;
  providerChain?: Pick<AssistantProviderChainService, 'executeCall'> | null | undefined;
  planCache?: Pick<AssistantPlanCacheService, 'lookup' | 'store'> | null | undefined;
  understanding?: AssistantLoopUnderstanding | null | undefined;
  tools: AssistantToolExecutor;
  deadlineMs?: number;
  now?: () => number;
  /** Primera llamada con la comprensión de la pregunta (#331). Sin plan, el modelo elige las herramientas. */
  planning?: boolean;
};

// El paso final no lleva el historial de tool_calls: con él, gpt-oss intenta otra llamada y Groq
// la rechaza con 400 porque el pedido ya no trae herramientas (#256). Los resultados van en un
// solo mensaje de datos (RN-30); el `<` se escapa para que una reseña no cierre el bloque.
function toFinalMessages(
  conversation: ModelMessage[],
  results: readonly ModelToolResult[],
): ModelMessage[] {
  if (results.length === 0) return [...conversation];
  const data = JSON.stringify(results).replaceAll('<', '\\u003c');
  return [
    ...conversation,
    {
      role: 'user',
      content: `${ASSISTANT_TOOL_RESULTS_INTRO}\n<tool_results>\n${data}\n</tool_results>`,
    },
  ];
}

function countOutcomeResults(outcome: AssistantToolExecution | undefined): number {
  if (!outcome?.ok) return 0;
  if ('results' in outcome.result) return outcome.result.results.length;
  if ('merchants' in outcome.result) return outcome.result.merchants.length;
  if ('result' in outcome.result) return outcome.result.result ? 1 : 0;
  return 1;
}

export function createAssistantLoopService({
  models,
  providerChain,
  planCache,
  understanding,
  tools,
  deadlineMs = 20_000,
  now = () => performance.now(),
  planning = true,
}: AssistantLoopDeps) {
  async function run(
    input: AssistantQueryRequest,
    signal?: AbortSignal,
    onProgress?: AssistantProgressHandler,
    conversation: AssistantConversation = {},
  ): Promise<AssistantLoopResult> {
    const deadline = createAssistantDeadline(signal, now, deadlineMs);
    const { contextBlock, allowClarification = true } = conversation;
    const memoryEnabled = conversation.memoryEnabled === true;
    const memoriesInUse = memoryEnabled || conversation.hasMemoriesApplied === true;
    // RN-42, RN-44: desde que una herramienta lee datos del cliente, ya no se usan proveedores que entrenan.
    let personalDataInUse = false;
    // Lo que el modelo ve de la pregunta. El historial de herramientas lo arma AI SDK en las rondas.
    const baseMessages: ModelMessage[] = [
      ...(contextBlock ? [{ role: 'user' as const, content: contextBlock }] : []),
      { role: 'user', content: input.question },
    ];
    const result: AssistantLoopResult = {
      answer: { answerable: false, message: '', recommendations: [] },
      planCacheStatus: 'bypass',
      memoryCandidates: [],
      appliedMemories: [],
      factCandidates: [],
      offeredFactIds: [],
      factsUsed: [],
      toolResults: [],
      toolsUsed: [],
      toolFailures: false,
      rounds: 0,
      toolCalls: 0,
      usage: { promptTokens: 0, completionTokens: 0 },
    };

    try {
      const model = providerChain
        ? createChainLoopModel({
            providerChain,
            deadline,
            // RN-42, RN-44: ni contexto de charla ni memorias del cliente llegan a proveedores que entrenan.
            allowTrainingProviders: () => !contextBlock && !memoriesInUse && !personalDataInUse,
          })
        : models
          ? createLoopModel({ models, deadline })
          : undefined;
      if (!model) throw new AssistantProviderError('unavailable');
      const loop = createLoopTools({
        executor: tools,
        input,
        deadline,
        state: result,
        onProgress,
        customerId: conversation.customerId,
        onPersonalData: () => {
          personalDataInUse = true;
        },
      });

      // Una llamada al modelo con los topes comunes: sin reintentos del SDK (el respaldo y el 429 los
      // decide el middleware), con el plazo de la consulta y los tokens contados por paso (RN-31).
      const call = (params: Omit<Parameters<typeof generateText>[0], 'model'>) =>
        generateText({
          model,
          temperature: 0,
          maxRetries: 0,
          abortSignal: deadline.signal,
          onStepFinish: (step) => {
            result.usage.promptTokens += step.usage.inputTokens ?? 0;
            result.usage.completionTokens += step.usage.outputTokens ?? 0;
          },
          ...params,
        } as Parameters<typeof generateText>[0]);

      // Solo en el plan y la respuesta: en las rondas de herramientas, con esfuerzo bajo el modelo
      // intentaba llamar a una herramienta inexistente (`json`) y Groq la rechazaba (#260).
      const jsonCall = async (
        system: string,
        messages: ModelMessage[],
        maxOutputTokens: number,
      ): Promise<string> => {
        try {
          const response = await call({
            system,
            messages,
            maxOutputTokens,
            output: Output.json(),
            providerOptions: { groq: { reasoningEffort: REASONING_EFFORT } },
          });
          return response.text;
        } catch (error) {
          // `Output.json()` lanza si el texto no es JSON; para el bucle eso es una respuesta inválida
          // (se repara o se degrada), no un fallo del proveedor. Zod valida después (parseRawQuerySpec/parseAnswer).
          if (NoObjectGeneratedError.isInstance(error)) return error.text ?? '';
          throw error;
        }
      };

      async function generateAnswer(finalMessages: ModelMessage[]): Promise<AssistantModelAnswer> {
        const messages: ModelMessage[] = [
          ...finalMessages,
          { role: 'user', content: ASSISTANT_FINAL_INSTRUCTIONS },
        ];
        const first = await jsonCall(ASSISTANT_SYSTEM_PROMPT, messages, FINAL_COMPLETION_TOKENS);
        const parsed = parseAnswer(first);
        if (parsed) return parsed;

        messages.push({ role: 'assistant', content: first });
        messages.push({ role: 'user', content: ASSISTANT_REPAIR_INSTRUCTIONS });
        if (!fitsContext({ messages })) throw new AssistantLoopError('context_too_large');
        const repaired = await jsonCall(
          ASSISTANT_SYSTEM_PROMPT,
          messages,
          REPAIR_COMPLETION_TOKENS,
        );
        const repairedAnswer = parseAnswer(repaired);
        if (!repairedAnswer) throw new AssistantLoopError('invalid_response');
        return repairedAnswer;
      }

      let firstModelRound = 0;
      const patch = { clarificationAnswer: input.clarificationAnswer, refine: input.refine };
      const hasPatch = patch.clarificationAnswer !== undefined || patch.refine !== undefined;
      let requested: AssistantQuerySpec | undefined;
      if (planning) {
        // RN-30, RN-42, RN-45: solo se cachea la especificación validada de preguntas independientes;
        // las herramientas siguen consultando la base en vivo en cada pedido.
        const cacheContext = {
          question: input.question,
          hasContextBlock: Boolean(contextBlock),
          hasHistory: (input.history?.length ?? 0) > 0,
          hasMemoriesApplied: memoriesInUse,
          hasPatch,
        };
        const lookup = planCache
          ? await raceWithAssistantDeadline(planCache.lookup(cacheContext), deadline)
          : { status: 'bypass' as const };
        if (lookup.status === 'hit') {
          requested =
            understanding?.linkEntities && lookup.plan.entities.length > 0
              ? await raceWithAssistantDeadline(understanding.linkEntities(lookup.plan), deadline)
              : lookup.plan;
          result.planCacheStatus = lookup.match;
        } else {
          result.planCacheStatus = lookup.status === 'error' ? 'miss' : lookup.status;
          const memorySection = memoryEnabled ? MEMORY_PROMPT_SECTION + FACT_PROMPT_SECTION : '';
          // RN-43: los datos libres del cliente van aparte y delimitados, solo en la comprensión.
          const factRefs: RecalledFactRef[] = memoryEnabled
            ? toFactRefs(conversation.facts ?? [])
            : [];
          const factsBlock = buildCustomerMemoriesBlock(factRefs);
          const understandingMessages: ModelMessage[] = factsBlock
            ? [{ role: 'user', content: factsBlock }, ...baseMessages]
            : baseMessages;
          let understandingPrompt =
            (understanding
              ? await raceWithAssistantDeadline(understanding.getPrompt(), deadline)
              : DEFAULT_QUERY_UNDERSTANDING_PROMPT) + memorySection;
          if (!fitsContext({ system: understandingPrompt, messages: understandingMessages })) {
            understandingPrompt = DEFAULT_QUERY_UNDERSTANDING_PROMPT + memorySection;
          }
          // Si el bloque de datos no entra en el contexto se omite: la memoria es una ayuda (RN-43).
          const messagesForUnderstanding = fitsContext({
            system: understandingPrompt,
            messages: understandingMessages,
          })
            ? understandingMessages
            : baseMessages;
          const rawUnderstanding = fitsContext({
            system: understandingPrompt,
            messages: messagesForUnderstanding,
          })
            ? await jsonCall(understandingPrompt, messagesForUnderstanding, PLAN_COMPLETION_TOKENS)
            : null;
          if (memoryEnabled) {
            // RN-43: solo propuestas; el servicio las clasifica con reglas antes de guardar nada.
            result.memoryCandidates = parseMemoryCandidates(
              extractRawMemoryCandidates(rawUnderstanding),
            ).candidates;
            const shownRefs = messagesForUnderstanding === baseMessages ? [] : factRefs;
            result.offeredFactIds = shownRefs.map((item) => item.id);
            result.factCandidates = parseFactCandidates(
              extractRawFactCandidates(rawUnderstanding),
              shownRefs,
            ).candidates;
            result.factsUsed = parseFactsUsed(extractRawFactsUsed(rawUnderstanding), shownRefs);
          }
          if (understanding) {
            const understood = await raceWithAssistantDeadline(
              understanding.understand({
                rawContent: rawUnderstanding,
                question: input.question,
              }),
              deadline,
            );
            requested = understood?.spec;
          } else {
            const parsedRaw = parseRawQuerySpec(rawUnderstanding);
            requested = parsedRaw
              ? normalizeQuerySpec({
                  spec: parsedRaw.spec,
                  question: input.question,
                  synonyms: [],
                  vocabulary: DEFAULT_AGENT_VOCABULARY,
                }).spec
              : undefined;
          }
          if (requested && planCache && lookup.status === 'miss') {
            await raceWithAssistantDeadline(
              planCache.store(cacheContext, stripLinkedEntityFields(requested), lookup.embedding),
              deadline,
            );
          }
        }
      }
      // Con un parche (respuesta a una repregunta o refinamiento) siempre hay especificación: si el
      // modelo no devolvió una válida se usa la mínima, para que el filtro elegido igual se aplique.
      let base =
        requested ?? (planning && hasPatch ? fallbackQuerySpec(input.question) : undefined);
      // RN-43, RN-30: el servidor completa lo que la pregunta no dijo con las preferencias activas.
      if (base && memoryEnabled && (conversation.preferences?.length ?? 0) > 0) {
        const preferences = conversation.preferences ?? [];
        const hasLocation = input.location !== undefined;
        const merged = understanding?.applyPreferences
          ? await raceWithAssistantDeadline(
              understanding.applyPreferences(base, preferences, hasLocation),
              deadline,
            )
          : applyPreferencesToSpec({ spec: base, memories: preferences, hasLocation });
        base = merged.spec;
        result.appliedMemories = merged.applied;
      }
      const wantsNear = (spec: AssistantQuerySpec) =>
        !spec.hard.placeSlug && (spec.hard.near || legacySortFromQuerySpec(spec) === 'distance');
      // Los lugares curados se leen solo si hacen falta: para validar el que eligió el cliente o para
      // ofrecerlos cuando piden "cerca" sin ubicación.
      const needsPlaces =
        patch.clarificationAnswer?.dimension === 'place' ||
        (base !== undefined && !hasPatch && !input.location && wantsNear(base));
      const places =
        needsPlaces && understanding?.getPlaces
          ? await raceWithAssistantDeadline(understanding.getPlaces(), deadline)
          : [];
      const patched = base && hasPatch ? applyQuerySpecPatch(base, patch, { places }) : base;
      // RN-30, RN-31: el modelo propone la ambigüedad y el servidor la confirma. Solo repregunta si la
      // cuota lo permite y no se está contestando otra repregunta; si no, responde con la interpretación
      // razonable, que después se informa como "lo que entendí".
      const clarification =
        patched && allowClarification && !hasPatch
          ? confirmBlockingClarification(patched, {
              hasLocation: input.location !== undefined,
              hasHistory: (input.history?.length ?? 0) > 0,
              places,
            })
          : undefined;
      const plan =
        patched && !clarification ? applyReasonablePriceInterpretation(patched) : patched;
      if (plan) result.plan = plan;
      if (clarification) {
        await onProgress?.('searching');
        result.clarification = clarification;
        return result;
      }
      // RN-30, RN-31: si la especificación pide cercanía sin zona fija o distancia y falta la ubicación,
      // cortamos antes de gastar más rondas en el proveedor.
      if (plan && !input.location && wantsNear(plan)) {
        await onProgress?.('searching');
        result.toolResults.push(createErrorToolResult('location_unavailable'));
        result.answer = { answerable: false, message: '', recommendations: [] };
        return result;
      }

      const history: ModelMessage[] = [...baseMessages];
      // Una llamada de herramienta que ejecuta el servidor (la sembrada o una relajada): cuenta como una
      // ronda y como una llamada (RN-31) y entra al historial como si la hubiera pedido el modelo.
      let serverCalls = 0;
      const runPlannedCall = async (planned: {
        name: string;
        arguments: Record<string, unknown>;
      }) => {
        serverCalls += 1;
        const toolCallId = `plan-${serverCalls}`;
        await loop.beginStep();
        const modelValue = await loop.runServerCall(planned.name, planned.arguments, history);
        history.push(
          {
            role: 'assistant',
            content: [
              {
                type: 'tool-call',
                toolCallId,
                toolName: planned.name,
                input: planned.arguments,
              },
            ],
          },
          {
            role: 'tool',
            content: [
              {
                type: 'tool-result',
                toolCallId,
                toolName: planned.name,
                output: { type: 'json', value: modelValue as never },
              },
            ],
          },
        );
        const outcome = result.toolResults.at(-1);
        return {
          failed: result.toolFailures || outcome?.ok === false,
          resultCount: countOutcomeResults(outcome),
        };
      };
      if (plan) {
        const planned = querySpecToToolCall(plan, input.question);
        // Se abre el stream recién con la especificación aceptada (como con cualquier respuesta del proveedor).
        await onProgress?.('searching');
        if (!planned) {
          // out_of_scope: abstención sin herramientas ni más llamadas al modelo.
          result.answer = { answerable: false, message: '', recommendations: [] };
          return result;
        }
        // RN-31: esta es la primera de las rondas del bucle; la ejecuta el servidor, no el modelo.
        let outcome = await runPlannedCall(planned);
        // #334: sin favoritos ni sellos no hay nada que relajar ni que preguntarle al modelo.
        const lastOutcome = result.toolResults.at(-1);
        if (lastOutcome && !lastOutcome.ok && lastOutcome.error === 'no_personal_data') {
          result.answer = { answerable: false, message: '', recommendations: [] };
          return result;
        }
        let finalPlan = plan;
        // RN-30: sin resultados, el servidor saca de a una restricción en un orden fijo. El modelo no
        // reformula: así nada se afloja sin que quede dicho. Con lo que sale, la respuesta lo informa.
        if (!outcome.failed && outcome.resultCount === 0 && relaxationTarget(plan)) {
          const relaxed: AssistantRelaxedConstraint[] = [];
          while (outcome.resultCount === 0 && relaxed.length < MAX_RELAXATION_ATTEMPTS) {
            const step = nextRelaxation(finalPlan);
            if (!step) break;
            const relaxedCall = querySpecToToolCall(step.spec, input.question);
            if (!relaxedCall) break;
            finalPlan = step.spec;
            relaxed.push(step.code);
            outcome = await runPlannedCall(relaxedCall);
            if (outcome.failed) break;
          }
          if (relaxed.length > 0 && !outcome.failed) {
            if (outcome.resultCount === 0) {
              // Ni relajando hay nada: abstención (RN-30), sin más llamadas al modelo.
              result.answer = { answerable: false, message: '', recommendations: [] };
              return result;
            }
            result.plan = finalPlan;
            result.relaxed = relaxed;
          }
        }
        firstModelRound = result.rounds;
        // Con resultados no hace falta otra ronda: se ahorra una llamada al modelo.
        if (!needsQuerySpecRefinement(finalPlan, outcome.resultCount, outcome.failed)) {
          firstModelRound = MAX_TOOL_ROUNDS;
        }
      }

      const remainingRounds = MAX_TOOL_ROUNDS - firstModelRound;
      const priorTokens = result.usage.promptTokens + result.usage.completionTokens;
      if (remainingRounds > 0 && priorTokens < MAX_LOOP_TOKENS) {
        await call({
          system: ASSISTANT_SYSTEM_PROMPT,
          messages: history,
          tools: loop.tools,
          toolChoice: 'auto',
          // El tope de rondas y tokens (RN-31): AI SDK corta antes si el modelo no pide más herramientas.
          stopWhen: [
            isStepCount(remainingRounds),
            ({ steps }) =>
              priorTokens +
                steps.reduce(
                  (sum, step) =>
                    sum + (step.usage.inputTokens ?? 0) + (step.usage.outputTokens ?? 0),
                  0,
                ) >=
              MAX_LOOP_TOKENS,
          ],
          toolCallConcurrency: 1,
          maxOutputTokens: TOOL_COMPLETION_TOKENS,
          providerOptions: { groq: { parallelToolCalls: false } },
          // Llamadas inválidas (herramienta desconocida o JSON roto): se registran, no se reparan.
          repairToolCall: (failure) => loop.recordInvalidCall(failure),
          prepareStep: async ({ messages }) => {
            await loop.beginStep();
            if (!fitsContext({ messages, tools: ASSISTANT_MODEL_TOOL_SCHEMAS })) {
              throw new AssistantLoopError('context_too_large');
            }
            return undefined;
          },
        });
        await loop.endRound();
        deadline.assertActive();
      }

      const finalMessages = toFinalMessages(baseMessages, loop.modelResults);
      if (!fitsContext({ messages: finalMessages })) {
        throw new AssistantLoopError('context_too_large');
      }
      await onProgress?.('generating');
      result.answer = await generateAnswer(finalMessages);
      await onProgress?.('validating');
      return result;
    } catch (error) {
      const inner = unwrapAssistantError(error);
      if (inner instanceof AssistantLoopError) throw inner;
      deadline.assertActive();
      throw mapProviderError(error);
    } finally {
      deadline.dispose();
    }
  }

  return { run };
}

export type AssistantLoopService = ReturnType<typeof createAssistantLoopService>;
export type { AssistantDeadline };
