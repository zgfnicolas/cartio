import {
  ASSISTANT_RESERVATION_TTL_MS,
  ASSISTANT_RETENTION_MS,
  evaluateAssistantQuota,
} from './assistant-quota.rules.ts';
import type { AssistantQuotaRepository } from './assistant-quota.repository.ts';

const RECENT_QUERY_WINDOW_MS = 48 * 60 * 60_000;

export type AssistantQuotaFailure =
  'customer_unavailable' | 'daily_limit' | 'minute_limit' | 'in_progress';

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
};

export function createAssistantQuotaService({
  repository,
  timeZone = 'America/Argentina/Buenos_Aires',
  now = () => new Date(),
}: AssistantQuotaServiceDeps) {
  return {
    async reserve(customerId: string, question: string) {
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
        const block = evaluateAssistantQuota({
          now: reservedAt,
          timeZone,
          queries: recentQueries,
        });
        if (block) throw new AssistantQuotaError(block.reason, block.retryAfterSeconds);

        return tx.createReservation(customerId, question, reservedAt);
      });
    },

    async complete(
      customerId: string,
      reservationId: string,
      answer: string,
      toolsUsed: readonly string[],
    ) {
      return repository.transaction(async (tx) => {
        if (!(await tx.lockVerifiedCustomer(customerId))) return false;
        return tx.completeReservation(customerId, reservationId, answer, toolsUsed);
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
