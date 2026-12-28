import type { MerchantFeaturedReward } from '@cartio/shared';
import type { OpeningHourRange } from './merchants-hours.rules.ts';
import { MIN_REVIEWS_FOR_SCORE } from './merchants-score.rules.ts';

export const POSITIVE_AVERAGE_MIN_SCORE = 3.5;
export const POSITIVE_REVIEW_MIN_OVERALL = 4;

type MerchantRankingBase = {
  id: string;
  slug: string;
  name: string;
  typeSlug: string;
  address: string;
  priceRange: number;
  logoPath: string | null;
  coverPath: string | null;
  scoreSum: number;
  reviewCount: number;
  createdAt: Date;
  openingHours: OpeningHourRange[];
  featuredReward: MerchantFeaturedReward | null;
  // Señales internas de desempate: nunca se exponen en el JSON público.
  positiveReviewCount: number;
};

export type CategoryLeaderCandidate = MerchantRankingBase & {
  staffCount: number;
  activeStampsCount: number;
  activeRedemptionsCount: number;
};

export type StampsPodiumCandidate = MerchantRankingBase & {
  redeemedStampsCount: number;
};

// RN-14: misma aritmética entera que `packages/shared/src/score.ts` para evitar errores de coma flotante.
function roundedAverage(scoreSum: number, reviewCount: number): number {
  if (reviewCount <= 0) return 0;
  return Math.round((scoreSum * 10) / reviewCount) / 10;
}

// RN-14, RN-15 (criterio editorial documentado en docs/business_rules.md).
function positiveTier(candidate: Pick<MerchantRankingBase, 'scoreSum' | 'reviewCount'>): number {
  if (candidate.reviewCount <= 0) return 0;
  const avg = roundedAverage(candidate.scoreSum, candidate.reviewCount);
  if (avg < POSITIVE_AVERAGE_MIN_SCORE) return 0;
  return candidate.reviewCount >= MIN_REVIEWS_FOR_SCORE ? 2 : 1;
}

/**
 * Elige al ganador abierto de una categoría según la excepción editorial de RN-15:
 * 1) Reseñas en promedio positivas (tier 2 visible >= 3,5; tier 1 positivo con < 3 reseñas; tier 0 resto).
 * 2) Mejor puntuación promedio (1 decimal).
 * 3) Mayor cantidad de reseñas publicadas.
 * 4) Mayor cantidad de reseñas positivas (overall >= 4).
 * 5) Mayor número de empleados (role = 'staff').
 * 6) Mayor cantidad de sellos activos vigentes (RN-06).
 * 7) Mayor cantidad de canjes activos pendientes vigentes (RN-07).
 * 8) Comercio más antiguo por fecha y hora de creación (createdAt ASC).
 * 9) ID ascendente como desempate determinístico.
 */
export function pickCategoryLeader<T extends CategoryLeaderCandidate>(
  candidates: readonly T[],
): T | null {
  if (candidates.length === 0) return null;

  const sorted = candidates.toSorted((a, b) => {
    const tierDiff = positiveTier(b) - positiveTier(a);
    if (tierDiff !== 0) return tierDiff;

    const avgDiff =
      roundedAverage(b.scoreSum, b.reviewCount) - roundedAverage(a.scoreSum, a.reviewCount);
    if (avgDiff !== 0) return avgDiff;

    if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount;
    if (b.positiveReviewCount !== a.positiveReviewCount) {
      return b.positiveReviewCount - a.positiveReviewCount;
    }
    if (b.staffCount !== a.staffCount) return b.staffCount - a.staffCount;
    if (b.activeStampsCount !== a.activeStampsCount) {
      return b.activeStampsCount - a.activeStampsCount;
    }
    if (b.activeRedemptionsCount !== a.activeRedemptionsCount) {
      return b.activeRedemptionsCount - a.activeRedemptionsCount;
    }
    const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (createdDiff !== 0) return createdDiff;

    return a.id.localeCompare(b.id);
  });

  return sorted[0] ?? null;
}

/**
 * Elige hasta `limit` (por defecto 3) comercios activos con sellos efectivamente canjeados
 * (`redeemedStampsCount > 0`), ordenados por reseñas positivas, puntuación, cantidad de reseñas,
 * cantidad de sellos canjeados y antigüedad (excepción editorial de RN-15).
 */
export function pickStampsPodium<T extends StampsPodiumCandidate>(
  candidates: readonly T[],
  limit = 3,
): T[] {
  return candidates
    .filter((candidate) => candidate.redeemedStampsCount > 0)
    .toSorted((a, b) => {
      const tierDiff = positiveTier(b) - positiveTier(a);
      if (tierDiff !== 0) return tierDiff;

      const avgDiff =
        roundedAverage(b.scoreSum, b.reviewCount) - roundedAverage(a.scoreSum, a.reviewCount);
      if (avgDiff !== 0) return avgDiff;

      if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount;
      if (b.positiveReviewCount !== a.positiveReviewCount) {
        return b.positiveReviewCount - a.positiveReviewCount;
      }
      if (b.redeemedStampsCount !== a.redeemedStampsCount) {
        return b.redeemedStampsCount - a.redeemedStampsCount;
      }
      const createdDiff = a.createdAt.getTime() - b.createdAt.getTime();
      if (createdDiff !== 0) return createdDiff;

      return a.id.localeCompare(b.id);
    })
    .slice(0, limit);
}
