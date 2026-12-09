import { describe, expect, it, vi } from 'vitest';
import {
  DuplicateReviewFlagError,
  type ReviewFlagsTransaction,
} from './reviews-flags.repository.ts';
import {
  ReviewFlagError,
  REVIEW_FLAG_DAILY_LIMIT,
  createReviewFlagsService,
} from './reviews-flags.service.ts';

const userId = '8b8a59a9-3bee-4aed-9dab-de409c83d2ab';
const reviewId = '33333333-3333-4333-8333-333333333333';
const now = new Date('2026-12-07T15:00:00.000Z');

function setup(
  options: {
    customer?: boolean;
    review?: { id: string; merchantId: string } | undefined;
    recentCount?: number;
    insertError?: Error;
  } = {},
) {
  const inserted: unknown[] = [];
  const tx = {
    hasActiveVerifiedCustomer: vi.fn().mockResolvedValue(options.customer ?? true),
    lockPublishedReview: vi
      .fn()
      .mockResolvedValue(
        'review' in options ? options.review : { id: reviewId, merchantId: 'm-1' },
      ),
    countRecentFlagsByUser: vi.fn().mockResolvedValue(options.recentCount ?? 0),
    insertFlag: vi.fn().mockImplementation((input: unknown) => {
      if (options.insertError) return Promise.reject(options.insertError);
      inserted.push(input);
      return Promise.resolve({
        id: 'f-1',
        reviewId,
        reason: 'Contenido ofensivo',
        status: 'open',
        createdAt: now,
      });
    }),
  };
  const service = createReviewFlagsService({
    repository: {
      transaction: <T>(operation: (transaction: ReviewFlagsTransaction) => Promise<T>) =>
        operation(tx),
    },
    now: () => now,
  });
  return { service, tx, inserted };
}

const expectCode = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ constructor: ReviewFlagError, code });

describe('denunciar una reseña (RN-16)', () => {
  it('rn16 crea la denuncia abierta con el motivo recortado', async () => {
    const { service, inserted } = setup();
    const flag = await service.flagReview(userId, reviewId, { reason: 'Contenido ofensivo' });
    expect(flag).toMatchObject({ reviewId, status: 'open' });
    expect(flag.createdAt).toBe(now.toISOString());
    expect(inserted[0]).toMatchObject({
      reviewId,
      userId,
      reason: 'Contenido ofensivo',
      createdAt: now,
    });
  });

  it('rn16 la ventana del cupo son las últimas 24 h desde el reloj del servicio', async () => {
    const { service, tx } = setup();
    await service.flagReview(userId, reviewId, { reason: 'Contenido ofensivo' });
    expect(tx.countRecentFlagsByUser).toHaveBeenCalledWith(
      userId,
      new Date(now.getTime() - 24 * 60 * 60 * 1000),
    );
  });

  it('rn16 rechaza la denuncia número 11 del día con rate_limited', async () => {
    const { service, tx } = setup({ recentCount: REVIEW_FLAG_DAILY_LIMIT });
    await expectCode(
      service.flagReview(userId, reviewId, { reason: 'Contenido ofensivo' }),
      'rate_limited',
    );
    expect(tx.insertFlag).not.toHaveBeenCalled();
  });

  it('rn16 con 9 en el día todavía deja denunciar', async () => {
    const { service } = setup({ recentCount: REVIEW_FLAG_DAILY_LIMIT - 1 });
    await expect(
      service.flagReview(userId, reviewId, { reason: 'Contenido ofensivo' }),
    ).resolves.toBeDefined();
  });

  it('rn16 una reseña oculta, borrada o inexistente no se encuentra', async () => {
    const { service, tx } = setup({ review: undefined });
    await expectCode(
      service.flagReview(userId, reviewId, { reason: 'Contenido ofensivo' }),
      'review_not_found',
    );
    expect(tx.insertFlag).not.toHaveBeenCalled();
  });

  it('rn16 la segunda denuncia de la misma persona se traduce de la UNIQUE a flag_already_exists', async () => {
    const { service } = setup({ insertError: new DuplicateReviewFlagError() });
    await expectCode(
      service.flagReview(userId, reviewId, { reason: 'Contenido ofensivo' }),
      'flag_already_exists',
    );
  });

  it('rn22 y rn27 exigen un cliente activo y verificado', async () => {
    const { service, tx } = setup({ customer: false });
    await expectCode(
      service.flagReview(userId, reviewId, { reason: 'Contenido ofensivo' }),
      'unauthenticated',
    );
    expect(tx.lockPublishedReview).not.toHaveBeenCalled();
  });
});
