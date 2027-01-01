import { MIN_REVIEWS_FOR_SCORE } from '@cartio/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  isNotNull,
  isNull,
  lte,
  sql,
} from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  merchantMembers,
  merchantTypes,
  merchants,
  openingHours,
  redemptions,
  reviews,
  stamps,
} from '../../db/schema/index.ts';
import {
  loadFeaturedRewardsByMerchant,
  loadOpeningHoursByMerchant,
  openAt,
} from './merchants-listing-filters.repository.ts';
import {
  POSITIVE_AVERAGE_MIN_SCORE,
  POSITIVE_REVIEW_MIN_OVERALL,
  STAMPS_PODIUM_SIZE,
} from './merchants-category-leaders.rules.ts';

const merchantProjection = {
  id: merchants.id,
  slug: merchants.slug,
  name: merchants.name,
  typeSlug: merchants.typeSlug,
  address: merchants.address,
  priceRange: merchants.priceRange,
  logoPath: merchants.logoUrl,
  coverPath: merchants.coverUrl,
  scoreSum: merchants.scoreSum,
  reviewCount: merchants.reviewCount,
};

// RN-14: Puntuación en décimas, con aritmética entera y el mismo redondeo que `packages/shared`.
const scoreTenths = sql`(CASE WHEN ${merchants.reviewCount} = 0 THEN 0
  ELSE (${merchants.scoreSum} * 20 + ${merchants.reviewCount}) / (2 * ${merchants.reviewCount}) END)`;

// RN-15: 2 = promedio positivo visible; 1 = positivo con menos reseñas; 0 = el resto.
const positiveTier = sql`(CASE
  WHEN ${merchants.reviewCount} = 0 OR ${scoreTenths} < ${POSITIVE_AVERAGE_MIN_SCORE * 10}::int THEN 0
  WHEN ${merchants.reviewCount} >= ${MIN_REVIEWS_FOR_SCORE}::int THEN 2
  ELSE 1 END)`;

/** Criterios que ya trae la fila; los conteos se calculan solo para desempatar a los primeros. */
const cheapOrder = sql`${positiveTier} DESC, ${scoreTenths} DESC, ${merchants.reviewCount} DESC`;

