import { and, asc, count, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  merchantMembers,
  merchants,
  reviewFlags,
  reviews,
  users,
  visits,
} from '../../db/schema/index.ts';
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

    async lockReviewVisit(reviewId: string) {
      const [visit] = await tx
        .select({ voided: visits.voided })
        .from(visits)
        .innerJoin(reviews, eq(reviews.visitId, visits.id))
        .where(eq(reviews.id, reviewId))
        .for('update', { of: visits });
      return visit;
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
    async listModerationReviews(view: 'open' | 'hidden', limit: number, cursor?: ReviewFlagCursor) {
      return db.transaction(
        async (tx) => {
          const openReviews = tx
            .select({
              reviewId: reviewFlags.reviewId,
              firstFlagAt: sql<string>`min(${reviewFlags.createdAt})`.as('first_flag_at'),
            })
            .from(reviewFlags)
            .where(eq(reviewFlags.status, 'open'))
            .groupBy(reviewFlags.reviewId)
            .as('open_reviews');
          const hidden = and(
            eq(reviews.status, 'hidden'),
            isNull(reviews.deletedAt),
            isNotNull(reviews.hiddenAt),
          );
          const sortDate = view === 'open' ? openReviews.firstFlagAt : reviews.hiddenAt;
          const where = view === 'open' ? isNotNull(openReviews.reviewId) : hidden;
          const rows = await tx
            .select({
              id: reviews.id,
              merchantId: reviews.merchantId,
              merchantName: merchants.name,
              authorName: users.name,
              overall: reviews.overall,
              title: reviews.title,
              body: reviews.body,
              status: reviews.status,
              deletedAt: reviews.deletedAt,
              createdAt: reviews.createdAt,
              hiddenAt: reviews.hiddenAt,
              hiddenReason: reviews.hiddenReason,
              hiddenByFlag: sql<boolean>`exists (
              select 1 from ${reviewFlags}
              where ${reviewFlags.reviewId} = ${reviews.id}
                and ${reviewFlags.status} = 'accepted'
                and ${reviewFlags.resolvedAt} = ${reviews.hiddenAt}
                and ${reviewFlags.resolvedBy} = ${reviews.hiddenBy}
                and ${reviewFlags.reason} = ${reviews.hiddenReason}
            )`,
              visitVoided: visits.voided,
              voidReason: visits.voidReason,
              sortAt: sql<Date>`date_trunc('milliseconds', ${sortDate})`.mapWith(reviews.createdAt),
            })
            .from(reviews)
            .innerJoin(merchants, eq(reviews.merchantId, merchants.id))
            .innerJoin(users, eq(reviews.customerId, users.id))
            .innerJoin(visits, eq(reviews.visitId, visits.id))
            .leftJoin(openReviews, eq(reviews.id, openReviews.reviewId))
            .where(
              and(
                where,
                cursor
                  ? sql`(date_trunc('milliseconds', ${sortDate}), ${reviews.id}) > (${cursor.createdAt.toISOString()}::timestamptz, ${cursor.id}::uuid)`
                  : undefined,
              ),
            )
            .orderBy(sql`date_trunc('milliseconds', ${sortDate})`, asc(reviews.id))
            .limit(limit);
          const [openCount] = await tx.select({ total: count() }).from(openReviews);
          const [hiddenCount] = await tx.select({ total: count() }).from(reviews).where(hidden);
          const flags =
            view === 'open' && rows.length
              ? await tx
                  .select({
                    reviewId: reviewFlags.reviewId,
                    id: reviewFlags.id,
                    reason: reviewFlags.reason,
                    reporterName: users.name,
                    reporterIsOwner: sql<boolean>`${merchantMembers.userId} is not null`,
                    reporterVoidedVisit: sql<boolean>`coalesce(${visits.voidedBy} = ${reviewFlags.userId}, false)`,
                  })
                  .from(reviewFlags)
                  .innerJoin(users, eq(users.id, reviewFlags.userId))
                  .innerJoin(reviews, eq(reviews.id, reviewFlags.reviewId))
                  .innerJoin(visits, eq(visits.id, reviews.visitId))
                  .leftJoin(
                    merchantMembers,
                    and(
                      eq(merchantMembers.merchantId, reviews.merchantId),
                      eq(merchantMembers.userId, reviewFlags.userId),
                      eq(merchantMembers.role, 'owner'),
                    ),
                  )
                  .where(
                    and(
                      eq(reviewFlags.status, 'open'),
                      inArray(
                        reviewFlags.reviewId,
                        rows.map(({ id }) => id),
                      ),
                    ),
                  )
                  .orderBy(asc(reviewFlags.createdAt), asc(reviewFlags.id))
              : [];
          return {
            rows,
            flags,
            counts: { open: openCount?.total ?? 0, hidden: hiddenCount?.total ?? 0 },
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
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
