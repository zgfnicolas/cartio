import { describe, expect, it, vi } from 'vitest';
import type { ReviewsTransaction } from './reviews.repository.ts';
import { ReviewError, createReviewsService } from './reviews.service.ts';

const customerId = '8b8a59a9-3bee-4aed-9dab-de409c83d2ab';
const merchantId = '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0';
const reviewId = '33333333-3333-4333-8333-333333333333';
const itemA = '11111111-1111-4111-8111-111111111111';
const itemB = '22222222-2222-4222-8222-222222222222';
const itemC = '44444444-4444-4444-8444-444444444444';
const publishedAt = new Date('2026-12-05T15:00:00.000Z');
const now = new Date('2026-12-06T15:00:00.000Z');

type LockedReview = NonNullable<Awaited<ReturnType<ReviewsTransaction['lockAuthorReview']>>>;
type ReviewItem = Awaited<ReturnType<ReviewsTransaction['listReviewMenuItems']>>[number];

const item = (menuItemId: string | null, score: number): ReviewItem => ({
  id: `${menuItemId ?? 'custom'}-${score}`,
  menuItemId,
  customName: menuItemId === null ? 'Postre del día' : null,
  score,
  tags: [],
  comment: null,
  recommends: true,
});

function baseReview(overrides: Partial<LockedReview> = {}): LockedReview {
  return {
    id: reviewId,
    visitId: '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
    merchantId,
    overall: 4,
    food: 4,
    service: null,
    ambience: null,
    cleanliness: null,
    valueForMoney: null,
    mealTime: null,
    serviceMode: null,
    occasion: null,
    spendPerPersonCents: null,
    waitTime: null,
    tags: [],
    title: null,
    body: 'a'.repeat(80),
    wouldReturn: null,
    status: 'published',
    createdAt: publishedAt,
    editedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

function setup(
  options: {
    review?: LockedReview | null;
    items?: ReviewItem[];
    isMember?: boolean;
    merchantActive?: boolean;
    menuItems?: { id: string; archived: boolean }[];
    photos?: string[];
    storageFails?: boolean;
    onReviewEdited?: (id: string) => void | Promise<void>;
  } = {},
) {
  const review = options.review === null ? undefined : (options.review ?? baseReview());
  const items = options.items ?? [item(itemA, 5), item(itemB, 3), item(null, 2)];
  const tx = {
    hasActiveVerifiedCustomer: vi.fn().mockResolvedValue(true),
    lockAuthorReview: vi.fn().mockResolvedValue(review),
    isMerchantMember: vi.fn().mockResolvedValue(options.isMember ?? false),
    lockMerchant: vi
      .fn()
      .mockResolvedValue({ id: merchantId, active: options.merchantActive ?? true }),
    listReviewMenuItems: vi.fn().mockResolvedValue(items),
    lockMenuItems: vi
      .fn()
      .mockImplementation((_merchantId: string, ids: string[]) =>
        Promise.resolve(
          (
            options.menuItems ?? [itemA, itemB, itemC].map((id) => ({ id, archived: false }))
          ).filter((row) => ids.includes(row.id)),
        ),
      ),
    replaceReviewMenuItems: vi
      .fn()
      .mockImplementation(
        (
          _reviewId: string,
          _merchantId: string,
          next: { menuItemId: string | null; score: number }[],
        ) => Promise.resolve(next.map(({ menuItemId, score }) => item(menuItemId, score))),
      ),
    updateReviewContent: vi
      .fn()
      .mockImplementation((_id: string, content: Partial<LockedReview>, editedAt: Date) =>
        Promise.resolve({ ...baseReview(), ...content, editedAt }),
      ),
    applyMerchantScoreDelta: vi.fn().mockResolvedValue(undefined),
    applyMenuItemScoreDeltas: vi.fn().mockResolvedValue(undefined),
    markReviewDeleted: vi.fn().mockResolvedValue(undefined),
    deleteReviewPhotos: vi.fn().mockResolvedValue(options.photos ?? []),
  };
  const storage = {
    publicUrl: vi.fn((path: string) => `https://storage.example/${path}`),
    remove: vi
      .fn()
      .mockImplementation(() =>
        options.storageFails ? Promise.reject(new Error('storage caído')) : Promise.resolve(),
      ),
  };
  const logger = { warn: vi.fn(), info: vi.fn() };
  let committed = false;
  const service = createReviewsService({
    repository: {
      transaction: async <T>(operation: (transaction: ReviewsTransaction) => Promise<T>) => {
        const result = await operation(tx as unknown as ReviewsTransaction);
        committed = true;
        return result;
      },
    },
    now: () => now,
    storage,
    logger,
    ...(options.onReviewEdited && { onReviewEdited: options.onReviewEdited }),
  });
  return { service, tx, storage, logger, isCommitted: () => committed };
}

const expectCode = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ constructor: ReviewError, code });

