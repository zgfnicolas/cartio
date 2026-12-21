import {
  AGENT_CATALOG_MAX_ALIASES,
  AGENT_CATALOG_MAX_CATEGORIES,
  AGENT_CATALOG_MAX_COMMENT_CHARS,
  AGENT_CATALOG_MAX_ITEM_COMMENTS,
  AGENT_CATALOG_MAX_VOCABULARY_ITEMS,
  AGENT_INSIGHT_TRAIT_MIN_RATIO,
  AGENT_INSIGHT_TRAIT_MIN_REVIEWS,
  STATIC_AGENT_VOCABULARY,
  agentVocabularySchema,
  mealTimeSchema,
  menuItemInsightSchema,
  menuItemTagSchema,
  merchantInsightSchema,
  occasionSchema,
  placeSchema,
  reviewTagSchema,
  serviceModeSchema,
  truncateRedactedComment,
  waitTimeSchema,
  type AgentVocabulary,
  type MenuItemInsight,
  type MerchantInsight,
  type Place,
  type VocabularyEntry,
} from '@cartio/shared';
import type { z } from 'zod';

export interface MerchantInsightRow {
  merchantId: string;
  publishedReviewCount: number;
  recentReviews90d: number;
  foodAvg: number | null;
  serviceAvg: number | null;
  ambienceAvg: number | null;
  cleanlinessAvg: number | null;
  valueForMoneyAvg: number | null;
  wouldReturnRate: number | null;
  reviewTagCounts: Readonly<Record<string, number>>;
  occasionCounts: Readonly<Record<string, number>>;
  mealTimeCounts: Readonly<Record<string, number>>;
  serviceModeCounts: Readonly<Record<string, number>>;
  medianSpendPerPersonCents: number | null;
  typicalWaitTime: string | null;
  minPriceCents: number | null;
  medianPriceCents: number | null;
  maxPriceCents: number | null;
  dietaryTagCounts: Readonly<Record<string, number>>;
  categories: readonly string[];
  activeRewardsCount: number;
  cheapestRewardMenuItemId: string | null;
  cheapestRewardName: string | null;
  cheapestRewardStampCost: number | null;
}

export interface MenuItemInsightRow {
  menuItemId: string;
  merchantId: string;
  tags: readonly string[];
  available: boolean;
  priceCents: number;
  scoreSum: number;
  reviewCount: number;
  adjustedScore: number;
  recommendRate: number | null;
  recentCommentsRedacted: readonly string[];
}

export interface PlaceRow {
  id: string;
  slug: string;
  name: string;
  aliases: readonly string[];
  center: { x: number; y: number };
  radiusMeters: number;
}

const roundRatio = (part: number, total: number): number =>
  total > 0 ? Math.min(1, Math.round((part / total) * 10_000) / 10_000) : 0;

