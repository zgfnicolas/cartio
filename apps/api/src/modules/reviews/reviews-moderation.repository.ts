import { and, asc, eq, gt, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants, reviewFlags, reviews, users, visits } from '../../db/schema/index.ts';
import type { ReviewFlagCursor } from './reviews-moderation.rules.ts';
import type { MenuItemScoreDelta } from './reviews.rules.ts';
import { createReviewsTransaction } from './reviews.repository.ts';

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];

export type AdminFlagRow = {
  id: string;
  reason: string;
  createdAt: Date;
  review: {
    id: string;
    merchantId: string;
    merchantName: string;
    authorName: string;
    overall: number;
    title: string | null;
    body: string;
    status: 'published' | 'hidden';
    createdAt: Date;
  };
};

function createReviewModerationTransaction(tx: TransactionDb) {
  // Reutiliza la maquinaria del alta/edición (RN-14): listar productos, bloquearlos y aplicar deltas.
  const reviewsTx = createReviewsTransaction(tx);
  return {
    listReviewMenuItems: (reviewId: string) => reviewsTx.listReviewMenuItems(reviewId),
    lockMenuItems: (merchantId: string, itemIds: readonly string[]) =>
      reviewsTx.lockMenuItems(merchantId, itemIds),
    lockMerchant: (merchantId: string) => reviewsTx.lockMerchant(merchantId),
    applyMerchantScoreDelta: (
      merchantId: string,
      scoreDelta: number,
      countDelta: number,
      updatedAt: Date,
    ) => reviewsTx.applyMerchantScoreDelta(merchantId, scoreDelta, countDelta, updatedAt),
    applyMenuItemScoreDeltas: (
      merchantId: string,
      deltas: readonly MenuItemScoreDelta[],
      updatedAt: Date,
    ) => reviewsTx.applyMenuItemScoreDeltas(merchantId, deltas, updatedAt),

    // Lectura sin bloqueo para ubicar la reseña: el orden de bloqueos es reseña → denuncia,
    // así resolver todas las denuncias de una reseña no se interbloquea con otra resolución.
    async findFlag(flagId: string) {
      const [flag] = await tx
        .select({
          id: reviewFlags.id,
          reviewId: reviewFlags.reviewId,
          reason: reviewFlags.reason,
          status: reviewFlags.status,
        })
        .from(reviewFlags)
        .where(eq(reviewFlags.id, flagId));
      return flag;
    },

    async lockFlag(flagId: string) {
      const [flag] = await tx
        .select({
          id: reviewFlags.id,
          reviewId: reviewFlags.reviewId,
          reason: reviewFlags.reason,
          status: reviewFlags.status,
        })
        .from(reviewFlags)
        .where(eq(reviewFlags.id, flagId))
        .for('update');
      return flag;
    },

    async lockReview(reviewId: string) {
      const [review] = await tx
        .select({
          id: reviews.id,
          visitId: reviews.visitId,
          merchantId: reviews.merchantId,
          overall: reviews.overall,
          status: reviews.status,
          deletedAt: reviews.deletedAt,
        })
        .from(reviews)
        .where(eq(reviews.id, reviewId))
        .for('update');
      return review;
    },

    async isVisitVoided(visitId: string): Promise<boolean> {
      const [visit] = await tx
        .select({ voided: visits.voided })
        .from(visits)
        .where(eq(visits.id, visitId));
      return visit?.voided ?? true;
    },

    // RN-16: aceptar o rechazar resuelve a la vez todas las denuncias abiertas de esa reseña.
    async resolveOpenFlags(
      reviewId: string,
      status: 'accepted' | 'rejected',
      adminId: string,
      at: Date,
    ): Promise<number> {
      const resolved = await tx
        .update(reviewFlags)
        .set({ status, resolvedBy: adminId, resolvedAt: at })
        .where(and(eq(reviewFlags.reviewId, reviewId), eq(reviewFlags.status, 'open')))
        .returning({ id: reviewFlags.id });
      return resolved.length;
    },

    async hideReview(reviewId: string, adminId: string, reason: string | null, at: Date) {
      await tx
        .update(reviews)
        .set({ status: 'hidden', hiddenAt: at, hiddenBy: adminId, hiddenReason: reason })
        .where(eq(reviews.id, reviewId));
    },

    async restoreReview(reviewId: string) {
      await tx
        .update(reviews)
        .set({ status: 'published', hiddenAt: null, hiddenBy: null, hiddenReason: null })
        .where(eq(reviews.id, reviewId));
    },
  };
}

export type ReviewModerationTransaction = ReturnType<typeof createReviewModerationTransaction>;

export function createReviewModerationRepository(db: Db) {
  return {
    transaction<T>(
      operation: (transaction: ReviewModerationTransaction) => Promise<T>,
    ): Promise<T> {
      return db.transaction((tx) => operation(createReviewModerationTransaction(tx)));
    },

    // Cola FIFO de denuncias abiertas con la reseña embebida (RN-16).
    async listOpenFlags(options: {
      cursor?: ReviewFlagCursor | undefined;
      limit: number;
    }): Promise<AdminFlagRow[]> {
      const keyset = options.cursor
        ? or(
            gt(reviewFlags.createdAt, options.cursor.createdAt),
            and(
              sql`${reviewFlags.createdAt} = ${options.cursor.createdAt}`,
              gt(reviewFlags.id, options.cursor.id),
            ),
          )
        : undefined;
      const rows = await db
        .select({
          id: reviewFlags.id,
          reason: reviewFlags.reason,
          createdAt: reviewFlags.createdAt,
          reviewId: reviews.id,
          merchantId: reviews.merchantId,
          merchantName: merchants.name,
          authorName: users.name,
          overall: reviews.overall,
          title: reviews.title,
          body: reviews.body,
          reviewStatus: reviews.status,
          reviewCreatedAt: reviews.createdAt,
        })
        .from(reviewFlags)
        .innerJoin(reviews, eq(reviewFlags.reviewId, reviews.id))
        .innerJoin(merchants, eq(reviews.merchantId, merchants.id))
        .innerJoin(users, eq(reviews.customerId, users.id))
        .where(and(eq(reviewFlags.status, 'open'), keyset ?? sql`true`))
        .orderBy(asc(reviewFlags.createdAt), asc(reviewFlags.id))
        .limit(options.limit);
      return rows.map((row) => ({
        id: row.id,
        reason: row.reason,
        createdAt: row.createdAt,
        review: {
          id: row.reviewId,
          merchantId: row.merchantId,
          merchantName: row.merchantName,
          authorName: row.authorName,
          overall: row.overall,
          title: row.title,
          body: row.body,
          status: row.reviewStatus,
          createdAt: row.reviewCreatedAt,
        },
      }));
    },
  };
}

export type ReviewModerationRepository = ReturnType<typeof createReviewModerationRepository>;
