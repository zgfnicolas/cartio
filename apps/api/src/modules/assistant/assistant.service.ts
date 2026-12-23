import { redact, type AssistantQueryRequest } from '@cartio/shared';
import type { Logger } from 'pino';
import { anonymizeAssistantInput, type CatalogNames } from './assistant-redaction.ts';
import { AssistantLoopError } from './assistant-loop.errors.ts';
import { createAssistantDeadline, type AssistantDeadline } from './assistant-loop.deadline.ts';
import type {
  AssistantLoopResult,
  AssistantLoopService,
  AssistantProgressHandler,
  PlanCacheStatus,
} from './assistant-loop.service.ts';
import type { AssistantContextService } from './assistant-context.service.ts';
import type { AssistantMemoryFactsService } from './assistant-memory-facts.service.ts';
import type { AssistantMemoryService } from './assistant-memory.service.ts';
import type { AssistantQuotaService } from './assistant-quota.service.ts';
import {
  buildAssistantPresentation,
  withRemainingToday,
  type AssistantPresentation,
} from './assistant-response.service.ts';

type AssistantServiceDependencies = {
  quota: Pick<AssistantQuotaService, 'reserve' | 'complete' | 'release'>;
  loop: Pick<AssistantLoopService, 'run'>;
  /** Contexto de la conversación (#278); sin él cada pregunta va sola. */
  context?: Pick<AssistantContextService, 'build'>;
  /** Memoria de preferencias del cliente (RN-43, #327); sin ella el asistente no recuerda nada. */
  memory?: Pick<AssistantMemoryService, 'load' | 'record'>;
  /** Datos libres del cliente (RN-43, #328); sin él solo se recuerdan las preferencias. */
  memoryFacts?: Pick<AssistantMemoryFactsService, 'recall' | 'record'>;
  /** Nombres del catálogo que el anonimizador no tacha (RN-42, #322); sin ellos se tacha de más. */
  catalogNames?: CatalogNames;
  logger: Pick<Logger, 'warn' | 'error'>;
  deadlineMs?: number;
  now?: () => number;
};

export type AssistantRequestCallbacks = {
  signal: AbortSignal;
  onProgress: AssistantProgressHandler;
};

export type AssistantServiceResult = {
  presentation: AssistantPresentation;
  metrics: {
    durationMs: number;
    toolsUsed: AssistantLoopResult['toolsUsed'];
    resultCount: number;
    rounds: number;
    toolCalls: number;
    promptTokens: number;
    completionTokens: number;
    planCacheStatus: PlanCacheStatus;
  };
};

export class AssistantServiceError extends Error {
  readonly reason: 'reservation_lost';

  constructor() {
    super('No se pudo completar la reserva de la consulta');
    this.name = 'AssistantServiceError';
    this.reason = 'reservation_lost';
  }
}

function countToolResults(results: AssistantLoopResult['toolResults']): number {
  return results.reduce((count, execution) => {
    if (!execution.ok) return count;
    switch (execution.tool) {
      case 'search_dishes':
      case 'search_merchants':
      case 'search_review_insights':
      case 'find_rewards':
      case 'my_favorites':
      case 'my_stamps':
        return count + execution.result.results.length;
      case 'get_merchant_details':
      case 'get_menu':
        return count + (execution.result.result ? execution.result.result.menuItems.length + 1 : 0);
      case 'compare_merchants':
        return count + execution.result.merchants.length;
      case 'resolve_place':
        return count + execution.result.matches.length;
      case 'list_vocabulary':
        return count + 1;
    }
  }, 0);
}

// Lo que queda guardado en la cuota: el mensaje, o la dimensión si fue una repregunta (sin texto libre).
function completionAnswer(presentation: AssistantPresentation): string {
  return presentation.event === 'clarification'
    ? `clarification:${presentation.data.dimension}`
    : presentation.data.message;
}

