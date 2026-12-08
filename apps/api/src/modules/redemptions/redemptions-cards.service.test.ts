import { expect, it, vi } from 'vitest';
import type { StampCardsRepository } from './redemptions-cards.repository.ts';
import { createStampCardsService } from './redemptions-cards.service.ts';

it('hu08 agrupa las recompensas del comercio y calcula el faltante con mínimo de cero', async () => {
  const at = new Date('2026-01-10T15:00:00Z');
  const nextExpirationAt = new Date('2026-01-11T15:00:00Z');
  const merchant = { id: 'merchant', name: 'Café', active: false };
  const row = { merchant, balance: 3, nextExpirationAt };
  const list = vi.fn<StampCardsRepository['list']>().mockResolvedValue([
    { ...row, reward: { id: 'coffee', name: 'Café', stampCost: 2 } },
    { ...row, reward: { id: 'tea', name: 'Té', stampCost: 5 } },
  ]);
  const now = vi.fn(() => at);
  const service = createStampCardsService({ list }, now);

  expect(await service.list('customer')).toEqual({
    items: [
      {
        merchant,
        balance: 3,
        nextExpirationAt: nextExpirationAt.toISOString(),
        rewards: [
          { id: 'coffee', name: 'Café', stampCost: 2, stampsNeeded: 0 },
          { id: 'tea', name: 'Té', stampCost: 5, stampsNeeded: 2 },
        ],
      },
    ],
  });
  expect(now).toHaveBeenCalledTimes(1);
  expect(list).toHaveBeenCalledExactlyOnceWith('customer', at);
});
