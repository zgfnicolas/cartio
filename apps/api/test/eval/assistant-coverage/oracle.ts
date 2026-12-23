// Oráculo del eval de cobertura (#330): dice, desde los datos del seed y sin pasar por la base ni
// por el asistente, qué comercios y platos cumplen lo que pide una pregunta. Reusa las reglas puras
// del dominio (puntaje ajustado RN-15, "abierto ahora" RN-40 y RN-41) en vez de reescribirlas.
import { adjustedScore, globalAverage, toScoreSummary } from '@cartio/shared';
import { DEMO_CUSTOMER } from '../../../src/db/seed/catalog/people.ts';
import { BUSINESS_TZ, type SeedData } from '../../../src/db/seed/generate.ts';
import { seedId } from '../../../src/db/seed/ids.ts';
import {
  resolveOpenAtWeekMinute,
  type AssistantMoment,
} from '../../../src/modules/merchants/merchants-assistant.rules.ts';
import {
  isOpenNow,
  type OpeningHourRange,
} from '../../../src/modules/merchants/merchants-hours.rules.ts';
import { normalizeForEval } from '../search-queries.ts';
import type {
  ExcludeSpec,
  HardSpec,
  MenuItemTag,
  MerchantLocation,
  MerchantPaymentMethod,
  MerchantService,
  MerchantType,
  MealTime,
  Occasion,
  RankSpec,
  ReviewAspect,
  ReviewTag,
  ServiceMode,
  WaitTime,
} from './types.ts';

/** Reseñas mínimas que tienen que haber informado un aspecto para que su promedio cuente. */
export const MIN_ASPECT_REVIEWS = 3;
const MINUTES_PER_DAY = 24 * 60;
const RECENT_REVIEW_DAYS = 90;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const EARTH_RADIUS_METERS = 6_371_008.8;
const DEFAULT_IDEAL_SIZE = 3;
/** Ventana de "por vencer" de `my_stamps` (#334, RN-06). */
export const EXPIRING_STAMP_DAYS = 30;

const ASPECTS: readonly ReviewAspect[] = [
  'food',
  'service',
  'ambience',
  'cleanliness',
  'valueForMoney',
];

export type MerchantFacts = {
  id: string;
  name: string;
  nameNormalized: string;
  type: MerchantType;
  priceRange: number;
  services: readonly MerchantService[];
  paymentMethods: readonly MerchantPaymentMethod[];
  hours: readonly OpeningHourRange[];
  location: MerchantLocation;
  averageScore: number | null;
  reviewCount: number;
  isNew: boolean;
  adjustedScore: number;
  /** Promedio por aspecto; falta el aspecto que informaron menos de `MIN_ASPECT_REVIEWS` reseñas. */
  aspects: Partial<Record<ReviewAspect, number>>;
  hasReward: boolean;
  cheapestRewardStamps: number | null;
  /** Reseñas publicadas del comercio; con menos de `MIN_ASPECT_REVIEWS` ninguna proporción cuenta. */
  publishedReviews: number;
  tagShare: Partial<Record<ReviewTag, number>>;
  occasionShare: Partial<Record<Occasion, number>>;
  mealTimeShare: Partial<Record<MealTime, number>>;
  serviceModeShare: Partial<Record<ServiceMode, number>>;
  /** Proporción por tramo de espera entre las reseñas que la informaron (`undefined` si son pocas). */
  waitShare: Partial<Record<WaitTime, number>>;
  medianSpendPerPersonCents: number | null;
  wouldReturnShare: number | null;
  recentReviews: number;
};

export type DishFacts = {
  id: string;
  merchantId: string;
  name: string;
  /** Nombre, categoría y descripción, sin tildes ni mayúsculas, para buscar palabras. */
  text: string;
  nameAndCategory: string;
  tags: readonly MenuItemTag[];
  priceCents: number;
  adjustedScore: number;
};

/** Lo que el cliente de demo tiene en Cartio (#334): solo comercios activos (RN-24). */
export type CustomerFacts = {
  favoriteIds: ReadonlySet<string>;
  /** Comercios donde tiene al menos un sello vigente: sin canjear, sin vencer y de visitas no anuladas (RN-06). */
  stampMerchantIds: ReadonlySet<string>;
  /** Comercios con algún sello vigente que vence dentro de `EXPIRING_STAMP_DAYS` días. */
  expiringStampMerchantIds: ReadonlySet<string>;
};

