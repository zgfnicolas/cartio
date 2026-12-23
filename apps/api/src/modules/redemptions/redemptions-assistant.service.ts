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

export type CustomerStampCardsInput = {
  /** El id de la sesión del servidor: el asistente nunca lo recibe del modelo (#334). */
  customerId: string;
  merchantId?: string | undefined;
  /** Plazo en días para "por vencer" (RN-06). */
  withinDays?: number | undefined;
  limit: number;
};

export type CustomerStampCard = {
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  merchantTypeSlug: MerchantType;
  balance: number;
  expiringSoon: number;
  nextExpirationAt: string | null;
  rewards: { rewardId: string; name: string; stampCost: number; stampsNeeded: number }[];
};

export const DEFAULT_EXPIRING_WITHIN_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

// Cuánto le falta al cartón para su recompensa más cercana (0 = ya se puede canjear); sin recompensas, nunca.
function nearestReward(card: CustomerStampCard): number {
  return card.rewards.reduce(
    (best, reward) => Math.min(best, reward.stampsNeeded),
    Number.POSITIVE_INFINITY,
  );
}

type Dependencies = {
  repository: Pick<
    RedemptionsAssistantRepository,
    'findActiveRewards' | 'findCustomerStampCards' | 'findCustomerStampMerchantIds'
  >;
  now?: () => Date;
};

export function createRedemptionsAssistantService({
  repository,
  now = () => new Date(),
}: Dependencies) {
  async function loadCards(input: Omit<CustomerStampCardsInput, 'limit'>) {
    const at = now();
    const withinDays = input.withinDays ?? DEFAULT_EXPIRING_WITHIN_DAYS;
    const rows = await repository.findCustomerStampCards({
      customerId: input.customerId,
      at,
      // RN-06 trabaja con instantes: los días son un plazo, no un día calendario.
      expiringBefore: new Date(at.getTime() + withinDays * DAY_MS),
      ...(input.merchantId !== undefined && { merchantId: input.merchantId }),
    });
    return rows.map((row): CustomerStampCard => ({
      merchantId: row.merchantId,
      merchantSlug: row.merchantSlug,
      merchantName: row.merchantName,
      merchantTypeSlug: merchantTypeSchema.parse(row.merchantTypeSlug),
      balance: row.balance,
      expiringSoon: row.expiringSoon,
      nextExpirationAt: row.nextExpirationAt?.toISOString() ?? null,
      rewards: row.rewards.map((reward) => ({
        ...reward,
        stampsNeeded: Math.max(0, reward.stampCost - row.balance),
      })),
    }));
  }

  return {
    /**
     * Cartones del propio cliente con sellos vigentes (#334, RN-06, RN-24): saldo, cuántos faltan para
     * cada recompensa y cuántos vencen dentro del plazo. Primero los más cerca de una recompensa
     * (los que ya se pueden canjear van antes), después los que vencen antes; sin recompensas, al final.
     */
    async listCustomerStampCards(input: CustomerStampCardsInput) {
      const cards = (await loadCards(input)).toSorted(
        (first, second) =>
          nearestReward(first) - nearestReward(second) ||
          second.expiringSoon - first.expiringSoon ||
          (first.nextExpirationAt ?? '').localeCompare(second.nextExpirationAt ?? '') ||
          first.merchantId.localeCompare(second.merchantId),
      );
      return { cards: cards.slice(0, input.limit) };
    },

    /** Ids de los comercios donde el cliente tiene sellos vigentes: la mitad de "mis comercios" (#334). */
    async listStampMerchantIds(customerId: string): Promise<string[]> {
      return repository.findCustomerStampMerchantIds(customerId, now());
    },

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
