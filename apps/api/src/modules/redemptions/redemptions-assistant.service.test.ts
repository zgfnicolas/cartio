import { describe, expect, it, vi } from 'vitest';
import { createRedemptionsAssistantService } from './redemptions-assistant.service.ts';

describe('createRedemptionsAssistantService (#332)', () => {
  it('rn24, rn26 y rn30 normaliza query, omite filtros vacíos y calcula el resumen de puntaje del producto', async () => {
    const findActiveRewards = vi.fn().mockResolvedValue([
      {
        rewardId: 'r1',
        name: 'Cortado gratis',
        description: null,
        stampCost: 5,
        merchantId: 'm1',
        merchantSlug: 'cafe-sur',
        merchantName: 'Café Sur',
        merchantTypeSlug: 'cafe',
        menuItemId: 'i1',
        menuItemName: 'Cortado',
        menuItemPriceCents: 2500,
        menuItemScoreSum: 18,
        menuItemReviewCount: 4,
        menuItemAdjustedScore: 4.4,
        categoryName: 'Cafetería',
      },
    ]);
    const service = createRedemptionsAssistantService({ repository: { findActiveRewards } });

    const { results } = await service.findActiveRewards({
      query: '  ¿Cortado?! ',
      maxStampCost: 6,
      limit: 5,
    });

    expect(findActiveRewards).toHaveBeenCalledWith({
      text: 'Cortado',
      maxStampCost: 6,
      limit: 5,
    });
    expect(results).toEqual([
      expect.objectContaining({
        rewardId: 'r1',
        merchantTypeSlug: 'cafe',
        menuItemAverageScore: 4.5,
        menuItemReviewCount: 4,
        menuItemAdjustedScore: 4.4,
      }),
    ]);

    findActiveRewards.mockResolvedValueOnce([]);
    await service.findActiveRewards({ query: '¿?', limit: 3 });
    expect(findActiveRewards).toHaveBeenLastCalledWith({ limit: 3 });
  });
});
