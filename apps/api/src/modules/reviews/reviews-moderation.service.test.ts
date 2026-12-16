import { describe, expect, it, vi } from 'vitest';
import type { ReviewModerationTransaction } from './reviews-moderation.repository.ts';
import {
  ReviewModerationError,
  createReviewModerationService,
} from './reviews-moderation.service.ts';
import { encodeReviewFlagCursor } from './reviews-moderation.rules.ts';

const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const reviewId = '33333333-3333-4333-8333-333333333333';
const merchantId = '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0';
const flagId = '55555555-5555-4555-8555-555555555555';
const itemA = '11111111-1111-4111-8111-111111111111';
const now = new Date('2026-12-07T15:00:00.000Z');

type LockedReview = NonNullable<Awaited<ReturnType<ReviewModerationTransaction['lockReview']>>>;

function baseReview(overrides: Partial<LockedReview> = {}): LockedReview {
  return {
    id: reviewId,
    visitId: '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
    merchantId,
    overall: 4,
    status: 'published',
    deletedAt: null,
    ...overrides,
  };
}

function setup(
  options: {
    flag?: { id: string; reviewId: string; reason: string; status: string } | undefined;
    review?: LockedReview | undefined;
    voided?: boolean;
    rows?: { id: string; reason: string; createdAt: Date }[];
  } = {},
) {
  const tx = {
    findFlag: vi
      .fn()
      .mockResolvedValue(
        'flag' in options
          ? options.flag
          : { id: flagId, reviewId, reason: 'Contenido ofensivo', status: 'open' },
      ),
    lockFlag: vi
      .fn()
      .mockResolvedValue(
        'flag' in options
          ? options.flag
          : { id: flagId, reviewId, reason: 'Contenido ofensivo', status: 'open' },
      ),
    lockReview: vi.fn().mockResolvedValue('review' in options ? options.review : baseReview()),
    lockReviewVisit: vi.fn().mockResolvedValue({ voided: options.voided ?? false }),
    resolveOpenFlags: vi.fn().mockResolvedValue(3),
    hideReview: vi.fn().mockResolvedValue(undefined),
    restoreReview: vi.fn().mockResolvedValue(undefined),
    listReviewMenuItems: vi
      .fn()
      .mockResolvedValue([{ menuItemId: itemA, score: 5, customName: null }]),
    lockMenuItems: vi.fn().mockResolvedValue([{ id: itemA, archived: false }]),
    lockMerchant: vi.fn().mockResolvedValue({ id: merchantId, active: true }),
    applyMerchantScoreDelta: vi.fn().mockResolvedValue(undefined),
    applyMenuItemScoreDeltas: vi.fn().mockResolvedValue(undefined),
  };
  const logger = { info: vi.fn() };
  const repository = {
    listModerationReviews: vi.fn(),
    transaction: async <T>(operation: (transaction: ReviewModerationTransaction) => Promise<T>) =>
      operation(tx),
    listOpenFlags: vi.fn().mockResolvedValue(
      (options.rows ?? []).map((row) => ({
        ...row,
        review: {
          id: reviewId,
          merchantId,
          merchantName: 'Café',
          authorName: 'Ana',
          overall: 4,
          title: null,
          body: 'cuerpo',
          status: 'published' as const,
          createdAt: now,
        },
      })),
    ),
  };
  const service = createReviewModerationService({ repository, now: () => now, logger });
  return { service, tx, logger, repository };
}

const expectCode = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ constructor: ReviewModerationError, code });

describe('cola de moderación (RN-16)', () => {
  it('rn16 lista las denuncias abiertas con la reseña embebida y pagina con cursor', async () => {
    const rows = [
      {
        id: '66666666-6666-4666-8666-666666666666',
        reason: 'motivo uno',
        createdAt: new Date('2026-12-07T10:00:00Z'),
      },
      {
        id: '77777777-7777-4777-8777-777777777777',
        reason: 'motivo dos',
        createdAt: new Date('2026-12-07T11:00:00Z'),
      },
    ];
    const { service, repository } = setup({ rows });
    const page = await service.listOpenFlags({ limit: 1 });
    expect(repository.listOpenFlags).toHaveBeenCalledWith({ limit: 2 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: '66666666-6666-4666-8666-666666666666',
      review: { id: reviewId },
    });
    expect(page.nextCursor).toBe(
      encodeReviewFlagCursor({
        createdAt: rows[0]!.createdAt,
        id: '66666666-6666-4666-8666-666666666666',
      }),
    );

    const second = await service.listOpenFlags({ limit: 1, cursor: page.nextCursor! });
    expect(second.nextCursor).not.toBeNull();
    expect(page.items[0]!.createdAt).toBe(rows[0]!.createdAt.toISOString());
  });

  it('rechaza un cursor manipulado con invalid_cursor', async () => {
    const { service } = setup();
    await expectCode(service.listOpenFlags({ limit: 20, cursor: '!!!' }), 'invalid_cursor');
    await expectCode(
      service.listOpenFlags({ limit: 20, cursor: Buffer.from('{"x":1}').toString('base64url') }),
      'invalid_cursor',
    );
  });
});

