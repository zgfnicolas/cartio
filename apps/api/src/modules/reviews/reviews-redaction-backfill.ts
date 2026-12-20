import { redact, type RedactionKind } from '@cartio/shared';
import type { ReviewsRedactionRepository } from './reviews-redaction.repository.ts';

type BackfillLogger = {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
};

export type RedactionBackfillResult = {
  reviews: number;
  replies: number;
  /** Ya no estaban pendientes cuando se fue a escribir (las editaron o las procesó otra instancia). */
  skipped: number;
  /** Filas que lanzaron un error: se registran por id y el reprocesamiento sigue con el resto. */
  failed: number;
  /** Cuántos datos de cada tipo se tacharon; nunca el valor (RN-42). */
  findings: Partial<Record<RedactionKind, number>>;
};

type BackfillOptions = {
  repository: Pick<
    ReviewsRedactionRepository,
    'listPendingReviews' | 'listItems' | 'applyReview' | 'listPendingReplies' | 'applyReply'
  >;
  /** Nombres del catálogo del comercio que no se tachan. */
  loadExceptions: (merchantId: string) => Promise<readonly string[]>;
  logger: BackfillLogger;
  signal?: AbortSignal;
  batchSize?: number;
};

/**
 * Anonimiza con la versión vigente todo lo que quedó con una versión menor: reseñas, platos
 * reseñados y respuestas (RN-42, #322). Corre al arrancar, antes del reconcile de embeddings, y
 * se puede repetir: lo ya procesado no vuelve a aparecer. Hasta que una reseña se procesa, la API
 * y el asistente no la muestran (falla cerrado), y una tanda dura segundos.
 */
export async function backfillReviewRedaction({
  repository,
  loadExceptions,
  logger,
  signal = new AbortController().signal,
  batchSize = 50,
}: BackfillOptions): Promise<RedactionBackfillResult> {
  const result: RedactionBackfillResult = {
    reviews: 0,
    replies: 0,
    skipped: 0,
    failed: 0,
    findings: {},
  };
  const exceptionsCache = new Map<string, Promise<readonly string[]>>();
  const exceptionsFor = (merchantId: string) => {
    let cached = exceptionsCache.get(merchantId);
    if (!cached) {
      cached = loadExceptions(merchantId);
      exceptionsCache.set(merchantId, cached);
    }
    return cached;
  };
  const clean = (text: string | null, exceptions: readonly string[]) => {
    if (text === null) return null;
    const redacted = redact(text, { exceptions });
    for (const [kind, count] of Object.entries(redacted.findings)) {
      const key = kind as RedactionKind;
      result.findings[key] = (result.findings[key] ?? 0) + count;
    }
    return redacted.text;
  };
  // Una fila que falla no corta el reprocesamiento: se registra el id (nunca el texto) y sigue.
  const fail = (entity: 'review' | 'reply', id: string, error: unknown) => {
    result.failed += 1;
    logger.warn(
      {
        event: 'reviews.redaction_backfill_item_failed',
        entity,
        id,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'Falló la anonimización de una fila',
    );
  };
  const breathe = () => new Promise<void>((resolve) => setImmediate(resolve));

  logger.info({ event: 'reviews.redaction_backfill_started', batchSize }, 'Anonimizando reseñas');

  let afterId: string | undefined;
  while (!signal.aborted) {
    const batch = await repository.listPendingReviews(batchSize, afterId);
    if (batch.length === 0) break;
    const items = await repository.listItems(batch.map((review) => review.id));
    for (const review of batch) {
      if (signal.aborted) break;
      try {
        const exceptions = await exceptionsFor(review.merchantId);
        const applied = await repository.applyReview({
          id: review.id,
          original: { title: review.title, body: review.body },
          titleRedacted: clean(review.title, exceptions),
          bodyRedacted: clean(review.body, exceptions) ?? '',
          items: items
            .filter((item) => item.reviewId === review.id)
            .map((item) => ({
              id: item.id,
              customNameRedacted: clean(item.customName, exceptions),
              commentRedacted: clean(item.comment, exceptions),
            })),
        });
        if (applied) result.reviews += 1;
        else result.skipped += 1;
      } catch (error) {
        fail('review', review.id, error);
      }
    }
    afterId = batch[batch.length - 1]?.id;
    if (batch.length < batchSize) break;
    await breathe();
  }

  let afterReviewId: string | undefined;
  while (!signal.aborted) {
    const batch = await repository.listPendingReplies(batchSize, afterReviewId);
    if (batch.length === 0) break;
    for (const reply of batch) {
      if (signal.aborted) break;
      try {
        const exceptions = await exceptionsFor(reply.merchantId);
        const applied = await repository.applyReply(
          reply.reviewId,
          reply.body,
          clean(reply.body, exceptions) ?? '',
        );
        if (applied) result.replies += 1;
        else result.skipped += 1;
      } catch (error) {
        fail('reply', reply.reviewId, error);
      }
    }
    afterReviewId = batch[batch.length - 1]?.reviewId;
    if (batch.length < batchSize) break;
    await breathe();
  }

  logger.info(
    { event: 'reviews.redaction_backfill_completed', aborted: signal.aborted, ...result },
    'Terminó la anonimización de reseñas',
  );
  return result;
}
