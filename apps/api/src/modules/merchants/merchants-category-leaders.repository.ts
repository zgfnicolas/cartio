import { and, asc, eq, exists, gt, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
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
  POSITIVE_REVIEW_MIN_OVERALL,
  type CategoryLeaderCandidate,
  type StampsPodiumCandidate,
} from './merchants-category-leaders.rules.ts';

export type CategoryWithCounts = {
  slug: string;
  name: string;
  activeCount: number;
};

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
  createdAt: merchants.createdAt,
};

export function createMerchantCategoryLeadersRepository(db: Db) {
  return {
    async listCategoriesAndOpenCandidates(
      weekMinute: number,
      now: Date,
    ): Promise<{
      categories: CategoryWithCounts[];
      openCandidates: CategoryLeaderCandidate[];
      stampsPodiumCandidates: StampsPodiumCandidate[];
    }> {
      const [typeRows, activeCountRows, openRows, redeemedRows] = await Promise.all([
        db
          .select({
            slug: merchantTypes.slug,
            name: merchantTypes.name,
          })
          .from(merchantTypes)
          .orderBy(asc(merchantTypes.sortOrder), asc(merchantTypes.slug)),
        db
          .select({
            typeSlug: merchants.typeSlug,
            count: sql<number>`COUNT(*)::int`.mapWith(Number),
          })
          .from(merchants)
          .where(eq(merchants.active, true))
          .groupBy(merchants.typeSlug),
        db
          .select(merchantProjection)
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
          ),
        db
          .select(merchantProjection)
          .from(merchants)
          .where(
            and(
              eq(merchants.active, true),
              exists(
                db
                  .select({ one: sql`1` })
                  .from(stamps)
                  .where(
                    and(
                      eq(stamps.merchantId, merchants.id),
                      isNotNull(stamps.redemptionId),
                      isNull(stamps.voidedAt),
                    ),
                  ),
              ),
            ),
          ),
      ]);

      const activeByType = new Map(activeCountRows.map((row) => [row.typeSlug, row.count]));
      const categories: CategoryWithCounts[] = typeRows.map((row) => ({
        slug: row.slug,
        name: row.name,
        activeCount: activeByType.get(row.slug) ?? 0,
      }));

      const allIds = [...new Set([...openRows.map((r) => r.id), ...redeemedRows.map((r) => r.id)])];
      if (allIds.length === 0) {
        return { categories, openCandidates: [], stampsPodiumCandidates: [] };
      }

      const openIds = openRows.map((row) => row.id);
      const redeemedIds = redeemedRows.map((row) => row.id);

      const [
        hoursByMerchant,
        featuredRewardsByMerchant,
        positiveReviewRows,
        staffRows,
        activeStampRows,
        activeRedemptionRows,
        redeemedStampRows,
      ] = await Promise.all([
        loadOpeningHoursByMerchant(db, allIds),
        loadFeaturedRewardsByMerchant(db, allIds),
        db
          .select({
            merchantId: reviews.merchantId,
            count: sql<number>`COUNT(*)::int`.mapWith(Number),
          })
          .from(reviews)
          .where(
            and(
              inArray(reviews.merchantId, allIds),
              eq(reviews.status, 'published'),
              isNull(reviews.deletedAt),
              gte(reviews.overall, POSITIVE_REVIEW_MIN_OVERALL),
            ),
          )
          .groupBy(reviews.merchantId),
        openIds.length > 0
          ? db
              .select({
                merchantId: merchantMembers.merchantId,
                count: sql<number>`COUNT(*)::int`.mapWith(Number),
              })
              .from(merchantMembers)
              .where(
                and(
                  inArray(merchantMembers.merchantId, openIds),
                  eq(merchantMembers.role, 'staff'),
                ),
              )
              .groupBy(merchantMembers.merchantId)
          : Promise.resolve([]),
        openIds.length > 0
          ? db
              .select({
                merchantId: stamps.merchantId,
                count: sql<number>`COUNT(*)::int`.mapWith(Number),
              })
              .from(stamps)
              .where(
                and(
                  inArray(stamps.merchantId, openIds),
                  isNull(stamps.redemptionId),
                  isNull(stamps.voidedAt),
                  gt(stamps.expiresAt, now),
                ),
              )
              .groupBy(stamps.merchantId)
          : Promise.resolve([]),
        openIds.length > 0
          ? db
              .select({
                merchantId: redemptions.merchantId,
                count: sql<number>`COUNT(*)::int`.mapWith(Number),
              })
              .from(redemptions)
              .where(
                and(
                  inArray(redemptions.merchantId, openIds),
                  eq(redemptions.status, 'pending'),
                  gt(redemptions.expiresAt, now),
                ),
              )
              .groupBy(redemptions.merchantId)
          : Promise.resolve([]),
        redeemedIds.length > 0
          ? db
              .select({
                merchantId: stamps.merchantId,
                count: sql<number>`COUNT(*)::int`.mapWith(Number),
              })
              .from(stamps)
              .where(
                and(
                  inArray(stamps.merchantId, redeemedIds),
                  isNotNull(stamps.redemptionId),
                  isNull(stamps.voidedAt),
                ),
              )
              .groupBy(stamps.merchantId)
          : Promise.resolve([]),
      ]);

      const positiveByMerchant = new Map(positiveReviewRows.map((r) => [r.merchantId, r.count]));
      const staffByMerchant = new Map(staffRows.map((r) => [r.merchantId, r.count]));
      const stampsByMerchant = new Map(activeStampRows.map((r) => [r.merchantId, r.count]));
      const redemptionsByMerchant = new Map(
        activeRedemptionRows.map((r) => [r.merchantId, r.count]),
      );
      const redeemedByMerchant = new Map(redeemedStampRows.map((r) => [r.merchantId, r.count]));

      return {
        categories,
        openCandidates: openRows.map((row) => ({
          ...row,
          openingHours: hoursByMerchant.get(row.id) ?? [],
          featuredReward: featuredRewardsByMerchant.get(row.id) ?? null,
          positiveReviewCount: positiveByMerchant.get(row.id) ?? 0,
          staffCount: staffByMerchant.get(row.id) ?? 0,
          activeStampsCount: stampsByMerchant.get(row.id) ?? 0,
          activeRedemptionsCount: redemptionsByMerchant.get(row.id) ?? 0,
        })),
        stampsPodiumCandidates: redeemedRows.map((row) => ({
          ...row,
          openingHours: hoursByMerchant.get(row.id) ?? [],
          featuredReward: featuredRewardsByMerchant.get(row.id) ?? null,
          positiveReviewCount: positiveByMerchant.get(row.id) ?? 0,
          redeemedStampsCount: redeemedByMerchant.get(row.id) ?? 0,
        })),
      };
    },
  };
}

export type MerchantCategoryLeadersRepository = ReturnType<
  typeof createMerchantCategoryLeadersRepository
>;
