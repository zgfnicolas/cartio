import { normalizeSearchText } from '../../lib/search-text.ts';
import { rankReviews } from './reviews-assistant.rules.ts';
import type { ReviewsAssistantRepository } from './reviews-assistant.repository.ts';

export type ReviewsAssistantSearchInput = {
  query?: string | undefined;
  merchantId?: string | undefined;
  menuItemId?: string | undefined;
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
      const normalizedText = input.query ? normalizeSearchText(input.query) : '';
      const embedding =
        input.query !== undefined && input.query.trim().length > 0
          ? await embedQuery(input.query)
          : undefined;
      const rankings = await repository.findPublishedCandidates({
        ...(embedding !== undefined && { embedding }),
        text: normalizedText,
        ...(input.merchantId !== undefined && { merchantId: input.merchantId }),
        ...(input.menuItemId !== undefined && { menuItemId: input.menuItemId }),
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
