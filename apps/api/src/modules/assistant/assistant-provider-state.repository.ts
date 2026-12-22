import { inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { assistantProviderState } from '../../db/schema/index.ts';
import {
  utcDayString,
  type AssistantProviderPauseReason,
  type AssistantProviderStateRecord,
} from './assistant-provider-chain.rules.ts';

export type RecordProviderPauseInput = {
  providerKey: string;
  pausedUntil: Date;
  pauseReason: AssistantProviderPauseReason;
  now: Date;
};

export type RecordProviderTokenUsageInput = {
  providerKey: string;
  tokens: number;
  now: Date;
};

/**
 * Persiste pausas y consumo diario por entrada de la cadena de proveedores (`RN-44`, `RN-31`).
 * Cada escritura usa `ON CONFLICT DO UPDATE` atómico para soportar concurrencia y reinicios.
 */
export function createAssistantProviderStateRepository(db: Db) {
  return {
    async findByKeys(
      providerKeys: readonly string[],
    ): Promise<Map<string, AssistantProviderStateRecord>> {
      const states = new Map<string, AssistantProviderStateRecord>();
      if (providerKeys.length === 0) return states;

      const rows = await db
        .select({
          providerKey: assistantProviderState.providerKey,
          pausedUntil: assistantProviderState.pausedUntil,
          pauseReason: assistantProviderState.pauseReason,
          tokensUsedToday: assistantProviderState.tokensUsedToday,
          usageDay: assistantProviderState.usageDay,
        })
        .from(assistantProviderState)
        .where(inArray(assistantProviderState.providerKey, [...providerKeys]));

      for (const row of rows) {
        states.set(row.providerKey, row);
      }
      return states;
    },

    async recordPause({
      providerKey,
      pausedUntil,
      pauseReason,
      now,
    }: RecordProviderPauseInput): Promise<void> {
      const day = utcDayString(now);
      await db
        .insert(assistantProviderState)
        .values({
          providerKey,
          pausedUntil,
          pauseReason,
          tokensUsedToday: 0,
          usageDay: day,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: assistantProviderState.providerKey,
          set: {
            pausedUntil: sql`CASE WHEN ${assistantProviderState.pausedUntil} IS NULL OR excluded.paused_until > ${assistantProviderState.pausedUntil} THEN excluded.paused_until ELSE ${assistantProviderState.pausedUntil} END`,
            pauseReason: sql`CASE WHEN ${assistantProviderState.pausedUntil} IS NULL OR excluded.paused_until >= ${assistantProviderState.pausedUntil} THEN excluded.pause_reason ELSE ${assistantProviderState.pauseReason} END`,
            tokensUsedToday: sql`CASE WHEN ${assistantProviderState.usageDay} < excluded.usage_day THEN 0 ELSE ${assistantProviderState.tokensUsedToday} END`,
            usageDay: sql`GREATEST(${assistantProviderState.usageDay}, excluded.usage_day)`,
            updatedAt: sql`GREATEST(${assistantProviderState.updatedAt}, excluded.updated_at)`,
          },
        });
    },

    async recordTokenUsage({
      providerKey,
      tokens,
      now,
    }: RecordProviderTokenUsageInput): Promise<void> {
      if (tokens <= 0) return;
      const day = utcDayString(now);
      await db
        .insert(assistantProviderState)
        .values({
          providerKey,
          pausedUntil: null,
          pauseReason: null,
          tokensUsedToday: tokens,
          usageDay: day,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: assistantProviderState.providerKey,
          set: {
            tokensUsedToday: sql`CASE WHEN ${assistantProviderState.usageDay} < excluded.usage_day THEN excluded.tokens_used_today WHEN ${assistantProviderState.usageDay} = excluded.usage_day THEN ${assistantProviderState.tokensUsedToday} + excluded.tokens_used_today ELSE ${assistantProviderState.tokensUsedToday} END`,
            usageDay: sql`GREATEST(${assistantProviderState.usageDay}, excluded.usage_day)`,
            updatedAt: sql`GREATEST(${assistantProviderState.updatedAt}, excluded.updated_at)`,
          },
        });
    },
  };
}

export type AssistantProviderStateRepository = ReturnType<
  typeof createAssistantProviderStateRepository
>;
