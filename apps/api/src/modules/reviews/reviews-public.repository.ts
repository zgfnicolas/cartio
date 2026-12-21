import {
  REDACTION_VERSION,
  type MealTime,
  type Occasion,
  type ServiceMode,
  type WaitTime,
} from '@cartio/shared';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  notExists,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  menuItems,
  merchants,
  merchantMembers,
  reviewMenuItems,
  reviewPhotos,
  reviewReplies,
  reviews,
  users,
} from '../../db/schema/index.ts';
import type { PublicReviewCursor } from './reviews-public.rules.ts';

export type PublicReviewItemRow = {
  id: string;
  menuItemId: string | null;
  menuItemName: string | null;
  customName: string | null;
  score: number;
  tags: string[];
  comment: string | null;
  recommends: boolean;
};

export type PublicReviewPhotoRow = {
  id: string;
  path: string;
  sortOrder: number;
};

export type PublicReviewReplyRow = {
  body: string;
  createdAt: Date;
  editedAt: Date | null;
};

export type PublicReviewRow = {
  id: string;
  merchantId: string;
  authorName: string;
  authorDeactivatedAt: Date | null;
  overall: number;
  food: number | null;
  service: number | null;
  ambience: number | null;
  cleanliness: number | null;
  valueForMoney: number | null;
  mealTime: MealTime | null;
  serviceMode: ServiceMode | null;
  occasion: Occasion | null;
  spendPerPersonCents: number | null;
  waitTime: WaitTime | null;
  tags: string[];
  title: string | null;
  body: string;
  wouldReturn: boolean | null;
  createdAt: Date;
  editedAt: Date | null;
  items: PublicReviewItemRow[];
  photos: PublicReviewPhotoRow[];
  reply: PublicReviewReplyRow | null;
};

function publishedReviewConditions(merchantId: string): SQL[] {
  return [
    eq(reviews.merchantId, merchantId),
    eq(reviews.status, 'published'),
    isNull(reviews.deletedAt),
    // Falla cerrado (RN-42, #322): una reseña sin anonimizar con la versión vigente no se muestra.
    eq(reviews.redactionVersion, REDACTION_VERSION),
    isNotNull(reviews.bodyRedacted),
  ];
}

