import type { AssistantQueryRequest } from '@cartio/shared';
import type { Logger } from 'pino';
import { AssistantLoopError } from './assistant-loop.errors.ts';
import { createAssistantDeadline, type AssistantDeadline } from './assistant-loop.deadline.ts';
import type {
  AssistantLoopResult,
  AssistantLoopService,
  AssistantProgressHandler,
} from './assistant-loop.service.ts';
import type { AssistantQuotaService } from './assistant-quota.service.ts';
import {
  buildAssistantPresentation,
  type AssistantPresentation,
} from './assistant-response.service.ts';

type AssistantServiceDependencies = {
  quota: Pick<AssistantQuotaService, 'reserve' | 'complete' | 'release'>;
  loop: Pick<AssistantLoopService, 'run'>;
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
      case 'search_menu_items':
      case 'search_merchants':
      case 'search_reviews':
        return count + execution.result.results.length;
      case 'get_merchant':
        return count + (execution.result.result ? execution.result.result.menuItems.length + 1 : 0);
    }
  }, 0);
}

function completionAnswer(presentation: AssistantPresentation): string {
  return presentation.data.message;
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

async function runAndComplete(
  dependencies: AssistantServiceDependencies,
  deadline: AssistantDeadline,
  customerId: string,
  reservationId: string,
  input: AssistantQueryRequest,
  callbacks: AssistantRequestCallbacks,
  startedAt: number,
  now: () => number,
): Promise<AssistantServiceResult> {
  deadline.assertActive();
  const result = await dependencies.loop.run(input, deadline.signal, callbacks.onProgress);
  deadline.assertActive();
  if (result.toolFailures) throw new AssistantLoopError('tool_unavailable');

  const presentation = buildAssistantPresentation({
    question: input.question,
    answer: result.answer,
    toolResults: result.toolResults,
    plan: result.plan,
  });
  deadline.assertActive();
  const completed = await dependencies.quota.complete(
    customerId,
    reservationId,
    completionAnswer(presentation),
    result.toolsUsed,
  );
  if (!completed) throw new AssistantServiceError();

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
    presentation,
    metrics: {
      durationMs: Math.max(0, Math.round(now() - startedAt)),
      toolsUsed: result.toolsUsed,
      resultCount: countToolResults(result.toolResults),
      rounds: result.rounds,
      toolCalls: result.toolCalls,
      promptTokens: result.usage.promptTokens,
      completionTokens: result.usage.completionTokens,
    },
  };
}

export function createAssistantService({
  quota,
  loop,
  logger,
  deadlineMs = 20_000,
  now = () => performance.now(),
}: AssistantServiceDependencies) {
  return {
    async ask(
      customerId: string,
      input: AssistantQueryRequest,
      callbacks: AssistantRequestCallbacks,
    ): Promise<AssistantServiceResult> {
      const startedAt = now();
      const deadline = createAssistantDeadline(callbacks.signal, now, deadlineMs);
      let reservationId: string | undefined;
      let completed = false;

      try {
        deadline.assertActive();
        ({ reservationId } = await quota.reserve(customerId, input.question));
        const result = await runAndComplete(
          { quota, loop, logger, deadlineMs, now },
          deadline,
          customerId,
          reservationId,
          input,
          callbacks,
          startedAt,
          now,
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
