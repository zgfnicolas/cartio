import { REDACTION_VERSION } from '@cartio/shared';
import { and, asc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { reviewMenuItems, reviewReplies, reviews } from '../../db/schema/index.ts';

export type PendingReview = {
  id: string;
  merchantId: string;
  title: string | null;
  body: string;
};
export type PendingReviewItem = {
  id: string;
  reviewId: string;
  customName: string | null;
  comment: string | null;
};
export type PendingReply = { reviewId: string; merchantId: string; body: string };

export type ReviewRedactionUpdate = {
  id: string;
  titleRedacted: string | null;
  bodyRedacted: string;
  items: { id: string; customNameRedacted: string | null; commentRedacted: string | null }[];
};

// Reprocesamiento de los textos libres con la versión vigente de las reglas (RN-42, #322): las
// reseñas y respuestas con `redaction_version` menor se vuelven a anonimizar. Es idempotente y
// no toca el original; las escrituras de la web (que ya guardan la versión vigente) no se pisan.
export function createReviewsRedactionRepository(db: Db) {
  return {
    async listPendingReviews(limit: number, afterId?: string): Promise<PendingReview[]> {
      return db
        .select({
          id: reviews.id,
          merchantId: reviews.merchantId,
          title: reviews.title,
          body: reviews.body,
        })
        .from(reviews)
        .where(
          and(
            lt(reviews.redactionVersion, REDACTION_VERSION),
            afterId === undefined ? undefined : gt(reviews.id, afterId),
          ),
        )
        .orderBy(asc(reviews.id))
        .limit(limit);
    },

    async listItems(reviewIds: readonly string[]): Promise<PendingReviewItem[]> {
      if (reviewIds.length === 0) return [];
      return db
        .select({
          id: reviewMenuItems.id,
          reviewId: reviewMenuItems.reviewId,
          customName: reviewMenuItems.customName,
          comment: reviewMenuItems.comment,
        })
        .from(reviewMenuItems)
        .where(inArray(reviewMenuItems.reviewId, [...reviewIds]));
    },

    /** Falso si la reseña ya no está pendiente (la editaron o la procesó otra instancia). */
    async applyReview(update: ReviewRedactionUpdate): Promise<boolean> {
      return db.transaction(async (tx) => {
        const [applied] = await tx
          .update(reviews)
          .set({
            titleRedacted: update.titleRedacted,
            bodyRedacted: update.bodyRedacted,
            redactionVersion: REDACTION_VERSION,
            // El embedding salió del texto anterior: el reconcile lo recalcula con el anonimizado.
            embedding: null,
          })
          .where(and(eq(reviews.id, update.id), lt(reviews.redactionVersion, REDACTION_VERSION)))
          .returning({ id: reviews.id });
        if (!applied) return false;
        for (const item of update.items) {
          await tx
            .update(reviewMenuItems)
            .set({
              customNameRedacted: item.customNameRedacted,
              commentRedacted: item.commentRedacted,
            })
            .where(eq(reviewMenuItems.id, item.id));
        }
        return true;
      });
    },

    async listPendingReplies(limit: number, afterReviewId?: string): Promise<PendingReply[]> {
      return db
        .select({
          reviewId: reviewReplies.reviewId,
          merchantId: reviews.merchantId,
          body: reviewReplies.body,
        })
        .from(reviewReplies)
        .innerJoin(reviews, eq(reviews.id, reviewReplies.reviewId))
        .where(
          and(
            lt(reviewReplies.redactionVersion, REDACTION_VERSION),
            afterReviewId === undefined ? undefined : gt(reviewReplies.reviewId, afterReviewId),
          ),
        )
        .orderBy(asc(reviewReplies.reviewId))
        .limit(limit);
    },

    async applyReply(reviewId: string, bodyRedacted: string): Promise<boolean> {
      const updated = await db
        .update(reviewReplies)
        .set({ bodyRedacted, redactionVersion: REDACTION_VERSION })
        .where(
          and(
            eq(reviewReplies.reviewId, reviewId),
            lt(reviewReplies.redactionVersion, REDACTION_VERSION),
          ),
        )
        .returning({ reviewId: reviewReplies.reviewId });
      return updated.length > 0;
    },

    async countPending(): Promise<{ reviews: number; replies: number }> {
      const [review] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(reviews)
        .where(lt(reviews.redactionVersion, REDACTION_VERSION));
      const [reply] = await db
        .select({ total: sql<number>`count(*)::int` })
        .from(reviewReplies)
        .where(lt(reviewReplies.redactionVersion, REDACTION_VERSION));
      return { reviews: review?.total ?? 0, replies: reply?.total ?? 0 };
    },
  };
}

export type ReviewsRedactionRepository = ReturnType<typeof createReviewsRedactionRepository>;
