import { merchantTypeSchema, toScoreSummary } from '@cartio/shared';
import type { z } from 'zod';
import { normalizeSearchText } from '../../lib/search-text.ts';
import type { RedemptionsAssistantRepository } from './redemptions-assistant.repository.ts';

type MerchantType = z.infer<typeof merchantTypeSchema>;

export type FindActiveRewardsInput = {
  query?: string | undefined;
  merchantId?: string | undefined;
  merchantIds?: readonly string[] | undefined;
  merchantTypes?: readonly MerchantType[] | undefined;
  maxStampCost?: number | undefined;
  limit: number;
};

type Dependencies = {
  repository: Pick<RedemptionsAssistantRepository, 'findActiveRewards'>;
};

export function createRedemptionsAssistantService({ repository }: Dependencies) {
  return {
    async findActiveRewards(input: FindActiveRewardsInput) {
      const normalizedText = input.query ? normalizeSearchText(input.query) : '';
      const rows = await repository.findActiveRewards({
        ...(normalizedText.length > 0 && { text: normalizedText }),
        ...(input.merchantId !== undefined && { merchantId: input.merchantId }),
        ...(input.merchantIds !== undefined && { merchantIds: input.merchantIds }),
        ...(input.merchantTypes?.length && { merchantTypes: input.merchantTypes }),
        ...(input.maxStampCost !== undefined && { maxStampCost: input.maxStampCost }),
        limit: input.limit,
      });

      return {
        results: rows.map(
          ({ menuItemScoreSum, menuItemReviewCount, menuItemAdjustedScore, ...row }) => {
            const score = toScoreSummary(menuItemScoreSum, menuItemReviewCount);
            return {
              ...row,
              merchantTypeSlug: merchantTypeSchema.parse(row.merchantTypeSlug),
              menuItemAverageScore: score.averageScore,
              menuItemReviewCount: score.reviewCount,
              menuItemAdjustedScore,
            };
          },
        ),
      };
    },
  };
}

export type RedemptionsAssistantService = ReturnType<typeof createRedemptionsAssistantService>;