function reviewReads(db: Pick<Db, 'select'>, inTransaction = false) {
  return {
    async findActiveMerchantIdBySlug(slug: string): Promise<string | undefined> {
      // RN-24: un comercio desactivado o inexistente no expone sus reseñas públicas.
      const [merchant] = await db
        .select({ id: merchants.id })
        .from(merchants)
        .where(and(eq(merchants.slug, slug), eq(merchants.active, true)));
      return merchant?.id;
    },

    async listPublishedByMerchant(
      merchantId: string,
      options: { cursor?: PublicReviewCursor | undefined; limit: number; unanswered?: boolean },
    ): Promise<PublicReviewRow[]> {
      // Solo reseñas publicadas y no borradas (RN-13, RN-16, RN-23), de la más nueva a la más vieja.
      const conditions = publishedReviewConditions(merchantId);
      if (options.unanswered) {
        conditions.push(
          notExists(
            db
              .select({ id: reviewReplies.reviewId })
              .from(reviewReplies)
              .where(eq(reviewReplies.reviewId, reviews.id)),
          ),
        );
      }
      if (options.cursor) {
        const cursorIso = options.cursor.createdAt.toISOString();
        conditions.push(
          sql`(${reviews.createdAt} < ${cursorIso}::timestamptz OR (${reviews.createdAt} = ${cursorIso}::timestamptz AND ${reviews.id} < ${options.cursor.id}::uuid))`,
        );
      }

      const reviewRows = await db
        .select({
          id: reviews.id,
          merchantId: reviews.merchantId,
          authorName: users.name,
          authorDeactivatedAt: users.deactivatedAt,
          overall: reviews.overall,
          food: reviews.food,
          service: reviews.service,
          ambience: reviews.ambience,
          cleanliness: reviews.cleanliness,
          valueForMoney: reviews.valueForMoney,
          mealTime: reviews.mealTime,
          serviceMode: reviews.serviceMode,
          occasion: reviews.occasion,
          spendPerPersonCents: reviews.spendPerPersonCents,
          waitTime: reviews.waitTime,
          tags: reviews.tags,
          title: reviews.titleRedacted,
          body: sql<string>`${reviews.bodyRedacted}`,
          wouldReturn: reviews.wouldReturn,
          createdAt: reviews.createdAt,
          editedAt: reviews.editedAt,
        })
        .from(reviews)
        .innerJoin(users, eq(users.id, reviews.customerId))
        .where(and(...conditions))
        .orderBy(desc(reviews.createdAt), desc(reviews.id))
        .limit(options.limit + 1);

      if (reviewRows.length === 0) return [];

      const reviewIds = reviewRows.map((row) => row.id);

      // Carga en lote sin N+1: productos (LEFT JOIN para conservar nombres de productos archivados), fotos y respuestas.
      const itemQuery = db
        .select({
          id: reviewMenuItems.id,
          reviewId: reviewMenuItems.reviewId,
          menuItemId: reviewMenuItems.menuItemId,
          menuItemName: menuItems.name,
          customName: reviewMenuItems.customNameRedacted,
          score: reviewMenuItems.score,
          tags: reviewMenuItems.tags,
          comment: reviewMenuItems.commentRedacted,
          recommends: reviewMenuItems.recommends,
        })
        .from(reviewMenuItems)
        .leftJoin(menuItems, eq(menuItems.id, reviewMenuItems.menuItemId))
        .where(inArray(reviewMenuItems.reviewId, reviewIds))
        .orderBy(asc(reviewMenuItems.id));
      const photoQuery = db
        .select({
          id: reviewPhotos.id,
          reviewId: reviewPhotos.reviewId,
          path: reviewPhotos.url,
          sortOrder: reviewPhotos.sortOrder,
        })
        .from(reviewPhotos)
        .where(inArray(reviewPhotos.reviewId, reviewIds))
        .orderBy(asc(reviewPhotos.sortOrder), asc(reviewPhotos.id));
      const replyQuery = db
        .select({
          reviewId: reviewReplies.reviewId,
          body: sql<string>`${reviewReplies.bodyRedacted}`,
          createdAt: reviewReplies.createdAt,
          editedAt: reviewReplies.editedAt,
        })
        .from(reviewReplies)
        .where(
          and(
            inArray(reviewReplies.reviewId, reviewIds),
            eq(reviewReplies.redactionVersion, REDACTION_VERSION),
          ),
        );
      // Una transacción comparte conexión entre las tres lecturas.
      const [itemRows, photoRows, replyRows] = inTransaction
        ? ([await itemQuery, await photoQuery, await replyQuery] as const)
        : await Promise.all([itemQuery, photoQuery, replyQuery]);

      // Agrupación O(n) con Map por reviewId.
      const itemsByReview = new Map<string, PublicReviewItemRow[]>();
      for (const { reviewId, ...item } of itemRows) {
        const list = itemsByReview.get(reviewId);
        if (list) list.push(item);
        else itemsByReview.set(reviewId, [item]);
      }

      const photosByReview = new Map<string, PublicReviewPhotoRow[]>();
      for (const { reviewId, ...photo } of photoRows) {
        const list = photosByReview.get(reviewId);
        if (list) list.push(photo);
        else photosByReview.set(reviewId, [photo]);
      }

      const replyByReview = new Map<string, PublicReviewReplyRow>();
      for (const { reviewId, ...reply } of replyRows) {
        replyByReview.set(reviewId, reply);
      }

      return reviewRows.map((row) => ({
        ...row,
        items: itemsByReview.get(row.id) ?? [],
        photos: photosByReview.get(row.id) ?? [],
        reply: replyByReview.get(row.id) ?? null,
      }));
    },
  };
}

export function createPublicReviewsRepository(db: Db) {
  return {
    ...reviewReads(db),
    async readManagedPage(
      userId: string,
      merchantId: string,
      options: { cursor?: PublicReviewCursor | undefined; limit: number; unanswered: boolean },
    ) {
      return db.transaction(
        async (tx) => {
          const [owner] = await tx
            .select({ id: merchants.id })
            .from(merchants)
            .innerJoin(merchantMembers, eq(merchantMembers.merchantId, merchants.id))
            .innerJoin(users, eq(users.id, merchantMembers.userId))
            .where(
              and(
                eq(merchants.id, merchantId),
                eq(merchants.active, true),
                eq(merchantMembers.userId, userId),
                eq(merchantMembers.role, 'owner'),
                eq(users.role, 'customer'),
                isNull(users.deactivatedAt),
                isNotNull(users.emailVerifiedAt),
              ),
            );
          if (!owner) return undefined;
          const [counts] = await tx
            .select({
              all: sql<number>`count(*)::int`,
              unanswered: sql<number>`(count(*) filter (where ${reviewReplies.reviewId} is null))::int`,
            })
            .from(reviews)
            .leftJoin(reviewReplies, eq(reviewReplies.reviewId, reviews.id))
            .where(and(...publishedReviewConditions(merchantId)));
          return {
            counts: counts ?? { all: 0, unanswered: 0 },
            rows: await reviewReads(tx, true).listPublishedByMerchant(merchantId, options),
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
  };
}

export type PublicReviewsRepository = ReturnType<typeof createPublicReviewsRepository>;