describe('edición de reseñas (RN-13, RN-14)', () => {
  it('rn13 edita los campos, guarda edited_at y ajusta solo la diferencia del overall', async () => {
    const { service, tx } = setup();
    const updated = await service.updateReview(customerId, reviewId, {
      overall: 2,
      food: null,
      title: 'Mejor de lo que pensaba',
    });
    expect(updated).toMatchObject({ overall: 2, food: null, title: 'Mejor de lo que pensaba' });
    expect(updated.editedAt).toBe(now.toISOString());
    expect(tx.updateReviewContent).toHaveBeenCalledWith(
      reviewId,
      { overall: 2, food: null, title: 'Mejor de lo que pensaba' },
      now,
      true,
    );
    expect(tx.applyMerchantScoreDelta).toHaveBeenCalledWith(merchantId, -2, 0, now);
    expect(tx.applyMenuItemScoreDeltas).toHaveBeenCalledWith(merchantId, [], now);
    expect(tx.replaceReviewMenuItems).not.toHaveBeenCalled();
  });

  it('rn14 al reemplazar productos aplica lo que entra, sale y cambia', async () => {
    const { service, tx } = setup();
    await service.updateReview(customerId, reviewId, {
      items: [
        { menuItemId: itemA, score: 2, recommends: true, tags: [] },
        { menuItemId: itemC, score: 5, recommends: true, tags: [] },
      ],
    });
    expect(tx.lockMenuItems).toHaveBeenCalledWith(merchantId, [itemA, itemB, itemC]);
    expect(tx.applyMenuItemScoreDeltas).toHaveBeenCalledWith(
      merchantId,
      [
        { menuItemId: itemA, scoreDelta: -3, countDelta: 0 },
        { menuItemId: itemB, scoreDelta: -3, countDelta: -1 },
        { menuItemId: itemC, scoreDelta: 5, countDelta: 1 },
      ],
      now,
    );
    expect(tx.applyMerchantScoreDelta).toHaveBeenCalledWith(merchantId, 0, 0, now);
  });

  it('rn10 rechaza un producto nuevo archivado pero conserva uno que ya estaba aunque se archivó', async () => {
    const menuItems = [
      { id: itemA, archived: true },
      { id: itemB, archived: false },
      { id: itemC, archived: true },
    ];
    const kept = setup({ menuItems });
    await expect(
      kept.service.updateReview(customerId, reviewId, {
        items: [{ menuItemId: itemA, score: 4, recommends: true, tags: [] }],
      }),
    ).resolves.toBeDefined();

    const added = setup({ menuItems });
    await expectCode(
      added.service.updateReview(customerId, reviewId, {
        items: [{ menuItemId: itemC, score: 4, recommends: true, tags: [] }],
      }),
      'invalid_menu_item',
    );
    expect(added.tx.updateReviewContent).not.toHaveBeenCalled();
  });

  it('rn13 rechaza editar una reseña ajena, oculta, borrada o fuera de las 48 h', async () => {
    await expectCode(
      setup({ review: null }).service.updateReview(customerId, reviewId, { overall: 3 }),
      'review_not_found',
    );
    for (const review of [
      baseReview({ status: 'hidden' }),
      baseReview({ deletedAt: publishedAt }),
      baseReview({ createdAt: new Date(now.getTime() - 48 * 60 * 60 * 1000 - 1) }),
    ]) {
      const { service, tx } = setup({ review });
      await expectCode(
        service.updateReview(customerId, reviewId, { overall: 3 }),
        'review_not_editable',
      );
      expect(tx.applyMerchantScoreDelta).not.toHaveBeenCalled();
    }
  });

  it('rn08 y rn24 rechazan editar si el autor pasó a ser miembro o el comercio está desactivado', async () => {
    await expectCode(
      setup({ isMember: true }).service.updateReview(customerId, reviewId, { overall: 3 }),
      'forbidden_own_merchant',
    );
    await expectCode(
      setup({ merchantActive: false }).service.updateReview(customerId, reviewId, { overall: 3 }),
      'merchant_inactive',
    );
  });

  it('el hook de edición corre después del commit y un fallo solo se registra', async () => {
    let sawCommit = false;
    const context = setup({
      onReviewEdited: () => {
        sawCommit = context.isCommitted();
        throw new Error('embeddings caídos');
      },
    });
    await expect(
      context.service.updateReview(customerId, reviewId, {
        overall: 5,
        title: 'Un cambio de texto',
      }),
    ).resolves.toBeDefined();
    expect(sawCommit).toBe(true);
    expect(context.logger.warn).toHaveBeenCalledWith(
      { event: 'review.post_edit_hook_failed', reviewId, errorName: 'Error' },
      expect.any(String),
    );
  });

  it('recalcula el embedding solo cuando cambian el título o el cuerpo', async () => {
    const onReviewEdited = vi.fn();
    const { service, tx } = setup({ onReviewEdited });

    await service.updateReview(customerId, reviewId, { overall: 3 });
    expect(onReviewEdited).not.toHaveBeenCalled();
    expect(tx.updateReviewContent).toHaveBeenLastCalledWith(reviewId, { overall: 3 }, now, false);

    await service.updateReview(customerId, reviewId, { title: 'Un título nuevo' });
    expect(onReviewEdited).toHaveBeenCalledExactlyOnceWith(reviewId);
    expect(tx.updateReviewContent).toHaveBeenLastCalledWith(
      reviewId,
      { title: 'Un título nuevo' },
      now,
      true,
    );
  });
});

