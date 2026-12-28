import { merchantListQuerySchema } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import type { MerchantListingRepository } from './merchants-listing.repository.ts';
import {
  InvalidMerchantListCursorError,
  decodeMerchantListCursor,
  encodeMerchantListCursor,
} from './merchants-listing.rules.ts';
import { createMerchantListingService } from './merchants-listing.service.ts';

// Jueves 2026-12-03 21:30 en Argentina (00:30 UTC del viernes).
const now = new Date('2026-12-04T00:30:00.000Z');
type Row = Awaited<ReturnType<MerchantListingRepository['listActive']>>[number];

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
    adjustedScore: 5 - index / 10,
    openingHours: [],
    featuredReward: null,
    ...overrides,
  };
}

function setup(rows: Row[]) {
  const repository = {
    listActive: vi.fn<MerchantListingRepository['listActive']>().mockResolvedValue(rows),
  };
  const service = createMerchantListingService({
    repository,
    storage: { publicUrl: (path: string) => `https://storage.example.test/${path}` },
    now: () => now,
  });
  return { repository, service };
}

describe('servicio del listado de comercios', () => {
  it('rn15 devuelve la página pedida y un cursor con el puntaje del último', async () => {
    const { service, repository } = setup([row(1), row(2), row(3)]);
    const page = await service.list(merchantListQuerySchema.parse({ limit: '2' }));
    expect(page.items.map((item) => item.slug)).toEqual(['comercio-1', 'comercio-2']);
    expect(page.nextCursor).not.toBeNull();
    expect(decodeMerchantListCursor(page.nextCursor ?? '')).toEqual({
      adjustedScore: 4.8,
      id: row(2).id,
    });
    expect(repository.listActive).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 2, openAtWeekMinute: undefined }),
    );
  });

  it('sin más resultados no hay cursor', async () => {
    const { service } = setup([row(1)]);
    const page = await service.list(merchantListQuerySchema.parse({}));
    expect(page.nextCursor).toBeNull();
  });

  it('rn40 y rn41 filtra por abierto ahora con el minuto de la semana en hora de Argentina', async () => {
    const thursdayNight = { dayOfWeek: 4, opensAt: '20:00:00', closesAt: '23:00:00' };
    const { service, repository } = setup([row(1, { openingHours: [thursdayNight] })]);
    const page = await service.list(merchantListQuerySchema.parse({ openNow: 'true' }));
    expect(repository.listActive).toHaveBeenCalledWith(
      expect.objectContaining({ openAtWeekMinute: 4 * 1440 + 21 * 60 + 30 }),
    );
    expect(page.items[0]?.openNow).toBe(true);
  });

  it('rn14 arma la tarjeta y rn26 conserva la recompensa destacada', async () => {
    const featuredReward = { name: 'Café de especialidad', stampCost: 5 };
    const { service } = setup([
      row(1, { scoreSum: 14, reviewCount: 3, logoPath: 'merchants/x/logo.png', featuredReward }),
      row(2, { scoreSum: 9, reviewCount: 2 }),
    ]);
    const { items } = await service.list(merchantListQuerySchema.parse({}));
    expect(items[0]).toMatchObject({
      averageScore: 4.7,
      reviewCount: 3,
      isNew: false,
      logoUrl: 'https://storage.example.test/merchants/x/logo.png',
      coverUrl: null,
      openNow: false,
      featuredReward,
    });
    expect(items[0]).not.toHaveProperty('adjustedScore');
    expect(items[1]).toMatchObject({
      averageScore: null,
      reviewCount: 2,
      isNew: true,
      featuredReward: null,
    });
  });

  it('pasa el término de búsqueda q al repositorio', async () => {
    const { service, repository } = setup([]);
    await service.list(merchantListQuerySchema.parse({ q: '  Junín  ' }));
    expect(repository.listActive).toHaveBeenCalledWith(expect.objectContaining({ q: 'Junín' }));
  });

  it('pasa el cursor decodificado y rechaza uno inválido sin consultar', async () => {
    const { service, repository } = setup([]);
    const cursor = { adjustedScore: 4.2, id: row(1).id };
    await service.list(merchantListQuerySchema.parse({ cursor: encodeMerchantListCursor(cursor) }));
    expect(repository.listActive).toHaveBeenCalledWith(expect.objectContaining({ cursor }));

    repository.listActive.mockClear();
    await expect(
      service.list(merchantListQuerySchema.parse({ cursor: 'manipulado' })),
    ).rejects.toBeInstanceOf(InvalidMerchantListCursorError);
    expect(repository.listActive).not.toHaveBeenCalled();
  });
});
