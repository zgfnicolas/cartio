import { describe, expect, it, vi } from 'vitest';
import { createMerchantHighlightsService } from './merchants-highlights.service.ts';

const row = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  address: 'Junín 1290',
  priceRange: 2,
  logoPath: 'logos/sur.webp',
  coverPath: null,
  scoreSum: 45,
  reviewCount: 10,
  openingHours: [{ dayOfWeek: 0, opensAt: '20:00:00', closesAt: '23:59:00' }],
  featuredReward: { name: 'Café', stampCost: 5 },
};

describe('createMerchantHighlightsService', () => {
  it('rn14 rn41 rn47 pide 10, arma la tarjeta y descarta un tipo fuera de catálogo', async () => {
    const listHighlights = vi
      .fn()
      .mockResolvedValue([row, { ...row, slug: 'raro', typeSlug: 'kiosco' }]);
    const service = createMerchantHighlightsService({
      repository: { listHighlights },
      storage: { publicUrl: (path) => `https://cdn.cartio.test/${path}` },
    });

    const cards = await service.listHighlights({ dayOfWeek: 0, minutes: 22 * 60 });

    expect(listHighlights).toHaveBeenCalledWith(10);
    expect(cards).toEqual([
      expect.objectContaining({
        slug: 'cafe-sur',
        averageScore: 4.5,
        openNow: true,
        logoUrl: 'https://cdn.cartio.test/logos/sur.webp',
        featuredReward: row.featuredReward,
      }),
    ]);
  });
});