async function releaseReservation(
  quota: AssistantServiceDependencies['quota'],
  logger: AssistantServiceDependencies['logger'],
  customerId: string,
  reservationId: string,
): Promise<void> {
  try {
    await quota.release(customerId, reservationId);
  } catch (error) {
    logger.error(
      {
        event: 'assistant.reservation_release_failed',
        reservationId,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'No se pudo liberar la reserva del asistente',
    );
  }
}

// El contexto es una ayuda: si falla la lectura, la pregunta se responde igual, sin él.
async function buildContext(
  dependencies: AssistantServiceDependencies,
  input: AssistantQueryRequest,
): Promise<string | undefined> {
  if (!dependencies.context) return undefined;
  try {
    return await dependencies.context.build(input.history);
  } catch (error) {
    dependencies.logger.warn(
      {
        event: 'assistant.context_failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'No se pudo armar el contexto de la conversación',
    );
    return undefined;
  }
}

// RN-43: la memoria es una ayuda. Si falla la lectura se responde sin ella (como si estuviera apagada).
async function loadMemory(
  dependencies: AssistantServiceDependencies,
  customerId: string,
): Promise<Awaited<ReturnType<AssistantMemoryService['load']>>> {
  const off = { enabled: false, preferences: [] };
  if (!dependencies.memory) return off;
  try {
    return await dependencies.memory.load(customerId);
  } catch (error) {
    dependencies.logger.warn(
      {
        event: 'assistant.memory_load_failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'No se pudo leer la memoria del cliente',
    );
    return off;
  }
}

// RN-43: se escribe después de armar la respuesta (en la misma petición) y, si falla, la respuesta no cambia.
async function recordMemory(
  dependencies: AssistantServiceDependencies,
  customerId: string,
  input: AssistantQueryRequest,
  result: AssistantLoopResult,
  exceptions: readonly string[],
): Promise<void> {
  if (!dependencies.memory) return;
  // Sin candidatos ni preferencias usadas (memoria apagada o nada que guardar) no hay nada que escribir.
  if (result.memoryCandidates.length === 0 && result.appliedMemories.length === 0) return;
  try {
    await dependencies.memory.record({
      customerId,
      question: input.question,
      candidates: result.memoryCandidates,
      usedIds: result.appliedMemories.map((memory) => memory.id),
      exceptions,
    });
  } catch (error) {
    dependencies.logger.warn(
      {
        event: 'assistant.memory_write_failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'No se pudo guardar la memoria del cliente',
    );
  }
}

// RN-43, #328: los datos libres también son una ayuda; si falla la recuperación se responde sin ellos.
async function loadFacts(
  dependencies: AssistantServiceDependencies,
  customerId: string,
  question: string,
): Promise<Array<{ id: string; text: string }>> {
  if (!dependencies.memoryFacts) return [];
  try {
    const recalled = await dependencies.memoryFacts.recall({ customerId, question });
    return recalled.map(({ fact }) => ({ id: fact.id, text: fact.text }));
  } catch (error) {
    dependencies.logger.warn(
      {
        event: 'assistant.memory_recall_failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'No se pudieron recuperar los datos libres del cliente',
    );
    return [];
  }
}

// Se escribe después de armar la respuesta y, si falla, la respuesta no cambia (RN-43).
async function recordFacts(
  dependencies: AssistantServiceDependencies,
  customerId: string,
  input: AssistantQueryRequest,
  result: AssistantLoopResult,
  exceptions: readonly string[],
): Promise<void> {
  if (!dependencies.memoryFacts) return;
  if (result.factCandidates.length === 0 && result.factsUsed.length === 0) return;
  try {
    await dependencies.memoryFacts.record({
      customerId,
      question: input.question,
      candidates: result.factCandidates,
      offeredIds: new Set(result.offeredFactIds),
      usedIds: result.factsUsed,
      exceptions,
    });
  } catch (error) {
    dependencies.logger.warn(
      {
        event: 'assistant.memory_write_failed',
        kind: 'fact',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'No se pudo guardar la memoria del cliente',
    );
  }
}

async function runAndComplete(
  dependencies: AssistantServiceDependencies,
  deadline: AssistantDeadline,
  customerId: string,
  reservationId: string,
  input: AssistantQueryRequest,
  allowClarification: boolean,
  callbacks: AssistantRequestCallbacks,
  startedAt: number,
  now: () => number,
  exceptions: readonly string[],
): Promise<AssistantServiceResult> {
  deadline.assertActive();
  const contextBlock = await buildContext(dependencies, input);
  const memory = await loadMemory(dependencies, customerId);
  const facts = memory.enabled ? await loadFacts(dependencies, customerId, input.question) : [];
  const result = await dependencies.loop.run(input, deadline.signal, callbacks.onProgress, {
    // #334: el id de la sesión, nunca uno que venga en la pregunta.
    customerId,
    contextBlock,
    allowClarification,
    ...(dependencies.memory && {
      memoryEnabled: memory.enabled,
      preferences: memory.preferences,
      facts,
    }),
  });
  deadline.assertActive();
  if (result.toolFailures) throw new AssistantLoopError('tool_unavailable');

  const presentation = buildAssistantPresentation({
    question: input.question,
    answer: result.answer,
    toolResults: result.toolResults,
    plan: result.plan,
    clarification: result.clarification,
    relaxed: result.relaxed,
    redactionExceptions: exceptions,
    appliedPreferences: result.appliedMemories.map(({ key, value, label }) => ({
      key,
      value,
      label,
    })),
    // #328: solo los datos libres que se le mostraron al modelo y que dijo haber usado, con su propio texto.
    appliedFacts: facts
      .filter((fact) => result.factsUsed.includes(fact.id))
      .slice(0, 5)
      .map(({ text }) => ({ text })),
  });
  if (presentation.event === 'clarification' && presentation.questionRejection) {
    // Solo el motivo: el texto del modelo no se registra (RN-42).
    dependencies.logger.warn(
      {
        event: 'assistant.clarification_question_rejected',
        reason: presentation.questionRejection,
      },
      'Se descartó la pregunta libre del modelo y se usa la repregunta cerrada',
    );
  }
  deadline.assertActive();
  const completed = await dependencies.quota.complete(
    customerId,
    reservationId,
    // Lo que se guarda en assistant_queries también pasa por el anonimizador (RN-42). Hoy el mensaje
    // es siempre un texto fijo del servidor, así que no cambia nada; queda como defensa por si algún
    // día lleva texto del modelo o de una reseña.
    redact(completionAnswer(presentation), { exceptions }).text,
    result.toolsUsed,
    { kind: presentation.event, usage: result.usage },
  );
  if (!completed) throw new AssistantServiceError();
  // RN-31: cuántas consultas con respuesta le quedan hoy; la web lo avisa desde 5.
  const withRemaining = withRemainingToday(presentation, completed.remainingToday);
  await recordMemory(dependencies, customerId, input, result, exceptions);
  await recordFacts(dependencies, customerId, input, result, exceptions);

  if (presentation.event === 'reply' && presentation.answeredByServer) {
    // RN-30 (#360): el modelo se abstuvo con resultados y las tarjetas salieron de la búsqueda del servidor.
    dependencies.logger.warn(
      {
        event: 'assistant.answered_by_server',
        customerId,
        tools: result.toolsUsed,
        rounds: result.rounds,
        recommendations: presentation.data.recommendations.length,
      },
      'El modelo se abstuvo con resultados y respondió el servidor',
    );
  }

  if (presentation.invalidCitations) {
    dependencies.logger.warn(
      {
        event: 'assistant.invalid_citations',
        customerId,
        tools: result.toolsUsed,
        rounds: result.rounds,
        discardedRecommendations: presentation.discardedRecommendations,
        answered: presentation.event === 'reply',
      },
      'El asistente descartó recomendaciones con evidencia no disponible',
    );
  }

  return {
    presentation: withRemaining,
    metrics: {
      durationMs: Math.max(0, Math.round(now() - startedAt)),
      toolsUsed: result.toolsUsed,
      resultCount: countToolResults(result.toolResults),
      rounds: result.rounds,
      toolCalls: result.toolCalls,
      promptTokens: result.usage.promptTokens,
      completionTokens: result.usage.completionTokens,
      planCacheStatus: result.planCacheStatus,
    },
  };
}

export function createAssistantService({
  quota,
  loop,
  context,
  memory,
  memoryFacts,
  catalogNames,
  logger,
  deadlineMs = 20_000,
  now = () => performance.now(),
}: AssistantServiceDependencies) {
  return {
    async ask(
      customerId: string,
      request: AssistantQueryRequest,
      callbacks: AssistantRequestCallbacks,
    ): Promise<AssistantServiceResult> {
      const startedAt = now();
      // RN-42: desde acá la consulta es la anonimizada; la original no sale de esta función.
      const exceptions = (await catalogNames?.().catch(() => [])) ?? [];
      const { input } = anonymizeAssistantInput(request, exceptions);
      const deadline = createAssistantDeadline(callbacks.signal, now, deadlineMs);
      let reservationId: string | undefined;
      let completed = false;

      try {
        deadline.assertActive();
        const reservation = await quota.reserve(customerId, input.question);
        reservationId = reservation.reservationId;
        const result = await runAndComplete(
          {
            quota,
            loop,
            ...(context && { context }),
            ...(memory && { memory }),
            ...(memoryFacts && { memoryFacts }),
            logger,
            deadlineMs,
            now,
          },
          deadline,
          customerId,
          reservationId,
          input,
          reservation.allowClarification,
          callbacks,
          startedAt,
          now,
          exceptions,
        );
        completed = true;
        return result;
      } catch (error) {
        if (reservationId && !completed) {
          await releaseReservation(quota, logger, customerId, reservationId);
        }
        throw error;
      } finally {
        deadline.dispose();
      }
    },
  };
}

export type AssistantService = ReturnType<typeof createAssistantService>;
