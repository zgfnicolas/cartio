import type { CreateReviewRequest } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import { DuplicateVisitReviewError, type ReviewsTransaction } from './reviews.repository.ts';
import { createReviewsService, ReviewError } from './reviews.service.ts';

const customerId = '8b8a59a9-3bee-4aed-9dab-de409c83d2ab';
const merchantId = '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0';
const visitId = '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f';
const itemA = '11111111-1111-4111-8111-111111111111';
const itemB = '22222222-2222-4222-8222-222222222222';
const reviewId = '33333333-3333-4333-8333-333333333333';
const visitCreatedAt = new Date('2026-12-01T15:00:00.000Z');
const now = new Date('2026-12-03T15:00:00.000Z');

const baseInput: CreateReviewRequest = {
  visitId,
  overall: 5,
  body: 'a'.repeat(80),
  items: [
    { menuItemId: itemB, score: 4, recommends: true, tags: [] },
    { menuItemId: itemA, score: 5, recommends: true, tags: ['abundante'] },
    { customName: 'Postre del día', score: 3, recommends: false, tags: [] },
  ],
  tags: ['friendly_staff'],
};

function setup(
  options: {
    hasActiveVerifiedCustomer?: boolean;
    visit?: Awaited<ReturnType<ReviewsTransaction['lockCustomerVisit']>> | undefined;
    isMerchantMember?: boolean;
    merchant?: Awaited<ReturnType<ReviewsTransaction['lockMerchant']>> | undefined;
    hasReviewForVisit?: boolean;
    activeMenuItemIds?: string[];
    insertError?: Error;
    clock?: Date;
    onReviewPublished?: (id: string) => void | Promise<void>;
  } = {},
) {
  const defaultVisit = { id: visitId, merchantId, createdAt: visitCreatedAt, voided: false };
  const defaultMerchant = { id: merchantId, active: true };
  const tx = {
    hasActiveVerifiedCustomer: vi
      .fn<ReviewsTransaction['hasActiveVerifiedCustomer']>()
      .mockResolvedValue(options.hasActiveVerifiedCustomer ?? true),
    lockCustomerVisit: vi
      .fn<ReviewsTransaction['lockCustomerVisit']>()
      .mockResolvedValue('visit' in options ? options.visit : defaultVisit),
    isMerchantMember: vi
      .fn<ReviewsTransaction['isMerchantMember']>()
      .mockResolvedValue(options.isMerchantMember ?? false),
    lockMerchant: vi
      .fn<ReviewsTransaction['lockMerchant']>()
      .mockResolvedValue('merchant' in options ? options.merchant : defaultMerchant),
    hasReviewForVisit: vi
      .fn<ReviewsTransaction['hasReviewForVisit']>()
      .mockResolvedValue(options.hasReviewForVisit ?? false),
    lockActiveMenuItems: vi
      .fn<ReviewsTransaction['lockActiveMenuItems']>()
      .mockResolvedValue(options.activeMenuItemIds ?? [itemA, itemB]),
    insertReview: vi.fn<ReviewsTransaction['insertReview']>().mockImplementation((input) => {
      if (options.insertError) return Promise.reject(options.insertError);
      return Promise.resolve({
        id: reviewId,
        visitId: input.visitId,
        merchantId: input.merchantId,
        overall: input.overall,
        food: input.food,
        service: input.service,
        ambience: input.ambience,
        cleanliness: input.cleanliness,
        valueForMoney: input.valueForMoney,
        mealTime: input.mealTime,
        serviceMode: input.serviceMode,
        occasion: input.occasion,
        spendPerPersonCents: input.spendPerPersonCents,
        waitTime: input.waitTime,
        tags: [...input.tags],
        title: input.title,
        body: input.body,
        wouldReturn: input.wouldReturn,
        status: 'published',
        createdAt: input.createdAt,
        editedAt: null,
      });
    }),
    insertReviewMenuItems: vi
      .fn<ReviewsTransaction['insertReviewMenuItems']>()
      .mockImplementation((_id, _merchant, items) =>
        Promise.resolve(
          items.map((item, index) => ({
            id: `44444444-4444-4444-8444-44444444444${index}`,
            menuItemId: item.menuItemId,
            customName: item.customName,
            score: item.score,
            tags: [...item.tags],
            comment: item.comment,
            recommends: item.recommends,
          })),
        ),
      ),
    incrementMerchantScore: vi
      .fn<ReviewsTransaction['incrementMerchantScore']>()
      .mockResolvedValue(undefined),
    incrementMenuItemScores: vi
      .fn<ReviewsTransaction['incrementMenuItemScores']>()
      .mockResolvedValue(undefined),
  };
  const logger = { warn: vi.fn() };
  let committed = false;
  const service = createReviewsService({
    repository: {
      transaction: async <T>(operation: (transaction: ReviewsTransaction) => Promise<T>) => {
        // El alta solo usa una parte de la transacción; el resto no se ejercita acá.
        const result = await operation(tx as unknown as ReviewsTransaction);
        committed = true;
        return result;
      },
    },
    now: () => options.clock ?? now,
    ...(options.onReviewPublished && { onReviewPublished: options.onReviewPublished }),
    logger,
  });
  return { service, tx, logger, isCommitted: () => committed };
}