export function createMerchantCategoryLeadersRepository(db: Db) {
  const positiveReviews = db
    .select({ total: count() })
    .from(reviews)
    .where(
      and(
        eq(reviews.merchantId, merchants.id),
        eq(reviews.status, 'published'),
        isNull(reviews.deletedAt),
        gte(reviews.overall, POSITIVE_REVIEW_MIN_OVERALL),
      ),
    );
  const staffMembers = db
    .select({ total: count() })
    .from(merchantMembers)
    .where(and(eq(merchantMembers.merchantId, merchants.id), eq(merchantMembers.role, 'staff')));
  const redeemedStamp = and(
    eq(stamps.merchantId, merchants.id),
    isNotNull(stamps.redemptionId),
    isNull(stamps.voidedAt),
  );

  async function findLeaders(weekMinute: number, now: Date) {
    const open = db
      .select({
        merchantId: sql<string>`${merchants.id}`.as('merchant_id'),
        place:
          sql<number>`RANK() OVER (PARTITION BY ${merchants.typeSlug} ORDER BY ${cheapOrder})`.as(
            'place',
          ),
        openCount: sql<number>`(COUNT(*) OVER (PARTITION BY ${merchants.typeSlug}))::int`.as(
          'open_count',
        ),
      })
      .from(merchants)
      .where(
        and(
          eq(merchants.active, true),
          exists(
            db
              .select({ one: sql`1` })
              .from(openingHours)
              .where(and(eq(openingHours.merchantId, merchants.id), openAt(weekMinute))),
          ),
        ),
      )
      .as('open_merchants');

    // RN-06 y RN-07: sellos y canjes vigentes, solo como desempate.
    const activeStamps = db
      .select({ total: count() })
      .from(stamps)
      .where(
        and(
          eq(stamps.merchantId, merchants.id),
          isNull(stamps.redemptionId),
          isNull(stamps.voidedAt),
          gt(stamps.expiresAt, now),
        ),
      );
    const pendingRedemptions = db
      .select({ total: count() })
      .from(redemptions)
      .where(
        and(
          eq(redemptions.merchantId, merchants.id),
          eq(redemptions.status, 'pending'),
          gt(redemptions.expiresAt, now),
        ),
      );

    return db
      .selectDistinctOn([merchants.typeSlug], {
        ...merchantProjection,
        openCount: open.openCount,
      })
      .from(open)
      .innerJoin(merchants, eq(merchants.id, open.merchantId))
      .where(eq(open.place, 1))
      .orderBy(
        asc(merchants.typeSlug),
        sql`(${positiveReviews}) DESC`,
        sql`(${staffMembers}) DESC`,
        sql`(${activeStamps}) DESC`,
        sql`(${pendingRedemptions}) DESC`,
        asc(merchants.createdAt),
        asc(merchants.id),
      );
  }

  async function findStampsPodium() {
    const redeemed = db
      .select({
        merchantId: sql<string>`${merchants.id}`.as('merchant_id'),
        place: sql<number>`RANK() OVER (ORDER BY ${cheapOrder})`.as('place'),
      })
      .from(merchants)
      .where(
        and(
          eq(merchants.active, true),
          exists(
            db
              .select({ one: sql`1` })
              .from(stamps)
              .where(redeemedStamp),
          ),
        ),
      )
      .as('redeemed_merchants');
    const redeemedStamps = db.select({ total: count() }).from(stamps).where(redeemedStamp);

    return db
      .select(merchantProjection)
      .from(redeemed)
      .innerJoin(merchants, eq(merchants.id, redeemed.merchantId))
      .where(lte(redeemed.place, STAMPS_PODIUM_SIZE))
      .orderBy(
        asc(redeemed.place),
        sql`(${positiveReviews}) DESC`,
        desc(sql`(${redeemedStamps})`),
        asc(merchants.createdAt),
        asc(merchants.id),
      )
      .limit(STAMPS_PODIUM_SIZE);
  }

  return {
    async listCategoriesAndWinners(weekMinute: number, now: Date) {
      const [typeRows, activeCountRows, leaderRows, podiumRows] = await Promise.all([
        db
          .select({ slug: merchantTypes.slug, name: merchantTypes.name })
          .from(merchantTypes)
          .orderBy(asc(merchantTypes.sortOrder), asc(merchantTypes.slug)),
        db
          .select({ typeSlug: merchants.typeSlug, total: count() })
          .from(merchants)
          .where(eq(merchants.active, true))
          .groupBy(merchants.typeSlug),
        findLeaders(weekMinute, now),
        findStampsPodium(),
      ]);

      // Horarios y recompensas: solo de los comercios que se van a mostrar.
      const ids = [...new Set([...leaderRows, ...podiumRows].map((row) => row.id))];
      const [hoursByMerchant, rewardsByMerchant] =
        ids.length === 0
          ? [new Map<never, never>(), new Map<never, never>()]
          : await Promise.all([
              loadOpeningHoursByMerchant(db, ids),
              loadFeaturedRewardsByMerchant(db, ids),
            ]);
      const withDetails = <Row extends { id: string }>(row: Row) => ({
        ...row,
        openingHours: hoursByMerchant.get(row.id) ?? [],
        featuredReward: rewardsByMerchant.get(row.id) ?? null,
      });

      const activeByType = new Map(activeCountRows.map((row) => [row.typeSlug, row.total]));
      return {
        categories: typeRows.map((row) => ({
          slug: row.slug,
          name: row.name,
          activeCount: activeByType.get(row.slug) ?? 0,
        })),
        leaders: leaderRows.map(withDetails),
        stampsPodium: podiumRows.map(withDetails),
      };
    },
  };
}

export type MerchantCategoryLeadersRepository = ReturnType<
  typeof createMerchantCategoryLeadersRepository
>;
