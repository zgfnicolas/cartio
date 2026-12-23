import { describe, expect, it, vi } from 'vitest';
import type {
  FavoriteTransaction,
  MerchantFavoritesRepository,
} from './merchants-favorites.repository.ts';
import {
  ASSISTANT_FAVORITES_LIMIT,
  createMerchantFavoritesService,
  FavoriteCustomerNotFoundError,
  FavoriteMerchantNotFoundError,
} from './merchants-favorites.service.ts';

const customerId = '8b8a59a9-3bee-4aed-9dab-de409c83d2ab';
const merchantId = '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0';
const now = new Date('2026-12-06T04:30:00Z'); // Domingo 01:30 en Argentina

type FavoriteRow = Awaited<ReturnType<MerchantFavoritesRepository['listActiveByCustomer']>>[number];

function makeRow(overrides: Partial<FavoriteRow> = {}): FavoriteRow {
  return {
    id: merchantId,
    slug: 'cafe-del-barrio',
    name: 'Café del barrio',
    typeSlug: 'cafe',
    address: 'Junín 1234',
    priceRange: 2,
    logoPath: `merchants/${merchantId}/11111111-1111-4111-8111-111111111111.webp`,
    coverPath: null,
    scoreSum: 0,
    reviewCount: 0,
    favoritedAt: new Date('2026-12-05T18:00:00.000Z'),
    openingHours: [{ dayOfWeek: 6, opensAt: '20:00:00', closesAt: '02:00:00' }],
    ...overrides,
  };
}

function setup(
  options: {
    rows?: FavoriteRow[];
    hasActiveCustomer?: boolean;
    hasActiveMerchant?: boolean;
    publicUrl?: (path: string) => string;
    clock?: Date;
    timeZone?: string;
  } = {},
) {
  const tx = {
    hasActiveCustomer: vi
      .fn<FavoriteTransaction['hasActiveCustomer']>()
      .mockResolvedValue(options.hasActiveCustomer ?? true),
    hasActiveMerchant: vi
      .fn<FavoriteTransaction['hasActiveMerchant']>()
      .mockResolvedValue(options.hasActiveMerchant ?? true),
    insertIfAbsent: vi.fn<FavoriteTransaction['insertIfAbsent']>().mockResolvedValue(undefined),
  };
  const repository = {
    listActiveByCustomer: vi
      .fn<MerchantFavoritesRepository['listActiveByCustomer']>()
      .mockResolvedValue(options.rows ?? [makeRow()]),
    listActiveMerchantIds: vi
      .fn<MerchantFavoritesRepository['listActiveMerchantIds']>()
      .mockResolvedValue([]),
    transaction: <T>(operation: (transaction: FavoriteTransaction) => Promise<T>) => operation(tx),
    remove: vi.fn<MerchantFavoritesRepository['remove']>().mockResolvedValue(undefined),
  };
  const storage = {
    publicUrl: vi.fn(options.publicUrl ?? ((path: string) => `https://cdn.example.test/${path}`)),
  };
  const service = createMerchantFavoritesService({
    repository,
    storage,
    now: () => options.clock ?? now,
    ...(options.timeZone !== undefined && { timeZone: options.timeZone }),
  });
  return { service, repository, tx, storage };
}

describe('favoritos del cliente para el asistente (#334)', () => {
  it('rn24 pide los ids del propio cliente con el tope del asistente y devuelve solo ids', async () => {
    const { service, repository } = setup();
    repository.listActiveMerchantIds.mockResolvedValue([merchantId]);

    const ids = await service.listActiveMerchantIds(customerId);

    expect(ids).toEqual([merchantId]);
    expect(repository.listActiveMerchantIds).toHaveBeenCalledExactlyOnceWith(
      customerId,
      ASSISTANT_FAVORITES_LIMIT,
    );
  });

  it('rn24 sin favoritos devuelve una lista vacía', async () => {
    const { service } = setup();

    expect(await service.listActiveMerchantIds(customerId)).toEqual([]);
  });
});

