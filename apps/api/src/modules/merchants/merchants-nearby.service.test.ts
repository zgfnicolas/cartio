import { nearbyMerchantsRequestSchema } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import type { MerchantNearbyRepository } from './merchants-nearby.repository.ts';
import {
  InvalidMerchantNearbyCursorError,
  decodeMerchantNearbyCursor,
  encodeMerchantNearbyCursor,
} from './merchants-nearby.rules.ts';
import { createMerchantNearbyService } from './merchants-nearby.service.ts';

// Jueves 2026-12-03 21:30 en Argentina (00:30 UTC del viernes).
const now = new Date('2026-12-04T00:30:00.000Z');
const defaultLocation = { longitude: -58.834, latitude: -27.469 };
type Row = Awaited<ReturnType<MerchantNearbyRepository['findNearby']>>[number];

function row(index: number, overrides: Partial<Row> = {}): Row {
  return {
    id: `00000000-0000-4000-8000-00000000000${index}`,
    slug: `comercio-${index}`,
    name: `Comercio ${index}`,
    typeSlug: 'cafe',
    address: 'Calle 123',
    priceRange: 2,
    logoPath: null,
    coverPath: null,
    scoreSum: 0,
    reviewCount: 0,
    distanceMeters: index * 100,
    distanceMetersExact: index * 100 + 0.125,
    openingHours: [],
    featuredReward: null,
    ...overrides,
  };
}

function setup(rows: Row[]) {
  const repository = {
    findNearby: vi.fn<MerchantNearbyRepository['findNearby']>().mockResolvedValue(rows),
  };
  const service = createMerchantNearbyService({
    repository,
    storage: { publicUrl: (path: string) => `https://storage.example.test/${path}` },
    now: () => now,
  });
  return { repository, service };
}

describe('servicio de búsqueda de comercios por cercanía', () => {
  it('redondea la ubicación a ~100 m antes de consultar al repositorio', async () => {
    const { service, repository } = setup([]);
    await service.search(
      nearbyMerchantsRequestSchema.parse({
        location: { longitude: -58.834189, latitude: -27.469412 },
      }),
    );

    expect(repository.findNearby).toHaveBeenCalledWith(
      expect.objectContaining({
        location: { longitude: -58.834, latitude: -27.469 },
        radiusMeters: 10_000,
        limit: 20,
      }),
    );
  });

  it('devuelve la página pedida con distanceMeters y cursor con la distancia exacta sin exponerla', async () => {
    const { service, repository } = setup([row(1), row(2), row(3)]);
    const page = await service.search(
      nearbyMerchantsRequestSchema.parse({ location: defaultLocation, limit: 2 }),
    );

    expect(page.items.map((item) => [item.slug, item.distanceMeters])).toEqual([
      ['comercio-1', 100],
      ['comercio-2', 200],
    ]);
    expect(page.items[0]).not.toHaveProperty('distanceMetersExact');
    expect(page.nextCursor).not.toBeNull();
    expect(decodeMerchantNearbyCursor(page.nextCursor ?? '')).toEqual({
      distanceMetersExact: 200.125,
      id: row(2).id,
    });
    expect(repository.findNearby).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 2, openAtWeekMinute: undefined }),
    );
  });

  it('sin más resultados devuelve nextCursor null, incluso cuando rows.length === limit', async () => {
    const { service } = setup([row(1)]);
    const page = await service.search(
      nearbyMerchantsRequestSchema.parse({ location: defaultLocation }),
    );
    expect(page.nextCursor).toBeNull();

    const exact = setup([row(1), row(2)]);
    const exactPage = await exact.service.search(
      nearbyMerchantsRequestSchema.parse({ location: defaultLocation, limit: 2 }),
    );
    expect(exactPage.items).toHaveLength(2);
    expect(exactPage.nextCursor).toBeNull();
  });

  it('rn40 y rn41 filtra por abierto ahora con el minuto de la semana en hora de Argentina', async () => {
    const thursdayNight = { dayOfWeek: 4, opensAt: '20:00:00', closesAt: '23:00:00' };
    const { service, repository } = setup([row(1, { openingHours: [thursdayNight] })]);
    const page = await service.search(
      nearbyMerchantsRequestSchema.parse({
        location: defaultLocation,
        q: '  Junín  ',
        openNow: true,
        type: 'cafe',
        minScore: 4,
        priceRange: [1, 2],
        tags: ['vegan'],
      }),
    );

    expect(repository.findNearby).toHaveBeenCalledWith(
      expect.objectContaining({
        q: 'Junín',
        openAtWeekMinute: 4 * 1440 + 21 * 60 + 30,
        type: 'cafe',
        minScore: 4,
        priceRanges: [1, 2],
        tags: ['vegan'],
      }),
    );
    expect(page.items[0]?.openNow).toBe(true);

    repository.findNearby.mockClear();
    const withoutFilter = await service.search(
      nearbyMerchantsRequestSchema.parse({ location: defaultLocation, openNow: false }),
    );
    expect(repository.findNearby).toHaveBeenCalledWith(
      expect.objectContaining({ openAtWeekMinute: undefined }),
    );
    expect(withoutFilter.items[0]?.openNow).toBe(true);
  });

  it('rn14 arma la tarjeta y rn26 conserva la recompensa destacada', async () => {
    const featuredReward = { name: 'Café de especialidad', stampCost: 5 };
    const { service } = setup([
      row(1, { scoreSum: 14, reviewCount: 3, logoPath: 'merchants/x/logo.png', featuredReward }),
      row(2, { scoreSum: 9, reviewCount: 2 }),
    ]);

    const { items } = await service.search(
      nearbyMerchantsRequestSchema.parse({ location: defaultLocation }),
    );

    expect(items[0]).toMatchObject({
      averageScore: 4.7,
      reviewCount: 3,
      isNew: false,
      logoUrl: 'https://storage.example.test/merchants/x/logo.png',
      coverUrl: null,
      openNow: false,
      distanceMeters: 100,
      featuredReward,
    });
    expect(items[1]).toMatchObject({
      averageScore: null,
      reviewCount: 2,
      isNew: true,
      distanceMeters: 200,
      featuredReward: null,
    });
  });

  it('pasa el cursor decodificado y rechaza uno inválido sin consultar al repositorio', async () => {
    const { service, repository } = setup([]);
    const cursor = { distanceMetersExact: 342.75, id: row(1).id };
    await service.search(
      nearbyMerchantsRequestSchema.parse({
        location: defaultLocation,
        cursor: encodeMerchantNearbyCursor(cursor),
      }),
    );
    expect(repository.findNearby).toHaveBeenCalledWith(expect.objectContaining({ cursor }));

    repository.findNearby.mockClear();
    await expect(
      service.search(
        nearbyMerchantsRequestSchema.parse({
          location: defaultLocation,
          cursor: 'manipulado',
        }),
      ),
    ).rejects.toBeInstanceOf(InvalidMerchantNearbyCursorError);
    expect(repository.findNearby).not.toHaveBeenCalled();
  });
});
