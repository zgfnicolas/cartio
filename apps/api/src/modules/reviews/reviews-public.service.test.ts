import { describe, expect, it, vi } from 'vitest';
import type { PublicReviewRow, PublicReviewsRepository } from './reviews-public.repository.ts';
import {
  DEACTIVATED_AUTHOR_NAME,
  InvalidReviewListCursorError,
  decodePublicReviewCursor,
  encodePublicReviewCursor,
} from './reviews-public.rules.ts';
import {
  PublicReviewsMerchantNotFoundError,
  createManagedReviewsService,
  createPublicReviewsService,
} from './reviews-public.service.ts';

const merchantId = '22222222-2222-4222-8222-222222222222';
const validBody = 'a'.repeat(80);

function makeReviewRow(overrides: Partial<PublicReviewRow> = {}): PublicReviewRow {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    merchantId,
    authorName: 'Facundo Gómez',
    authorDeactivatedAt: null,
    overall: 5,
    food: 5,
    service: 4,
    ambience: null,
    cleanliness: null,
    valueForMoney: null,
    mealTime: 'dinner',
    serviceMode: 'dine_in',
    occasion: null,
    spendPerPersonCents: 150000,
    waitTime: null,
    tags: ['fast'],
    title: 'Muy bueno',
    body: validBody,
    wouldReturn: true,
    createdAt: new Date('2026-12-06T15:00:00.000Z'),
    editedAt: null,
    items: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        menuItemId: '55555555-5555-4555-8555-555555555555',
        menuItemName: 'Café con leche',
        customName: null,
        score: 5,
        tags: ['cremoso'],
        comment: 'Excelente',
        recommends: true,
      },
    ],
    photos: [
      {
        id: '66666666-6666-4666-8666-666666666666',
        path: 'reviews/33333333-3333-4333-8333-333333333333/photo.jpg',
        sortOrder: 0,
      },
    ],
    reply: {
      body: 'Gracias por visitarnos',
      createdAt: new Date('2026-12-06T16:00:00.000Z'),
      editedAt: null,
    },
    ...overrides,
  };
}

function setup() {
  const repository = {
    findActiveMerchantIdBySlug: vi
      .fn<PublicReviewsRepository['findActiveMerchantIdBySlug']>()
      .mockResolvedValue(merchantId),
    listPublishedByMerchant: vi
      .fn<PublicReviewsRepository['listPublishedByMerchant']>()
      .mockResolvedValue([]),
  };
  const storage = {
    publicUrl: vi.fn((path: string) => `https://storage.example.test/${path}`),
  };
  return {
    service: createPublicReviewsService({ repository, storage }),
    repository,
    storage,
  };
}

it('hu18 conserva los totales y la proyección pública y rechaza un permiso revocado', async () => {
  const { storage } = setup();
  const row = makeReviewRow({ reply: null });
  const readManagedPage = vi
    .fn<PublicReviewsRepository['readManagedPage']>()
    .mockResolvedValueOnce({ rows: [row], counts: { all: 6, unanswered: 2 } })
    .mockResolvedValueOnce(undefined);
  const list = createManagedReviewsService({ readManagedPage }, storage);
  const query = { filter: 'unanswered', limit: 20 } as const;
  const result = await list('owner', merchantId, query);
  expect(readManagedPage).toHaveBeenCalledWith('owner', merchantId, {
    cursor: undefined,
    limit: 20,
    unanswered: true,
  });
  expect(result).toMatchObject({
    counts: { all: 6, unanswered: 2 },
    items: [{ id: row.id, authorName: 'Facundo', reply: null }],
    nextCursor: null,
  });
  await expect(list('owner', merchantId, query)).rejects.toBeInstanceOf(
    PublicReviewsMerchantNotFoundError,
  );
});