describe('aceptar y rechazar denuncias (RN-16)', () => {
  it('rn16 aceptar oculta la reseña, descuenta la Puntuación y resuelve todas las abiertas', async () => {
    const { service, tx, logger } = setup();
    const result = await service.acceptFlag(adminId, flagId);
    expect(result).toEqual({ resolvedCount: 3, hidden: true });
    expect(tx.resolveOpenFlags).toHaveBeenCalledWith(reviewId, 'accepted', adminId, now);
    expect(tx.applyMerchantScoreDelta).toHaveBeenCalledWith(merchantId, -4, -1, now);
    expect(tx.applyMenuItemScoreDeltas).toHaveBeenCalledWith(
      merchantId,
      [{ menuItemId: itemA, scoreDelta: -5, countDelta: -1 }],
      now,
    );
    expect(tx.hideReview).toHaveBeenCalledWith(reviewId, adminId, 'Contenido ofensivo', now);
    expect(logger.info).toHaveBeenCalledWith(
      { event: 'review.hidden', reviewId, merchantId, flagId },
      expect.any(String),
    );
  });

  it('rn16 aceptar sobre una reseña ya oculta o borrada resuelve las denuncias sin tocar la reseña', async () => {
    for (const review of [baseReview({ status: 'hidden' }), baseReview({ deletedAt: now })]) {
      const { service, tx, logger } = setup({ review });
      const result = await service.acceptFlag(adminId, flagId);
      expect(result).toEqual({ resolvedCount: 3, hidden: false });
      expect(tx.resolveOpenFlags).toHaveBeenCalled();
      expect(tx.hideReview).not.toHaveBeenCalled();
      expect(tx.applyMerchantScoreDelta).not.toHaveBeenCalled();
      expect(logger.info).not.toHaveBeenCalled();
    }
  });

  it('rn16 rechazar resuelve todas las abiertas sin tocar la reseña ni la Puntuación', async () => {
    const { service, tx } = setup();
    const result = await service.rejectFlag(adminId, flagId);
    expect(result).toEqual({ resolvedCount: 3 });
    expect(tx.resolveOpenFlags).toHaveBeenCalledWith(reviewId, 'rejected', adminId, now);
    expect(tx.hideReview).not.toHaveBeenCalled();
    expect(tx.applyMerchantScoreDelta).not.toHaveBeenCalled();
  });

  it('rn16 una denuncia inexistente o ya resuelta no se puede resolver', async () => {
    await expectCode(
      setup({ flag: undefined }).service.acceptFlag(adminId, flagId),
      'flag_not_found',
    );
    await expectCode(
      setup({ flag: { id: flagId, reviewId, reason: 'x', status: 'accepted' } }).service.rejectFlag(
        adminId,
        flagId,
      ),
      'flag_already_resolved',
    );
  });
});

describe('ocultar y restaurar sin denuncia (RN-16)', () => {
  it('rn16 ocultar descuenta la Puntuación y registra review.hidden', async () => {
    const { service, tx, logger } = setup();
    await service.hideReview(adminId, reviewId, 'spam');
    expect(tx.applyMerchantScoreDelta).toHaveBeenCalledWith(merchantId, -4, -1, now);
    expect(tx.hideReview).toHaveBeenCalledWith(reviewId, adminId, 'spam', now);
    expect(logger.info).toHaveBeenCalledWith(
      { event: 'review.hidden', reviewId, merchantId },
      expect.any(String),
    );
  });

  it('rn16 no se oculta una reseña oculta, borrada o inexistente', async () => {
    await expectCode(
      setup({ review: baseReview({ status: 'hidden' }) }).service.hideReview(
        adminId,
        reviewId,
        undefined,
      ),
      'review_already_hidden',
    );
    await expectCode(
      setup({ review: baseReview({ deletedAt: now }) }).service.hideReview(
        adminId,
        reviewId,
        undefined,
      ),
      'review_not_found',
    );
    await expectCode(
      setup({ review: undefined }).service.hideReview(adminId, reviewId, undefined),
      'review_not_found',
    );
  });

  it('rn16 restaurar suma la Puntuación de vuelta y limpia la moderación', async () => {
    const { service, tx, logger } = setup({ review: baseReview({ status: 'hidden' }) });
    await service.restoreReview(adminId, reviewId);
    expect(tx.applyMerchantScoreDelta).toHaveBeenCalledWith(merchantId, 4, 1, now);
    expect(tx.applyMenuItemScoreDeltas).toHaveBeenCalledWith(
      merchantId,
      [{ menuItemId: itemA, scoreDelta: 5, countDelta: 1 }],
      now,
    );
    expect(tx.restoreReview).toHaveBeenCalledWith(reviewId);
    expect(logger.info).toHaveBeenCalledWith(
      { event: 'review.restored', reviewId, merchantId },
      expect.any(String),
    );
  });

  it('rn16 no se restaura una reseña publicada, borrada ni de visita anulada', async () => {
    await expectCode(setup().service.restoreReview(adminId, reviewId), 'review_not_hidden');
    await expectCode(
      setup({ review: baseReview({ status: 'hidden', deletedAt: now }) }).service.restoreReview(
        adminId,
        reviewId,
      ),
      'review_not_found',
    );
    const { service, tx } = setup({ review: baseReview({ status: 'hidden' }), voided: true });
    await expectCode(service.restoreReview(adminId, reviewId), 'review_not_restorable');
    expect(tx.restoreReview).not.toHaveBeenCalled();
    expect(tx.applyMerchantScoreDelta).not.toHaveBeenCalled();
  });
});
