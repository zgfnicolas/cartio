import type { MealTime, Occasion, ServiceMode, WaitTime } from '@cartio/shared';
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  menuItems,
  merchants,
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

export function createPublicReviewsRepository(db: Db) {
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
      options: { cursor?: PublicReviewCursor | undefined; limit: number },
    ): Promise<PublicReviewRow[]> {
      // Solo reseñas publicadas y no borradas (RN-13, RN-16, RN-23), de la más nueva a la más vieja.
      const conditions: SQL[] = [
        eq(reviews.merchantId, merchantId),
        eq(reviews.status, 'published'),
        isNull(reviews.deletedAt),
      ];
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
          title: reviews.title,
          body: reviews.body,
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
      const [itemRows, photoRows, replyRows] = await Promise.all([
        db
          .select({
            id: reviewMenuItems.id,
            reviewId: reviewMenuItems.reviewId,
            menuItemId: reviewMenuItems.menuItemId,
            menuItemName: menuItems.name,
            customName: reviewMenuItems.customName,
            score: reviewMenuItems.score,
            tags: reviewMenuItems.tags,
            comment: reviewMenuItems.comment,
            recommends: reviewMenuItems.recommends,
          })
          .from(reviewMenuItems)
          .leftJoin(menuItems, eq(menuItems.id, reviewMenuItems.menuItemId))
          .where(inArray(reviewMenuItems.reviewId, reviewIds))
          .orderBy(asc(reviewMenuItems.id)),
        db
          .select({
            id: reviewPhotos.id,
            reviewId: reviewPhotos.reviewId,
            path: reviewPhotos.url,
            sortOrder: reviewPhotos.sortOrder,
          })
          .from(reviewPhotos)
          .where(inArray(reviewPhotos.reviewId, reviewIds))
          .orderBy(asc(reviewPhotos.sortOrder), asc(reviewPhotos.id)),
        db
          .select({
            reviewId: reviewReplies.reviewId,
            body: reviewReplies.body,
            createdAt: reviewReplies.createdAt,
            editedAt: reviewReplies.editedAt,
          })
          .from(reviewReplies)
          .where(inArray(reviewReplies.reviewId, reviewIds)),
      ]);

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

export type PublicReviewsRepository = ReturnType<typeof createPublicReviewsRepository>;