describe('favoritos del cliente', () => {
  it('rn14 marca como Nuevo con menos de 3 reseñas, calcula Puntuación desde 3 y resuelve imágenes', async () => {
    const logoPath = `merchants/${merchantId}/11111111-1111-4111-8111-111111111111.webp`;
    const coverPath = `merchants/${merchantId}/22222222-2222-4222-8222-222222222222.webp`;
    const { service, repository } = setup({
      rows: [
        makeRow({
          id: '11111111-1111-4111-8111-111111111111',
          logoPath,
          coverPath,
          scoreSum: 9,
          reviewCount: 2,
        }),
        makeRow({
          id: '22222222-2222-4222-8222-222222222222',
          logoPath: null,
          coverPath: null,
          scoreSum: 14,
          reviewCount: 3,
        }),
      ],
    });

    const result = await service.listFavorites(customerId);
    expect(repository.listActiveByCustomer).toHaveBeenCalledExactlyOnceWith(customerId);
    expect(result.items[0]).toMatchObject({
      logoUrl: `https://cdn.example.test/${logoPath}`,
      coverUrl: `https://cdn.example.test/${coverPath}`,
      reviewCount: 2,
      averageScore: null,
      isNew: true,
    });
    expect(result.items[1]).toMatchObject({
      logoUrl: null,
      coverUrl: null,
      reviewCount: 3,
      averageScore: 4.7,
      isNew: false,
    });
  });

  it('rn40 y rn41 calcula abierto ahora según la zona horaria inyectada, incluso en cruce de medianoche y nocturnas', async () => {
    // Domingo 01:30 en Argentina: dentro de la franja del sábado 20:00–02:00.
    const { service: atDawn } = setup({ clock: new Date('2026-12-06T04:30:00Z') });
    await expect(atDawn.listFavorites(customerId)).resolves.toMatchObject({
      items: [{ openNow: true }],
    });

    // Domingo 02:00 en Argentina: el cierre es exclusivo.
    const { service: atClose } = setup({ clock: new Date('2026-12-06T05:00:00Z') });
    await expect(atClose.listFavorites(customerId)).resolves.toMatchObject({
      items: [{ openNow: false }],
    });

    // Cruce de medianoche en Argentina (sábado 23:30 = 02:30Z vs domingo 00:00 = 03:00Z)
    // y verificación de que el servicio respeta el timeZone inyectado (RN-40).
    const saturdayNightOnly = [
      makeRow({ openingHours: [{ dayOfWeek: 6, opensAt: '22:00:00', closesAt: '23:59:00' }] }),
    ];
    const { service: argentinaBeforeMidnight } = setup({
      rows: saturdayNightOnly,
      clock: new Date('2026-12-06T02:30:00Z'),
      timeZone: 'America/Argentina/Buenos_Aires',
    });
    const { service: argentinaAtMidnight } = setup({
      rows: saturdayNightOnly,
      clock: new Date('2026-12-06T03:00:00Z'),
      timeZone: 'America/Argentina/Buenos_Aires',
    });
    const { service: utcSameInstant } = setup({
      rows: saturdayNightOnly,
      clock: new Date('2026-12-06T02:30:00Z'),
      timeZone: 'UTC',
    });

    await expect(argentinaBeforeMidnight.listFavorites(customerId)).resolves.toMatchObject({
      items: [{ openNow: true }],
    });
    await expect(argentinaAtMidnight.listFavorites(customerId)).resolves.toMatchObject({
      items: [{ openNow: false }],
    });
    await expect(utcSameInstant.listFavorites(customerId)).resolves.toMatchObject({
      items: [{ openNow: false }],
    });
  });

  it('sin Storage configurado devuelve logoUrl y coverUrl en null sin fallar', async () => {
    const { service } = setup({
      rows: [
        makeRow({
          logoPath: `merchants/${merchantId}/11111111-1111-4111-8111-111111111111.webp`,
          coverPath: `merchants/${merchantId}/22222222-2222-4222-8222-222222222222.webp`,
        }),
      ],
      publicUrl: () => {
        throw new Error('storage_not_configured');
      },
    });

    const result = await service.listFavorites(customerId);
    expect(result.items[0]).toMatchObject({
      logoUrl: null,
      coverUrl: null,
      favoritedAt: '2026-12-05T18:00:00.000Z',
    });
  });

  it('hu22 marca un comercio activo usando el reloj inyectado', async () => {
    const { service, tx } = setup();
    await service.addFavorite(customerId, merchantId);
    expect(tx.hasActiveCustomer).toHaveBeenCalledExactlyOnceWith(customerId);
    expect(tx.hasActiveMerchant).toHaveBeenCalledExactlyOnceWith(merchantId);
    expect(tx.insertIfAbsent).toHaveBeenCalledExactlyOnceWith(customerId, merchantId, now);
  });

  it('rn23 rechaza marcar un favorito si la cuenta ya fue dada de baja', async () => {
    const { service, tx } = setup({ hasActiveCustomer: false });
    await expect(service.addFavorite(customerId, merchantId)).rejects.toBeInstanceOf(
      FavoriteCustomerNotFoundError,
    );
    expect(tx.hasActiveMerchant).not.toHaveBeenCalled();
    expect(tx.insertIfAbsent).not.toHaveBeenCalled();
  });

  it('rn24 rechaza marcar un comercio desactivado o inexistente', async () => {
    const { service, tx } = setup({ hasActiveMerchant: false });
    await expect(service.addFavorite(customerId, merchantId)).rejects.toBeInstanceOf(
      FavoriteMerchantNotFoundError,
    );
    expect(tx.insertIfAbsent).not.toHaveBeenCalled();
  });

  it('hu22 desmarca el favorito delegando en el repositorio', async () => {
    const { service, repository } = setup();
    await service.removeFavorite(customerId, merchantId);
    expect(repository.remove).toHaveBeenCalledExactlyOnceWith(customerId, merchantId);
  });
});