describe('creación de reseñas', () => {
  it('hu10 y rn14 crean la reseña, normalizan UUIDs, actualizan el comercio y los productos del catálogo en lote y orden determinístico y disparan el hook después del commit', async () => {
    let hookSawCommittedTransaction = false;
    const onReviewPublished = vi.fn(() => {
      hookSawCommittedTransaction = isCommitted();
    });
    const { service, tx, isCommitted } = setup({ onReviewPublished });

    const created = await service.createReview(customerId, {
      ...baseInput,
      items: [
        { menuItemId: itemB.toUpperCase(), score: 4, recommends: true, tags: [] },
        { menuItemId: itemA.toUpperCase(), score: 5, recommends: true, tags: ['abundante'] },
        { customName: 'Postre del día', score: 3, recommends: false, tags: [] },
      ],
    });

    expect(created.id).toBe(reviewId);
    expect(created.createdAt).toBe(now.toISOString());
    expect(created.items).toHaveLength(3);
    // Los productos del catálogo se normalizan, bloquean en orden ascendente y actualizan en un solo lote (sin customName).
    expect(tx.lockActiveMenuItems).toHaveBeenCalledExactlyOnceWith(merchantId, [itemA, itemB]);
    expect(tx.insertReviewMenuItems).toHaveBeenCalledExactlyOnceWith(reviewId, merchantId, [
      {
        menuItemId: itemB,
        customName: null,
        score: 4,
        tags: [],
        comment: null,
        recommends: true,
      },
      {
        menuItemId: itemA,
        customName: null,
        score: 5,
        tags: ['abundante'],
        comment: null,
        recommends: true,
      },
      {
        menuItemId: null,
        customName: 'Postre del día',
        score: 3,
        tags: [],
        comment: null,
        recommends: false,
      },
    ]);
    expect(tx.incrementMerchantScore).toHaveBeenCalledExactlyOnceWith(merchantId, 5, now);
    expect(tx.incrementMenuItemScores).toHaveBeenCalledExactlyOnceWith(
      merchantId,
      [
        { menuItemId: itemA, score: 5 },
        { menuItemId: itemB, score: 4 },
      ],
      now,
    );
    expect(onReviewPublished).toHaveBeenCalledExactlyOnceWith(reviewId);
    expect(hookSawCommittedTransaction).toBe(true);
  });

  it('hu10 y rn14 permiten reseñar solo con productos personalizados (customName) sin consultar ni actualizar menu_items', async () => {
    const { service, tx } = setup();

    const created = await service.createReview(customerId, {
      ...baseInput,
      items: [{ customName: 'Tarta de frutilla', score: 4, recommends: true, tags: [] }],
    });

    expect(created.items).toHaveLength(1);
    expect(tx.lockActiveMenuItems).not.toHaveBeenCalled();
    expect(tx.incrementMenuItemScores).not.toHaveBeenCalled();
    expect(tx.incrementMerchantScore).toHaveBeenCalledExactlyOnceWith(merchantId, 5, now);
  });

  it('un fallo del hook posterior al commit se registra pero no revierte la reseña creada', async () => {
    let hookSawCommittedTransaction = false;
    const { service, logger, isCommitted } = setup({
      onReviewPublished: () => {
        hookSawCommittedTransaction = isCommitted();
        return Promise.reject(new Error('embedding_error'));
      },
    });

    const created = await service.createReview(customerId, baseInput);
    expect(created.id).toBe(reviewId);
    expect(hookSawCommittedTransaction).toBe(true);
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      {
        event: 'review.post_publish_hook_failed',
        reviewId,
        errorName: 'Error',
      },
      'Falló el hook posterior a publicar la reseña',
    );
  });

  it('rn22, rn23 y rn27 rechazan si el cliente dejó de estar activo, verificado o no tiene rol customer', async () => {
    const { service, tx } = setup({ hasActiveVerifiedCustomer: false });
    await expect(service.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'unauthenticated',
    });
    expect(tx.lockCustomerVisit).not.toHaveBeenCalled();
  });

  it('rn10 rechaza si la visita no existe o es de otro cliente', async () => {
    const { service } = setup({ visit: undefined });
    await expect(service.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'visit_not_found',
    });
  });

  it('rn08 impide que un miembro del comercio reseñe su propio comercio', async () => {
    const { service, tx } = setup({ isMerchantMember: true });
    await expect(service.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'forbidden_own_merchant',
    });
    expect(tx.insertReview).not.toHaveBeenCalled();
  });

  it('rn24 rechaza reseñar mientras el comercio está desactivado', async () => {
    const { service } = setup({ merchant: { id: merchantId, active: false } });
    await expect(service.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'merchant_inactive',
    });
  });

  it('rn10 y rn25 rechazan reseñar una visita anulada', async () => {
    const { service } = setup({
      visit: { id: visitId, merchantId, createdAt: visitCreatedAt, voided: true },
    });
    await expect(service.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'visit_voided',
    });
  });

  it('rn12 rechaza si pasaron más de 7 días desde la visita', async () => {
    const expiredClock = new Date('2026-12-08T15:00:01.000Z');
    const { service } = setup({ clock: expiredClock });
    await expect(service.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'review_window_expired',
    });
  });

  it('rn11 rechaza una segunda reseña sobre la misma visita (chequeo previo y constraint único)', async () => {
    const { service: checked } = setup({ hasReviewForVisit: true });
    await expect(checked.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'review_already_exists',
    });

    const { service: raced } = setup({ insertError: new DuplicateVisitReviewError() });
    await expect(raced.createReview(customerId, baseInput)).rejects.toBeInstanceOf(ReviewError);
    await expect(raced.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'review_already_exists',
    });
  });

  it('rn10 rechaza productos del catálogo inexistentes, ajenos o archivados', async () => {
    const { service, tx } = setup({ activeMenuItemIds: [itemA] });
    await expect(service.createReview(customerId, baseInput)).rejects.toMatchObject({
      code: 'invalid_menu_item',
    });
    expect(tx.insertReview).not.toHaveBeenCalled();
  });
});
