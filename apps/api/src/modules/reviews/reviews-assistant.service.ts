import type { ReviewsAssistantRepository } from './reviews-assistant.repository.ts';

export type ReviewsAssistantSearchInput = {
  query: string;
  merchantId?: string;
  limit: number;
};

type Dependencies = {
  repository: Pick<ReviewsAssistantRepository, 'findPublishedCandidates'>;
  embedQuery: (text: string) => Promise<number[]>;
};

function excerpt(text: string, maxCodePoints: number) {
  return Array.from(text.trim()).slice(0, maxCodePoints).join('');
}

export function createReviewsAssistantService({ repository, embedQuery }: Dependencies) {
  return {
    async search(input: ReviewsAssistantSearchInput) {
      const embedding = await embedQuery(input.query);
      const rows = await repository.findPublishedCandidates({
        embedding,
        ...(input.merchantId !== undefined && { merchantId: input.merchantId }),
        limit: input.limit,
      });

      return {
        results: rows
          .toSorted(
            (first, second) =>
              first.cosineDistance - second.cosineDistance ||
              first.reviewId.localeCompare(second.reviewId),
          )
          .map((row) => ({
            reviewId: row.reviewId,
            merchantId: row.merchantId,
            merchantName: row.merchantName,
            title: row.title,
            excerpt: excerpt(row.body, 300),
            overall: row.overall,
          })),
      };
    },
  };
}

export type ReviewsAssistantService = ReturnType<typeof createReviewsAssistantService>;
