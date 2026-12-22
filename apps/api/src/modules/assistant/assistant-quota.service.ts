import {
  allowClarification,
  ASSISTANT_DAILY_TOKEN_LIMIT,
  ASSISTANT_RESERVATION_TTL_MS,
  ASSISTANT_RETENTION_MS,
  businessDayStart,
  evaluateAssistantQuota,
  remainingToday,
  type AssistantQueryKind,
} from './assistant-quota.rules.ts';
import type { AssistantQuotaRepository } from './assistant-quota.repository.ts';

const RECENT_QUERY_WINDOW_MS = 48 * 60 * 60_000;

export type AssistantQuotaFailure =
  | 'customer_unavailable'
  | 'daily_limit'
  | 'request_limit'
  | 'minute_limit'
  | 'in_progress'
  | 'server_busy'
  | 'customer_token_limit';

export type AssistantReservation = {
  reservationId: string;
  /** Falso después de dos repreguntas seguidas: la tercera vuelta tiene que recomendar o abstenerse. */
  allowClarification: boolean;
};

export type AssistantCompletion = {
  kind: AssistantQueryKind;
  usage: { promptTokens: number; completionTokens: number };
};

export class AssistantQuotaError extends Error {
  readonly reason: AssistantQuotaFailure;
  readonly retryAfterSeconds: number | undefined;

  constructor(reason: AssistantQuotaFailure, retryAfterSeconds?: number) {
    super(reason);
    this.name = 'AssistantQuotaError';
    this.reason = reason;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

type AssistantQuotaServiceDeps = {
  repository: Pick<AssistantQuotaRepository, 'transaction'>;
  timeZone?: string;
  now?: () => Date;
  dailyTokenLimit?: number | null;
};

export function createAssistantQuotaService({
  repository,
  timeZone = 'America/Argentina/Buenos_Aires',
  now = () => new Date(),
  dailyTokenLimit = ASSISTANT_DAILY_TOKEN_LIMIT,
}: AssistantQuotaServiceDeps) {
  return {
    async reserve(customerId: string, question: string): Promise<AssistantReservation> {
      const reservedAt = now();
      return repository.transaction(async (tx) => {
        if (!(await tx.lockVerifiedCustomer(customerId))) {
          throw new AssistantQuotaError('customer_unavailable');
        }

        await tx.purgeExpired(reservedAt);
        const recentQueries = await tx.findRecentQueries(
          customerId,
          new Date(reservedAt.getTime() - RECENT_QUERY_WINDOW_MS),
        );
        const serverTokensToday =
          dailyTokenLimit === null
            ? 0
            : await tx.sumTokensSince(businessDayStart(reservedAt, timeZone));
        const block = evaluateAssistantQuota({
          now: reservedAt,
          timeZone,
          queries: recentQueries,
          serverTokensToday,
          serverTokenLimit: dailyTokenLimit,
        });
        if (block) throw new AssistantQuotaError(block.reason, block.retryAfterSeconds);

        return {
          reservationId: await tx.createReservation(customerId, question, reservedAt),
          allowClarification: allowClarification(recentQueries, reservedAt, timeZone),
        };
      });
    },

    async complete(
      customerId: string,
      reservationId: string,
      answer: string,
      toolsUsed: readonly string[],
      { kind, usage }: AssistantCompletion,
    ): Promise<{ remainingToday: number } | undefined> {
      return repository.transaction(async (tx) => {
        if (!(await tx.lockVerifiedCustomer(customerId))) return undefined;
        const completedAt = now();
        const completed = await tx.completeReservation(
          customerId,
          reservationId,
          answer,
          toolsUsed,
          {
            kind,
            promptTokens: usage.promptTokens,
            completionTokens: usage.completionTokens,
          },
        );
        if (!completed) return undefined;
        // Bajo el lock del cliente: el conteo incluye esta consulta y no cambia hasta el commit.
        const queries = await tx.findRecentQueries(
          customerId,
          new Date(completedAt.getTime() - RECENT_QUERY_WINDOW_MS),
        );
        return { remainingToday: remainingToday(queries, completedAt, timeZone) };
      });
    },

    release(customerId: string, reservationId: string) {
      return repository.transaction((tx) => tx.releaseReservation(customerId, reservationId));
    },

    limits: {
      retentionMs: ASSISTANT_RETENTION_MS,
      reservationTtlMs: ASSISTANT_RESERVATION_TTL_MS,
    },
  };
}

export type AssistantQuotaService = ReturnType<typeof createAssistantQuotaService>;
