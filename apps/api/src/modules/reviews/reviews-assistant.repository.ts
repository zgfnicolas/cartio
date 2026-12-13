import { and, cosineDistance, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants, reviews } from '../../db/schema/index.ts';

export type ReviewsAssistantSearchFilters = {
  embedding: number[];
  merchantId?: string;
  limit: number;
};

export function createReviewsAssistantRepository(db: Db) {
  return {
    async findPublishedCandidates(filters: ReviewsAssistantSearchFilters) {
      const distance = cosineDistance(reviews.embedding, filters.embedding).mapWith(Number);
      const conditions = [
        eq(reviews.status, 'published'),
        isNull(reviews.deletedAt),
        isNotNull(reviews.embedding),
        eq(merchants.active, true),
        ...(filters.merchantId ? [eq(reviews.merchantId, filters.merchantId)] : []),
      ];

      return db
        .select({
          reviewId: reviews.id,
          merchantId: merchants.id,
          merchantName: merchants.name,
          title: reviews.title,
          body: reviews.body,
          overall: reviews.overall,
          cosineDistance: distance,
        })
        .from(reviews)
        .innerJoin(merchants, eq(merchants.id, reviews.merchantId))
        .where(and(...conditions))
        .orderBy(distance)
        .limit(filters.limit);
    },
  };
}

export type ReviewsAssistantRepository = ReturnType<typeof createReviewsAssistantRepository>;
