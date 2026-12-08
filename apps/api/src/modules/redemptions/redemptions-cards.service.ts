import type { StampCardsResponse } from '@cartio/shared';
import type { StampCardsRepository } from './redemptions-cards.repository.ts';

export function createStampCardsService(repository: StampCardsRepository, now = () => new Date()) {
  return {
    async list(customerId: string): Promise<StampCardsResponse> {
      const cards = new Map<string, StampCardsResponse['items'][number]>();
      for (const row of await repository.list(customerId, now())) {
        let card = cards.get(row.merchant.id);
        if (!card) {
          card = {
            merchant: row.merchant,
            balance: row.balance,
            nextExpirationAt: row.nextExpirationAt?.toISOString() ?? null,
            rewards: [],
          };
          cards.set(row.merchant.id, card);
        }
        if (row.reward) {
          card.rewards.push({
            ...row.reward,
            stampsNeeded: Math.max(0, row.reward.stampCost - card.balance),
          });
        }
      }
      return { items: [...cards.values()] };
    },
  };
}

export type StampCardsService = ReturnType<typeof createStampCardsService>;
