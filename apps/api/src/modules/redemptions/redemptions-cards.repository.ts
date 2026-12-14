import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants, rewards, stamps } from '../../db/schema/index.ts';
import { availableStampAt } from './redemptions-balance.repository.ts';

export function createStampCardsRepository(db: Pick<Db, 'select'>) {
  return {
    async list(customerId: string, at: Date) {
      const available = availableStampAt(at);
      // Agrupa también los sellos que ya no cuentan para conservar los cartones con saldo cero.
      const cards = db
        .select({
          merchantId: stamps.merchantId,
          balance: sql`count(*) filter (where ${available})`.mapWith(Number).as('balance'),
          nextExpirationAt: sql`min(${stamps.expiresAt}) filter (where ${available})`
            .mapWith(stamps.expiresAt)
            .as('next_expiration_at'),
        })
        .from(stamps)
        .where(eq(stamps.customerId, customerId))
        .groupBy(stamps.merchantId)
        .as('cards');

      return (
        db
          .select({
            merchant: { id: merchants.id, name: merchants.name, active: merchants.active },
            balance: cards.balance,
            nextExpirationAt: cards.nextExpirationAt,
            reward: { id: rewards.id, name: rewards.name, stampCost: rewards.stampCost },
          })
          .from(cards)
          // RN-24: el estado inactivo se informa y el cartón sigue visible.
          .innerJoin(merchants, eq(merchants.id, cards.merchantId))
          .leftJoin(
            rewards,
            and(eq(rewards.merchantId, cards.merchantId), eq(rewards.active, true)),
          )
          .orderBy(asc(merchants.name), asc(merchants.id), asc(rewards.stampCost), asc(rewards.id))
      );
    },
  };
}

export type StampCardsRepository = ReturnType<typeof createStampCardsRepository>;
