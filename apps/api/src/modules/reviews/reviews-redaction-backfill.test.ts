import { describe, expect, it, vi } from 'vitest';
import { backfillReviewRedaction } from './reviews-redaction-backfill.ts';
import type { ReviewsRedactionRepository } from './reviews-redaction.repository.ts';

type Repository = Parameters<typeof backfillReviewRedaction>[0]['repository'];

function setup(options: { pendingReviews?: number; applied?: boolean } = {}) {
  const total = options.pendingReviews ?? 3;
  const reviews = Array.from({ length: total }, (_, index) => ({
    id: `review-${String(index).padStart(3, '0')}`,
    merchantId: 'merchant-1',
    title: null,
    body: `Escribime a juan${index}@gmail.com para reservar una mesa grande el sábado.`,
  }));
  const applyReview = vi.fn<Repository['applyReview']>(() =>
    Promise.resolve(options.applied ?? true),
  );
  const applyReply = vi.fn<Repository['applyReply']>(() => Promise.resolve(true));
  const repository: Repository = {
    listPendingReviews: vi.fn<Repository['listPendingReviews']>((limit, afterId) =>
      Promise.resolve(
        reviews.filter((review) => afterId === undefined || review.id > afterId).slice(0, limit),
      ),
    ),
    listItems: vi.fn<Repository['listItems']>((ids) =>
      Promise.resolve(
        ids.map((reviewId) => ({
          id: `item-${reviewId}`,
          reviewId,
          customName: null,
          comment: 'Mi cel: 11-5555-1234',
        })),
      ),
    ),
    applyReview,
    listPendingReplies: vi.fn<Repository['listPendingReplies']>((_limit, afterId) =>
      Promise.resolve(
        afterId === undefined
          ? [{ reviewId: 'review-000', merchantId: 'merchant-1', body: 'Llamanos al 11-4444-9999' }]
          : [],
      ),
    ),
    applyReply,
  } satisfies Pick<ReviewsRedactionRepository, keyof Repository>;
  const logger = { info: vi.fn(), warn: vi.fn() };
  const loadExceptions = vi.fn(() => Promise.resolve([] as string[]));
  return { repository, applyReview, applyReply, logger, loadExceptions };
}

describe('backfillReviewRedaction', () => {
  it('rn42 anonimiza reseñas, platos reseñados y respuestas con la versión vigente', async () => {
    const { repository, applyReview, applyReply, logger, loadExceptions } = setup();

    const result = await backfillReviewRedaction({ repository, loadExceptions, logger });

    expect(result).toMatchObject({ reviews: 3, replies: 1, skipped: 0 });
    expect(applyReview).toHaveBeenCalledTimes(3);
    const first = applyReview.mock.calls[0]?.[0];
    expect(first?.bodyRedacted).toContain('[email]');
    expect(first?.bodyRedacted).not.toContain('gmail');
    expect(first?.items[0]?.commentRedacted).toBe('Mi cel: [teléfono]');
    expect(applyReply).toHaveBeenCalledWith(
      'review-000',
      'Llamanos al 11-4444-9999',
      'Llamanos al [teléfono]',
    );
  });

  it('rn42 recorre por tandas hasta terminar y carga las excepciones una vez por comercio', async () => {
    const { repository, applyReview, logger, loadExceptions } = setup({ pendingReviews: 7 });

    const result = await backfillReviewRedaction({
      repository,
      loadExceptions,
      logger,
      batchSize: 3,
    });

    expect(result.reviews).toBe(7);
    expect(applyReview).toHaveBeenCalledTimes(7);
    expect(loadExceptions).toHaveBeenCalledTimes(1);
  });

  it('rn42 cuenta como salteada la reseña que ya no estaba pendiente', async () => {
    const { repository, logger, loadExceptions } = setup({ applied: false });

    const result = await backfillReviewRedaction({ repository, loadExceptions, logger });

    expect(result).toMatchObject({ reviews: 0, skipped: 3 });
  });

  it('rn42 el resumen y los logs cuentan tipos y cantidades, nunca valores', async () => {
    const { repository, logger, loadExceptions } = setup();

    const result = await backfillReviewRedaction({ repository, loadExceptions, logger });

    expect(result.findings).toEqual({ email: 3, phone: 4 });
    expect(JSON.stringify(logger.info.mock.calls)).not.toMatch(/gmail|5555|4444/u);
  });

  it('rn42 una fila que falla no corta el reprocesamiento: se cuenta, se registra el id y sigue', async () => {
    const { repository, applyReview, applyReply, logger, loadExceptions } = setup();
    applyReview.mockRejectedValueOnce(new Error('caída de la base'));

    const result = await backfillReviewRedaction({ repository, loadExceptions, logger });

    expect(result).toMatchObject({ reviews: 2, replies: 1, failed: 1 });
    expect(applyReply).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'reviews.redaction_backfill_item_failed',
        id: 'review-000',
      }),
      expect.any(String),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toMatch(/gmail|caída/u);
  });

  it('corta entre tandas cuando se apaga el servidor', async () => {
    const { repository, applyReview, logger, loadExceptions } = setup({ pendingReviews: 10 });
    const controller = new AbortController();
    applyReview.mockImplementation(() => {
      controller.abort();
      return Promise.resolve(true);
    });

    await backfillReviewRedaction({
      repository,
      loadExceptions,
      logger,
      signal: controller.signal,
      batchSize: 3,
    });

    // Procesó la fila en curso y no pidió ninguna tanda más.
    expect(applyReview).toHaveBeenCalledTimes(1);
    expect(repository.listPendingReviews).toHaveBeenCalledTimes(1);
  });
});