describe('borrado de reseñas (RN-13, RN-14, RN-17)', () => {
  it('rn13 borra la publicada, resta la Puntuación y borra las fotos después del commit', async () => {
    const photos = [`reviews/${reviewId}/a.jpg`, `reviews/${reviewId}/b.jpg`];
    const { service, tx, storage, logger } = setup({ photos });
    await service.deleteReview(customerId, reviewId);
    expect(tx.applyMerchantScoreDelta).toHaveBeenCalledWith(merchantId, -4, -1, now);
    expect(tx.applyMenuItemScoreDeltas).toHaveBeenCalledWith(
      merchantId,
      [
        { menuItemId: itemA, scoreDelta: -5, countDelta: -1 },
        { menuItemId: itemB, scoreDelta: -3, countDelta: -1 },
      ],
      now,
    );
    expect(tx.markReviewDeleted).toHaveBeenCalledWith(reviewId, now);
    expect(storage.remove).toHaveBeenCalledWith(photos);
    expect(logger.info).toHaveBeenCalledWith(
      { event: 'review.deleted', reviewId, merchantId, photoCount: 2 },
      expect.any(String),
    );
  });

  it('rn14 borrar una oculta no resta porque ya no contaba, y se puede fuera de las 48 h', async () => {
    const { service, tx } = setup({
      review: baseReview({ status: 'hidden', createdAt: new Date('2026-01-01T00:00:00Z') }),
    });
    await service.deleteReview(customerId, reviewId);
    expect(tx.applyMerchantScoreDelta).not.toHaveBeenCalled();
    expect(tx.applyMenuItemScoreDeltas).not.toHaveBeenCalled();
    expect(tx.markReviewDeleted).toHaveBeenCalled();
  });

  it('rn13 una reseña ajena o ya borrada no se encuentra', async () => {
    await expectCode(
      setup({ review: null }).service.deleteReview(customerId, reviewId),
      'review_not_found',
    );
    await expectCode(
      setup({ review: baseReview({ deletedAt: publishedAt }) }).service.deleteReview(
        customerId,
        reviewId,
      ),
      'review_not_found',
    );
  });

  it('rn17 si Storage falla el borrado queda hecho y se registra la limpieza pendiente', async () => {
    const { service, logger } = setup({
      photos: [`reviews/${reviewId}/a.jpg`],
      storageFails: true,
    });
    await expect(service.deleteReview(customerId, reviewId)).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      { event: 'review.photo_cleanup_failed', reviewId, errorName: 'Error' },
      expect.any(String),
    );
  });
});