function toDistribution<T extends string>(
  rawCounts: Readonly<Record<string, number>>,
  enumSchema: z.ZodType<T>,
) {
  const validEntries: Array<{ value: T; count: number }> = [];
  let total = 0;

  for (const [key, rawCount] of Object.entries(rawCounts)) {
    const count = Math.trunc(rawCount);
    if (!Number.isFinite(count) || count <= 0) continue;
    const parsed = enumSchema.safeParse(key);
    if (!parsed.success) continue;
    validEntries.push({ value: parsed.data, count });
    total += count;
  }

  return validEntries
    .map(({ value, count }) => ({
      value,
      count,
      ratio: roundRatio(count, total),
    }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

function toReviewTagStats(
  rawCounts: Readonly<Record<string, number>>,
  publishedReviewCount: number,
) {
  const stats: Array<{ tag: z.infer<typeof reviewTagSchema>; count: number; ratio: number }> = [];
  for (const [key, rawCount] of Object.entries(rawCounts)) {
    const count = Math.trunc(rawCount);
    if (!Number.isFinite(count) || count <= 0) continue;
    const parsed = reviewTagSchema.safeParse(key);
    if (!parsed.success) continue;
    stats.push({
      tag: parsed.data,
      count,
      ratio: roundRatio(count, publishedReviewCount),
    });
  }
  return stats.sort((a, b) => b.ratio - a.ratio || a.tag.localeCompare(b.tag));
}

function readTagCount(rawCounts: Readonly<Record<string, number>>, tag: string): number {
  const raw = rawCounts[tag];
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.trunc(raw);
}

export function toMerchantInsight(row: MerchantInsightRow): MerchantInsight {
  const reviewTagStats = toReviewTagStats(row.reviewTagCounts, row.publishedReviewCount);
  const featuredTraits =
    row.publishedReviewCount >= AGENT_INSIGHT_TRAIT_MIN_REVIEWS
      ? reviewTagStats
          .filter((stat) => stat.ratio >= AGENT_INSIGHT_TRAIT_MIN_RATIO)
          .map((stat) => stat.tag)
      : [];

  const waitParsed =
    row.typicalWaitTime !== null ? waitTimeSchema.safeParse(row.typicalWaitTime) : null;

  const cheapestReward =
    row.cheapestRewardMenuItemId !== null &&
    row.cheapestRewardName !== null &&
    row.cheapestRewardStampCost !== null
      ? {
          menuItemId: row.cheapestRewardMenuItemId,
          name: row.cheapestRewardName,
          stampCost: row.cheapestRewardStampCost,
        }
      : null;

  return merchantInsightSchema.parse({
    merchantId: row.merchantId,
    publishedReviewCount: row.publishedReviewCount,
    recentReviews90d: row.recentReviews90d,
    aspectAverages: {
      food: row.foodAvg,
      service: row.serviceAvg,
      ambience: row.ambienceAvg,
      cleanliness: row.cleanlinessAvg,
      valueForMoney: row.valueForMoneyAvg,
    },
    wouldReturnRate: row.wouldReturnRate,
    reviewTagStats,
    featuredTraits,
    occasions: toDistribution(row.occasionCounts, occasionSchema),
    mealTimes: toDistribution(row.mealTimeCounts, mealTimeSchema),
    serviceModes: toDistribution(row.serviceModeCounts, serviceModeSchema),
    medianSpendPerPersonCents: row.medianSpendPerPersonCents,
    typicalWaitTime: waitParsed?.success ? waitParsed.data : null,
    menuPrices: {
      minCents: row.minPriceCents,
      medianCents: row.medianPriceCents,
      maxCents: row.maxPriceCents,
    },
    dietaryTagCounts: {
      gluten_free: readTagCount(row.dietaryTagCounts, 'gluten_free'),
      vegan: readTagCount(row.dietaryTagCounts, 'vegan'),
      vegetarian: readTagCount(row.dietaryTagCounts, 'vegetarian'),
      spicy: readTagCount(row.dietaryTagCounts, 'spicy'),
      lactose_free: readTagCount(row.dietaryTagCounts, 'lactose_free'),
    },
    categories: row.categories.slice(0, AGENT_CATALOG_MAX_CATEGORIES),
    rewards: {
      activeCount: row.activeRewardsCount,
      cheapest: cheapestReward,
    },
  });
}

export function toMenuItemInsight(row: MenuItemInsightRow): MenuItemInsight {
  const validTags = [
    ...new Set(
      row.tags
        .map((tag) => menuItemTagSchema.safeParse(tag))
        .filter(
          (parsed): parsed is { success: true; data: z.infer<typeof menuItemTagSchema> } =>
            parsed.success,
        )
        .map((parsed) => parsed.data),
    ),
  ];

  // RN-42: solo comentarios anonimizados (hasta 2) y truncados al presupuesto por ítem.
  const comments = row.recentCommentsRedacted
    .map((comment) => truncateRedactedComment(comment, AGENT_CATALOG_MAX_COMMENT_CHARS))
    .filter((comment) => comment.length > 0)
    .slice(0, AGENT_CATALOG_MAX_ITEM_COMMENTS);

  return menuItemInsightSchema.parse({
    menuItemId: row.menuItemId,
    merchantId: row.merchantId,
    tags: validTags,
    available: row.available,
    priceCents: row.priceCents,
    scoreSum: row.scoreSum,
    reviewCount: row.reviewCount,
    // RN-15: cota defensiva por redondeos de float8.
    adjustedScore: Math.max(0, Math.min(5, row.adjustedScore)),
    recommendRate: row.recommendRate,
    recentCommentsRedacted: comments,
  });
}

export function toPlace(row: PlaceRow): Place {
  return placeSchema.parse({
    id: row.id,
    slug: row.slug,
    name: row.name,
    aliases: [...row.aliases],
    center: { longitude: row.center.x, latitude: row.center.y },
    radiusMeters: row.radiusMeters,
  });
}

const stripDiacritics = (text: string): string =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '');

const toSlugKey = (text: string): string =>
  stripDiacritics(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

export function toMenuCategoryVocabulary(
  names: readonly string[],
  maxItems: number = AGENT_CATALOG_MAX_VOCABULARY_ITEMS,
): VocabularyEntry[] {
  const byKey = new Map<string, VocabularyEntry>();
  for (const rawName of names) {
    const label = rawName.trim();
    if (!label) continue;
    const key = toSlugKey(label) || 'category';
    const plain = stripDiacritics(label).toLowerCase();
    const lower = label.toLowerCase();
    const aliases = [...new Set([lower, plain].filter((value) => value.length > 0))];
    const existing = byKey.get(key);
    if (existing) {
      for (const alias of aliases) {
        if (
          !existing.aliases.includes(alias) &&
          existing.aliases.length < AGENT_CATALOG_MAX_ALIASES
        ) {
          existing.aliases.push(alias);
        }
      }
      continue;
    }
    byKey.set(key, { key, label, aliases });
  }
  const entries = [...byKey.values()];
  return Number.isFinite(maxItems) ? entries.slice(0, maxItems) : entries;
}

export function buildAgentVocabularyFromEntries(
  menuCategories: readonly VocabularyEntry[],
  places: readonly Place[],
): AgentVocabulary {
  return agentVocabularySchema.parse({
    ...STATIC_AGENT_VOCABULARY,
    menuCategories: menuCategories.slice(0, AGENT_CATALOG_MAX_VOCABULARY_ITEMS),
    places: places.slice(0, AGENT_CATALOG_MAX_VOCABULARY_ITEMS),
  });
}

export function buildAgentVocabulary(
  categoryNames: readonly string[],
  places: readonly Place[],
): AgentVocabulary {
  return buildAgentVocabularyFromEntries(toMenuCategoryVocabulary(categoryNames), places);
}