describe('listado público de reseñas', () => {
  it('hu04 y rn23 expone nombre de pila, conserva "Usuario dado de baja", resuelve ítems, fotos y respuesta', async () => {
    const { service, repository } = setup();
    const newer = makeReviewRow();
    const older = makeReviewRow({
      id: '33333333-3333-4333-8333-333333333332',
      authorName: 'Usuario dado de baja',
      authorDeactivatedAt: new Date('2026-12-06T18:00:00.000Z'),
      createdAt: new Date('2026-12-05T15:00:00.000Z'),
      items: [
        {
          id: '44444444-4444-4444-8444-444444444445',
          menuItemId: null,
          menuItemName: null,
          customName: 'Flan casero',
          score: 4,
          tags: [],
          comment: null,
          recommends: true,
        },
      ],
      photos: [],
      reply: null,
    });
    const extra = makeReviewRow({
      id: '33333333-3333-4333-8333-333333333331',
      createdAt: new Date('2026-12-04T15:00:00.000Z'),
    });
    repository.listPublishedByMerchant.mockResolvedValueOnce([newer, older, extra]);

    const result = await service.listByMerchantSlug('cafe-del-barrio', { limit: 2 });

    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.authorName).toBe('Facundo');
    expect(result.items[0]?.items[0]?.name).toBe('Café con leche');
    expect(result.items[0]?.photos).toEqual([
      {
        id: '66666666-6666-4666-8666-666666666666',
        url: 'https://storage.example.test/reviews/33333333-3333-4333-8333-333333333333/photo.jpg',
        sortOrder: 0,
      },
    ]);
    expect(result.items[0]?.reply).toEqual({
      body: 'Gracias por visitarnos',
      createdAt: '2026-12-06T16:00:00.000Z',
      editedAt: null,
    });
    expect(result.items[1]?.authorName).toBe(DEACTIVATED_AUTHOR_NAME);
    expect(result.items[1]?.items[0]?.name).toBe('Flan casero');
    expect(result.nextCursor).not.toBeNull();
    expect(decodePublicReviewCursor(result.nextCursor!)).toEqual({
      createdAt: older.createdAt,
      id: older.id,
    });
  });

  it('rn24 falla con PublicReviewsMerchantNotFoundError si el comercio no existe o está desactivado', async () => {
    const { service, repository } = setup();
    repository.findActiveMerchantIdBySlug.mockResolvedValueOnce(undefined);

    await expect(service.listByMerchantSlug('inexistente', { limit: 20 })).rejects.toBeInstanceOf(
      PublicReviewsMerchantNotFoundError,
    );
    expect(repository.listPublishedByMerchant).not.toHaveBeenCalled();
  });

  it('rechaza un cursor manipulado antes de consultar la base', async () => {
    const { service, repository } = setup();

    await expect(
      service.listByMerchantSlug('cafe-del-barrio', { cursor: 'cursor-invalido', limit: 20 }),
    ).rejects.toBeInstanceOf(InvalidReviewListCursorError);
    expect(repository.findActiveMerchantIdBySlug).not.toHaveBeenCalled();
  });

  it('omite fotos que no se pueden resolver con Storage sin fallar el listado', async () => {
    const { service, repository, storage } = setup();
    storage.publicUrl.mockImplementationOnce(() => {
      throw new Error('storage_not_configured');
    });
    repository.listPublishedByMerchant.mockResolvedValueOnce([makeReviewRow()]);

    const result = await service.listByMerchantSlug('cafe-del-barrio', { limit: 20 });
    expect(result.items[0]?.photos).toEqual([]);
  });

  it('reenvía un cursor válido, formatea editedAt y devuelve nextCursor null cuando no hay más páginas', async () => {
    const { service, repository } = setup();
    const cursor = {
      createdAt: new Date('2026-12-06T15:00:00.000Z'),
      id: '33333333-3333-4333-8333-333333333333',
    };
    const edited = makeReviewRow({
      editedAt: new Date('2026-12-06T17:00:00.000Z'),
      reply: {
        body: 'Respuesta editada',
        createdAt: new Date('2026-12-06T16:00:00.000Z'),
        editedAt: new Date('2026-12-06T18:00:00.000Z'),
      },
    });
    repository.listPublishedByMerchant.mockResolvedValueOnce([edited]);

    const exactPage = await service.listByMerchantSlug('cafe-del-barrio', {
      cursor: encodePublicReviewCursor(cursor),
      limit: 1,
    });
    expect(repository.listPublishedByMerchant).toHaveBeenCalledExactlyOnceWith(merchantId, {
      cursor,
      limit: 1,
    });
    expect(exactPage.nextCursor).toBeNull();
    expect(exactPage.items[0]).toMatchObject({
      editedAt: '2026-12-06T17:00:00.000Z',
      reply: {
        body: 'Respuesta editada',
        createdAt: '2026-12-06T16:00:00.000Z',
        editedAt: '2026-12-06T18:00:00.000Z',
      },
    });

    const empty = await service.listByMerchantSlug('cafe-del-barrio', { limit: 20 });
    expect(empty).toEqual({ items: [], nextCursor: null });
  });
});