export type World = {
  now: Date;
  customer: CustomerFacts;
  merchants: ReadonlyMap<string, MerchantFacts>;
  dishes: readonly DishFacts[];
};

export type Acceptable = {
  /** Comercios que cumplen (con `target: 'merchant'`) o cuyos platos cumplen (con `'dish'`). */
  merchantIds: ReadonlySet<string>;
  /** Platos que cumplen; vacío con `target: 'merchant'`. */
  dishIds: ReadonlySet<string>;
  /** Los primeros según el orden pedido (ids de platos o de comercios, según el objetivo). */
  ideal: readonly string[];
};

/** Proporción de cada valor entre las reseñas que lo informaron; vacío si fueron muy pocas. */
function shares<Value extends string>(
  values: readonly (Value | null | undefined)[],
): Partial<Record<Value, number>> {
  const reported = values.filter((value): value is Value => value !== null && value !== undefined);
  if (reported.length < MIN_ASPECT_REVIEWS) return {};
  const result: Partial<Record<Value, number>> = {};
  for (const value of reported) result[value] = (result[value] ?? 0) + 1 / reported.length;
  return result;
}

function median(values: readonly number[]): number | null {
  if (values.length < MIN_ASPECT_REVIEWS) return null;
  const sorted = values.toSorted((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? null)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/**
 * Lo que una etiqueta de dieta implica aunque el seed no la cargue: un plato vegano es vegetariano
 * y no lleva lactosa. Sin esto, "algo vegetariano" dejaría afuera platos que lo son.
 */
const IMPLIED_TAGS: Partial<Record<MenuItemTag, readonly MenuItemTag[]>> = {
  vegan: ['vegetarian', 'lactose_free'],
};

function withImpliedTags(tags: readonly MenuItemTag[]): MenuItemTag[] {
  return [...new Set(tags.flatMap((tag) => [tag, ...(IMPLIED_TAGS[tag] ?? [])]))];
}

const published = (row: {
  status?: string | null | undefined;
  deletedAt?: Date | null | undefined;
}) => (row.status ?? 'published') === 'published' && !row.deletedAt;

export function buildWorld(seed: SeedData, now: Date): World {
  const reviewsByMerchant = new Map<string, SeedData['reviews']>();
  for (const review of seed.reviews.filter(published)) {
    const list = reviewsByMerchant.get(review.merchantId) ?? [];
    list.push(review);
    reviewsByMerchant.set(review.merchantId, list);
  }

  const activeMerchants = seed.merchantRows.filter((row) => row.active !== false);
  const merchantAverage = globalAverage(
    activeMerchants.reduce((total, row) => total + (row.scoreSum ?? 0), 0),
    activeMerchants.reduce((total, row) => total + (row.reviewCount ?? 0), 0),
  );

  const merchants = new Map<string, MerchantFacts>();
  for (const row of activeMerchants) {
    const id = row.id as string;
    const summary = toScoreSummary(row.scoreSum ?? 0, row.reviewCount ?? 0);
    const aspects: Partial<Record<ReviewAspect, number>> = {};
    for (const aspect of ASPECTS) {
      const values = (reviewsByMerchant.get(id) ?? []).flatMap((review) => {
        const value = review[aspect];
        return typeof value === 'number' ? [value] : [];
      });
      if (values.length >= MIN_ASPECT_REVIEWS) {
        aspects[aspect] = values.reduce((total, value) => total + value, 0) / values.length;
      }
    }
    const location = row.location;
    const reviews = reviewsByMerchant.get(id) ?? [];
    const enough = reviews.length >= MIN_ASPECT_REVIEWS;
    const tagShare: Partial<Record<ReviewTag, number>> = {};
    if (enough) {
      for (const review of reviews) {
        for (const tag of (review.tags ?? []) as ReviewTag[]) {
          tagShare[tag] = (tagShare[tag] ?? 0) + 1 / reviews.length;
        }
      }
    }
    const wouldReturn = reviews.flatMap((review) =>
      typeof review.wouldReturn === 'boolean' ? [review.wouldReturn] : [],
    );
    const rewards = seed.rewards.filter(
      (reward) => reward.merchantId === id && reward.active !== false,
    );
    merchants.set(id, {
      id,
      name: row.name,
      nameNormalized: normalizeForEval(row.name),
      type: row.typeSlug as MerchantType,
      priceRange: row.priceRange,
      services: (row.services ?? []) as MerchantService[],
      paymentMethods: (row.paymentMethods ?? []) as MerchantPaymentMethod[],
      hours: seed.openingHours
        .filter((hours) => hours.merchantId === id)
        .map((hours) => ({
          dayOfWeek: hours.dayOfWeek,
          opensAt: hours.opensAt,
          closesAt: hours.closesAt,
        })),
      location: { longitude: location.x, latitude: location.y },
      averageScore: summary.averageScore,
      reviewCount: summary.reviewCount,
      isNew: summary.isNew,
      adjustedScore: adjustedScore(row.scoreSum ?? 0, row.reviewCount ?? 0, merchantAverage),
      aspects,
      hasReward: rewards.length > 0,
      cheapestRewardStamps:
        rewards.length > 0 ? Math.min(...rewards.map((reward) => reward.stampCost)) : null,
      publishedReviews: reviews.length,
      tagShare,
      occasionShare: shares(reviews.map((review) => review.occasion as Occasion | null)),
      mealTimeShare: shares(reviews.map((review) => review.mealTime as MealTime | null)),
      serviceModeShare: shares(reviews.map((review) => review.serviceMode as ServiceMode | null)),
      waitShare: shares(reviews.map((review) => review.waitTime as WaitTime | null)),
      medianSpendPerPersonCents: median(
        reviews.flatMap((review) =>
          typeof review.spendPerPersonCents === 'number' ? [review.spendPerPersonCents] : [],
        ),
      ),
      wouldReturnShare:
        wouldReturn.length >= MIN_ASPECT_REVIEWS
          ? wouldReturn.filter(Boolean).length / wouldReturn.length
          : null,
      recentReviews: reviews.filter(
        (review) =>
          review.createdAt !== undefined &&
          now.getTime() - review.createdAt.getTime() <= RECENT_REVIEW_DAYS * MS_PER_DAY,
      ).length,
    });
  }

  const categoryName = new Map(seed.categories.map((category) => [category.id, category.name]));
  const sellable = seed.menuItems.filter(
    (item) => merchants.has(item.merchantId) && item.available !== false && !item.archivedAt,
  );
  const dishAverage = globalAverage(
    sellable.reduce((total, item) => total + (item.scoreSum ?? 0), 0),
    sellable.reduce((total, item) => total + (item.reviewCount ?? 0), 0),
  );
  const dishes = sellable.map((item): DishFacts => {
    const category = categoryName.get(item.categoryId) ?? '';
    return {
      id: item.id as string,
      merchantId: item.merchantId,
      name: item.name,
      text: normalizeForEval(`${item.name} ${category} ${item.description ?? ''}`),
      nameAndCategory: normalizeForEval(`${item.name} ${category}`),
      tags: withImpliedTags((item.tags ?? []) as MenuItemTag[]),
      priceCents: item.priceCents,
      adjustedScore: adjustedScore(item.scoreSum ?? 0, item.reviewCount ?? 0, dishAverage),
    };
  });

  const customerId = seedId(`user:${DEMO_CUSTOMER}`);
  // Sellos vigentes del cliente de demo (RN-06): sin canjear, sin vencer y de visitas no anuladas.
  const validStamps = seed.stamps.filter(
    (row) =>
      row.customerId === customerId &&
      merchants.has(row.merchantId) &&
      !row.redemptionId &&
      !row.voidedAt &&
      row.expiresAt !== undefined &&
      new Date(row.expiresAt) > now,
  );
  const expiringBefore = now.getTime() + EXPIRING_STAMP_DAYS * MS_PER_DAY;
  const customer: CustomerFacts = {
    favoriteIds: new Set(
      seed.favorites
        .filter((row) => row.customerId === customerId && merchants.has(row.merchantId))
        .map((row) => row.merchantId),
    ),
    stampMerchantIds: new Set(validStamps.map((row) => row.merchantId)),
    expiringStampMerchantIds: new Set(
      validStamps
        .filter((row) => new Date(row.expiresAt).getTime() <= expiringBefore)
        .map((row) => row.merchantId),
    ),
  };

  return { now, customer, merchants, dishes };
}

export function distanceMeters(from: MerchantLocation, to: MerchantLocation): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLatitude = toRadians(to.latitude - from.latitude);
  const deltaLongitude = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(deltaLongitude / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(a));
}

function openAt(world: World, merchant: MerchantFacts, moment: AssistantMoment | undefined) {
  const weekMinute = resolveOpenAtWeekMinute({
    moment,
    openNow: moment === undefined,
    now: world.now,
    timeZone: BUSINESS_TZ,
  });
  if (weekMinute === undefined) return true;
  return isOpenNow(merchant.hours, {
    dayOfWeek: Math.floor(weekMinute / MINUTES_PER_DAY),
    minutes: weekMinute % MINUTES_PER_DAY,
  });
}

const hasAny = (text: string, keywords: readonly string[] | undefined) =>
  keywords === undefined || keywords.some((keyword) => text.includes(normalizeForEval(keyword)));

function isPersonal(
  customer: CustomerFacts,
  merchantId: string,
  personal: HardSpec['personal'],
): boolean {
  if (personal === undefined) return true;
  if (personal === 'with_stamps') return customer.stampMerchantIds.has(merchantId);
  if (personal === 'expiring_stamps') return customer.expiringStampMerchantIds.has(merchantId);
  return customer.favoriteIds.has(merchantId) || customer.stampMerchantIds.has(merchantId);
}

function merchantPasses(
  world: World,
  merchant: MerchantFacts,
  hard: HardSpec,
  exclude: ExcludeSpec | undefined,
  userLocation: MerchantLocation | undefined,
): boolean {
  const wantsOpen = hard.openNow === true || hard.at !== undefined;
  return (
    isPersonal(world.customer, merchant.id, hard.personal) &&
    (hard.types === undefined || hard.types.includes(merchant.type)) &&
    !(exclude?.types ?? []).includes(merchant.type) &&
    hasAny(merchant.nameNormalized, hard.merchantNameKeywords) &&
    (hard.priceRanges === undefined || hard.priceRanges.includes(merchant.priceRange)) &&
    (hard.services ?? []).every((service) => merchant.services.includes(service)) &&
    (hard.paymentMethods ?? []).every((method) => merchant.paymentMethods.includes(method)) &&
    (!wantsOpen || openAt(world, merchant, hard.at)) &&
    (hard.minScore === undefined ||
      (merchant.averageScore !== null && merchant.averageScore >= hard.minScore)) &&
    (hard.aspect === undefined || (merchant.aspects[hard.aspect.name] ?? -1) >= hard.aspect.min) &&
    (hard.withinMeters === undefined ||
      (userLocation !== undefined &&
        distanceMeters(userLocation, merchant.location) <= hard.withinMeters)) &&
    (hard.hasReward === undefined || merchant.hasReward === hard.hasReward) &&
    (hard.rewardMaxStamps === undefined ||
      (merchant.cheapestRewardStamps !== null &&
        merchant.cheapestRewardStamps <= hard.rewardMaxStamps)) &&
    (hard.isNew === undefined || merchant.isNew === hard.isNew) &&
    (hard.reviewTag === undefined ||
      (merchant.tagShare[hard.reviewTag.value] ?? 0) >= hard.reviewTag.minShare) &&
    (hard.occasion === undefined ||
      (merchant.occasionShare[hard.occasion.value] ?? 0) >= hard.occasion.minShare) &&
    (hard.mealTime === undefined ||
      (merchant.mealTimeShare[hard.mealTime.value] ?? 0) >= hard.mealTime.minShare) &&
    (hard.serviceMode === undefined ||
      (merchant.serviceModeShare[hard.serviceMode.value] ?? 0) >= hard.serviceMode.minShare) &&
    (hard.wait === undefined ||
      (Object.keys(merchant.waitShare).length > 0 &&
        hard.wait.within.reduce((total, tier) => total + (merchant.waitShare[tier] ?? 0), 0) >=
          hard.wait.minShare)) &&
    (hard.maxSpendPerPersonCents === undefined ||
      (merchant.medianSpendPerPersonCents !== null &&
        merchant.medianSpendPerPersonCents <= hard.maxSpendPerPersonCents)) &&
    (hard.wouldReturnShare === undefined ||
      (merchant.wouldReturnShare !== null && merchant.wouldReturnShare >= hard.wouldReturnShare)) &&
    (hard.minRecentReviews === undefined || merchant.recentReviews >= hard.minRecentReviews) &&
    (hard.nearPlace === undefined ||
      distanceMeters(hard.nearPlace.location, merchant.location) <= hard.nearPlace.radiusMeters)
  );
}

function dishPasses(dish: DishFacts, hard: HardSpec, exclude: ExcludeSpec | undefined): boolean {
  return (
    hasAny(dish.nameAndCategory, hard.dishKeywords) &&
    hasAny(dish.nameAndCategory, hard.categoryKeywords) &&
    (hard.dietary ?? []).every((tag) => dish.tags.includes(tag)) &&
    (hard.minPriceCents === undefined || dish.priceCents >= hard.minPriceCents) &&
    (hard.maxPriceCents === undefined || dish.priceCents <= hard.maxPriceCents) &&
    !(exclude?.dishKeywords ?? []).some((keyword) =>
      dish.nameAndCategory.includes(normalizeForEval(keyword)),
    ) &&
    !(exclude?.dietary ?? []).some((tag) => dish.tags.includes(tag))
  );
}

/** Lo que el oráculo necesita de una pregunta para calcular las respuestas posibles. */
export type OracleSpec = {
  hard: HardSpec;
  exclude?: ExcludeSpec | undefined;
  rank?: RankSpec | undefined;
  userLocation?: MerchantLocation | undefined;
};

/** Platos y comercios que cumplen lo duro de la pregunta, y los primeros según el orden pedido. */
export function acceptable(world: World, spec: OracleSpec): Acceptable {
  const { hard, exclude, rank, userLocation } = spec;
  const merchants = [...world.merchants.values()].filter((merchant) =>
    merchantPasses(world, merchant, hard, exclude, userLocation),
  );
  const merchantIds = new Set(merchants.map((merchant) => merchant.id));

  if (hard.target === 'merchant') {
    // Con palabras de plato, el comercio tiene que vender alguno que las cumpla.
    const sellers =
      hard.dishKeywords === undefined && hard.categoryKeywords === undefined
        ? merchants
        : merchants.filter((merchant) =>
            world.dishes.some(
              (dish) => dish.merchantId === merchant.id && dishPasses(dish, hard, exclude),
            ),
          );
    return {
      merchantIds: new Set(sellers.map((merchant) => merchant.id)),
      dishIds: new Set(),
      ideal: idealMerchants(sellers, rank, userLocation),
    };
  }

  const dishes = world.dishes.filter(
    (dish) => merchantIds.has(dish.merchantId) && dishPasses(dish, hard, exclude),
  );
  return {
    merchantIds: new Set(dishes.map((dish) => dish.merchantId)),
    dishIds: new Set(dishes.map((dish) => dish.id)),
    ideal: idealDishes(world, dishes, rank, userLocation),
  };
}

const byId = <T extends { id: string }>(first: T, second: T) => first.id.localeCompare(second.id);

function idealDishes(
  world: World,
  dishes: readonly DishFacts[],
  rank: RankSpec | undefined,
  userLocation: MerchantLocation | undefined,
): string[] {
  if (rank === undefined) return [];
  const distance = (dish: DishFacts) => {
    const merchant = world.merchants.get(dish.merchantId);
    return userLocation && merchant
      ? distanceMeters(userLocation, merchant.location)
      : Number.POSITIVE_INFINITY;
  };
  const sorted = dishes.toSorted((first, second) => {
    switch (rank.by) {
      case 'price_asc':
        return first.priceCents - second.priceCents || byId(first, second);
      case 'price_desc':
        return second.priceCents - first.priceCents || byId(first, second);
      case 'score':
        return second.adjustedScore - first.adjustedScore || byId(first, second);
      case 'distance':
        return distance(first) - distance(second) || byId(first, second);
    }
  });
  return sorted.slice(0, rank.n ?? DEFAULT_IDEAL_SIZE).map((dish) => dish.id);
}

function idealMerchants(
  merchants: readonly MerchantFacts[],
  rank: RankSpec | undefined,
  userLocation: MerchantLocation | undefined,
): string[] {
  if (rank === undefined) return [];
  const distance = (merchant: MerchantFacts) =>
    userLocation ? distanceMeters(userLocation, merchant.location) : Number.POSITIVE_INFINITY;
  const sorted = merchants.toSorted((first, second) => {
    switch (rank.by) {
      case 'price_asc':
        return first.priceRange - second.priceRange || byId(first, second);
      case 'price_desc':
        return second.priceRange - first.priceRange || byId(first, second);
      case 'score':
        return second.adjustedScore - first.adjustedScore || byId(first, second);
      case 'distance':
        return distance(first) - distance(second) || byId(first, second);
    }
  });
  return sorted.slice(0, rank.n ?? DEFAULT_IDEAL_SIZE).map((merchant) => merchant.id);
}
