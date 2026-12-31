import { describe, expect, it, vi } from 'vitest';
import { createMenuHighlightsService } from './menu-highlights.service.ts';

const row = {
  id: '00000000-0000-4000-8000-000000000010',
  name: 'Chipá',
  description: null,
  priceCents: 2000,
  photoPath: null,
  tags: ['gluten_free', 'etiqueta-vieja'],
  categoryName: 'Panadería',
  scoreSum: 9,
  reviewCount: 2,
  merchantId: '00000000-0000-4000-8000-000000000001',
  merchantSlug: 'cafe-sur',
  merchantName: 'Café Sur',
  merchantTypeSlug: 'cafe',
  merchantAddress: 'Junín 1290',
  merchantPriceRange: 2,
  merchantLogoPath: null,
  openingHours: [{ dayOfWeek: 0, opensAt: '08:00:00', closesAt: '12:00:00' }],
  featuredReward: null,
};

describe('createMenuHighlightsService', () => {
  it('rn14 rn41 rn47 pide 10 con 2 por comercio y descarta un rango de precio inválido', async () => {
    const listHighlights = vi.fn().mockResolvedValue([row, { ...row, merchantPriceRange: 9 }]);
    const service = createMenuHighlightsService({
      repository: { listHighlights },
      storage: { publicUrl: (path) => `https://cdn.cartio.test/${path}` },
    });

    const items = await service.listHighlights({ dayOfWeek: 0, minutes: 22 * 60 });

    expect(listHighlights).toHaveBeenCalledWith(10, 2);
    expect(items).toEqual([
      expect.objectContaining({
        name: 'Chipá',
        isNew: true,
        averageScore: null,
        tags: ['gluten_free'],
        merchant: expect.objectContaining({ openNow: false }) as unknown,
      }),
    ]);
  });
});
