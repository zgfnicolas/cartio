import { describe, expect, it } from 'vitest';
import type { MerchantMapFilters } from './merchants-map.repository.ts';
import { createMerchantMapService } from './merchants-map.service.ts';

const storage = {
  publicUrl: (path: string) => `https://cdn.cartio.test/${path}`,
};

function makeRow(
  index: number,
  overrides: Partial<{ scoreSum: number; reviewCount: number; coverPath: string | null }> = {},
) {
  return {
    id: `00000000-0000-4000-8000-00000000000${index}`,
    slug: `comercio-${index}`,
    name: `Comercio ${index}`,
    typeSlug: 'cafe',
    address: `San Juan ${100 + index}`,
    priceRange: 2,
    logoPath: `merchants/${index}/logo.webp`,
    coverPath: overrides.coverPath ?? null,
    scoreSum: overrides.scoreSum ?? 18,
    reviewCount: overrides.reviewCount ?? 4,
    location: { x: -58.834, y: -27.469 },
    openingHours: [{ dayOfWeek: 4, opensAt: '20:00:00', closesAt: '23:30:00' }],
  };
}

describe('servicio del viewport del mapa', () => {
  it('rn14 rn40 rn41 usa hora de Argentina tras medianoche UTC, mapea coverUrl y Puntuación', async () => {
    let capturedFilters: MerchantMapFilters | undefined;
    const service = createMerchantMapService({
      repository: {
        findInViewport: (filters) => {
          capturedFilters = filters;
          return Promise.resolve([
            makeRow(1, { scoreSum: 10, reviewCount: 2, coverPath: 'merchants/1/cover.webp' }),
            makeRow(2),
          ]);
        },
      },
      storage,
      // Viernes 00:30 UTC = jueves 21:30 ART (día 4 en Argentina, día 5 en UTC).
      now: () => new Date('2026-12-04T00:30:00.000Z'),
    });

    const result = await service.findInViewport({
      west: -58.85,
      south: -27.49,
      east: -58.8,
      north: -27.45,
      q: 'Junín',
      type: 'cafe',
      openNow: true,
      minScore: 3.5,
      priceRange: [1, 2],
      tags: ['vegan'],
      limit: 2,
    });

    expect(capturedFilters?.q).toBe('Junín');
    expect(capturedFilters?.openAtWeekMinute).toBe(4 * 24 * 60 + 21 * 60 + 30);
    expect(capturedFilters?.type).toBe('cafe');
    expect(capturedFilters?.minScore).toBe(3.5);
    expect(capturedFilters?.priceRanges).toEqual([1, 2]);
    expect(capturedFilters?.tags).toEqual(['vegan']);
    expect(result.truncated).toBe(false);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.averageScore).toBeNull();
    expect(result.items[0]?.isNew).toBe(true);
    expect(result.items[1]?.averageScore).toBe(4.5);
    expect(result.items[1]?.isNew).toBe(false);
    expect(result.items[0]?.openNow).toBe(true);
    expect(result.items[0]?.location).toEqual({ longitude: -58.834, latitude: -27.469 });
    expect(result.items[0]?.logoUrl).toBe('https://cdn.cartio.test/merchants/1/logo.webp');
    expect(result.items[0]?.coverUrl).toBe('https://cdn.cartio.test/merchants/1/cover.webp');
  });

  it('sin openNow no filtra por minuto de semana y marca truncated con limit + 1', async () => {
    let capturedOpenMinute: number | undefined = 123;
    const service = createMerchantMapService({
      repository: {
        findInViewport: (filters) => {
          capturedOpenMinute = filters.openAtWeekMinute;
          return Promise.resolve([makeRow(1), makeRow(2), makeRow(3)]);
        },
      },
      storage,
      now: () => new Date('2026-12-14T17:30:00.000Z'),
    });

    const result = await service.findInViewport({
      west: -58.85,
      south: -27.49,
      east: -58.8,
      north: -27.45,
      limit: 2,
    });

    expect(capturedOpenMinute).toBeUndefined();
    expect(result.truncated).toBe(true);
    expect(result.items).toHaveLength(2);
  });
});
