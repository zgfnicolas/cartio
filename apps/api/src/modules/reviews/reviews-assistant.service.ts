import { normalizeSearchText } from '../../lib/search-text.ts';
import { rankReviews } from './reviews-assistant.rules.ts';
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
      const rankings = await repository.findPublishedCandidates({
        embedding,
        text: normalizeSearchText(input.query),
        ...(input.merchantId !== undefined && { merchantId: input.merchantId }),
        candidateLimit: Math.max(input.limit * 2, 10),
      });

      return {
        // La relevancia manda: por significado y por palabras, fusionados con RRF.
        results: rankReviews(rankings)
          .slice(0, input.limit)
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
