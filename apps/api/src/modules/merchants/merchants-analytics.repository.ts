import { and, eq, sql, type SQL } from 'drizzle-orm';
import type {
  MerchantAnalyticsQuery,
  MerchantOkrMetricKey,
  ReviewTag,
  VisitMethod,
} from '@cartio/shared';
import type { Db } from '../../db/client.ts';
import {
  merchantOkrTargets,
  merchants,
  openingHours,
  stampPrograms,
} from '../../db/schema/index.ts';
import type { AnalyticsDateRange } from './merchants-analytics.rules.ts';
import { lockOwnedMerchant } from './merchants.repository.ts';

export type MerchantAnalyticsFilters = Pick<
  MerchantAnalyticsQuery,
  | 'method'
  | 'dayOfWeek'
  | 'staffId'
  | 'customerSegment'
  | 'mealTime'
  | 'serviceMode'
  | 'occasion'
  | 'waitTime'
  | 'categoryId'
>;

type PgTx = Parameters<Parameters<Db['transaction']>[0]>[0];

function buildCustomerSegmentSql(
  customerIdExpr: SQL,
  merchantId: string,
  range: AnalyticsDateRange,
  segment: MerchantAnalyticsFilters['customerSegment'],
): SQL | null {
  if (segment === 'all') return null;
  const firstVisitSubquery = sql`(
    SELECT MIN(fv.business_date)
    FROM visits fv
    WHERE fv.customer_id = ${customerIdExpr}
      AND fv.merchant_id = ${merchantId}
      AND fv.voided = false
  )`;
  if (segment === 'new') {
    return sql`${firstVisitSubquery} BETWEEN ${range.from}::date AND ${range.to}::date`;
  }
  return sql`${firstVisitSubquery} < ${range.from}::date`;
}

function buildVisitFilterSql(
  merchantId: string,
  range: AnalyticsDateRange,
  filters: MerchantAnalyticsFilters,
): SQL {
  const parts: SQL[] = [
    sql`v.merchant_id = ${merchantId}`,
    sql`v.voided = false`,
    sql`v.business_date >= ${range.from}::date`,
    sql`v.business_date <= ${range.to}::date`,
  ];

  if (filters.method) {
    parts.push(sql`v.method = ${filters.method}`);
  }
  if (filters.dayOfWeek !== undefined) {
    parts.push(sql`EXTRACT(DOW FROM v.business_date::date)::int = ${filters.dayOfWeek}`);
  }
  if (filters.staffId) {
    parts.push(sql`v.staff_id = ${filters.staffId}`);
  }
  const segSql = buildCustomerSegmentSql(
    sql`v.customer_id`,
    merchantId,
    range,
    filters.customerSegment,
  );
  if (segSql) parts.push(segSql);

  const hasReviewFilter = Boolean(
    filters.mealTime ||
    filters.serviceMode ||
    filters.occasion ||
    filters.waitTime ||
    filters.categoryId,
  );
  if (hasReviewFilter) {
    const revParts: SQL[] = [
      sql`r.visit_id = v.id`,
      sql`r.status = 'published'`,
      sql`r.deleted_at IS NULL`,
    ];
    if (filters.mealTime) revParts.push(sql`r.meal_time = ${filters.mealTime}`);
    if (filters.serviceMode) revParts.push(sql`r.service_mode = ${filters.serviceMode}`);
    if (filters.occasion) revParts.push(sql`r.occasion = ${filters.occasion}`);
    if (filters.waitTime) revParts.push(sql`r.wait_time = ${filters.waitTime}`);
    if (filters.categoryId) {
      revParts.push(sql`EXISTS (
        SELECT 1
        FROM review_menu_items rmi
        JOIN menu_items mi ON mi.id = rmi.menu_item_id AND mi.merchant_id = rmi.merchant_id
        WHERE rmi.review_id = r.id AND mi.category_id = ${filters.categoryId}
      )`);
    }
    parts.push(sql`EXISTS (SELECT 1 FROM reviews r WHERE ${sql.join(revParts, sql` AND `)})`);
  }

  return sql.join(parts, sql` AND `);
}

function buildVoidedVisitFilterSql(
  merchantId: string,
  range: AnalyticsDateRange,
  filters: MerchantAnalyticsFilters,
): SQL {
  const parts: SQL[] = [
    sql`v.merchant_id = ${merchantId}`,
    sql`v.business_date >= ${range.from}::date`,
    sql`v.business_date <= ${range.to}::date`,
  ];
  if (filters.method) parts.push(sql`v.method = ${filters.method}`);
  if (filters.dayOfWeek !== undefined) {
    parts.push(sql`EXTRACT(DOW FROM v.business_date::date)::int = ${filters.dayOfWeek}`);
  }
  if (filters.staffId) parts.push(sql`v.staff_id = ${filters.staffId}`);
  const segSql = buildCustomerSegmentSql(
    sql`v.customer_id`,
    merchantId,
    range,
    filters.customerSegment,
  );
  if (segSql) parts.push(segSql);
  return sql.join(parts, sql` AND `);
}

function buildReviewFilterSql(
  merchantId: string,
  range: AnalyticsDateRange,
  filters: MerchantAnalyticsFilters,
  timeZone: string,
): SQL {
  const windowStart = sql`${range.from}::timestamp AT TIME ZONE ${timeZone}`;
  const windowEndExclusive = sql`${range.nextDayAfterTo}::timestamp AT TIME ZONE ${timeZone}`;

  const parts: SQL[] = [
    sql`r.merchant_id = ${merchantId}`,
    sql`r.status = 'published'`,
    sql`r.deleted_at IS NULL`,
    sql`r.created_at >= ${windowStart}`,
    sql`r.created_at < ${windowEndExclusive}`,
  ];

  if (filters.dayOfWeek !== undefined) {
    parts.push(
      sql`EXTRACT(DOW FROM (r.created_at AT TIME ZONE ${timeZone}))::int = ${filters.dayOfWeek}`,
    );
  }
  if (filters.mealTime) parts.push(sql`r.meal_time = ${filters.mealTime}`);
  if (filters.serviceMode) parts.push(sql`r.service_mode = ${filters.serviceMode}`);
  if (filters.occasion) parts.push(sql`r.occasion = ${filters.occasion}`);
  if (filters.waitTime) parts.push(sql`r.wait_time = ${filters.waitTime}`);
  if (filters.categoryId) {
    parts.push(sql`EXISTS (
      SELECT 1
      FROM review_menu_items rmi
      JOIN menu_items mi ON mi.id = rmi.menu_item_id AND mi.merchant_id = rmi.merchant_id
      WHERE rmi.review_id = r.id AND mi.category_id = ${filters.categoryId}
    )`);
  }
  if (filters.method || filters.staffId || filters.customerSegment !== 'all') {
    const visitSub: SQL[] = [sql`v.id = r.visit_id`];
    if (filters.method) visitSub.push(sql`v.method = ${filters.method}`);
    if (filters.staffId) visitSub.push(sql`v.staff_id = ${filters.staffId}`);
    const segSql = buildCustomerSegmentSql(
      sql`v.customer_id`,
      merchantId,
      range,
      filters.customerSegment,
    );
    if (segSql) visitSub.push(segSql);
    parts.push(sql`EXISTS (SELECT 1 FROM visits v WHERE ${sql.join(visitSub, sql` AND `)})`);
  }

  return sql.join(parts, sql` AND `);
}

function buildRedemptionFilterSql(
  merchantId: string,
  dateColumn: 'delivered_at' | 'created_at',
  range: AnalyticsDateRange,
  filters: MerchantAnalyticsFilters,
  timeZone: string,
): SQL {
  const windowStart = sql`${range.from}::timestamp AT TIME ZONE ${timeZone}`;
  const windowEndExclusive = sql`${range.nextDayAfterTo}::timestamp AT TIME ZONE ${timeZone}`;
  const tsCol = dateColumn === 'delivered_at' ? sql`red.delivered_at` : sql`red.created_at`;

  const parts: SQL[] = [
    sql`red.merchant_id = ${merchantId}`,
    sql`${tsCol} >= ${windowStart}`,
    sql`${tsCol} < ${windowEndExclusive}`,
  ];

  if (filters.dayOfWeek !== undefined) {
    parts.push(
      sql`EXTRACT(DOW FROM (${tsCol} AT TIME ZONE ${timeZone}))::int = ${filters.dayOfWeek}`,
    );
  }
  if (filters.staffId && dateColumn === 'delivered_at') {
    parts.push(sql`red.delivered_by = ${filters.staffId}`);
  }
  const segSql = buildCustomerSegmentSql(
    sql`red.customer_id`,
    merchantId,
    range,
    filters.customerSegment,
  );
  if (segSql) parts.push(segSql);

  return sql.join(parts, sql` AND `);
}

function buildStampIssuedFilterSql(
  merchantId: string,
  range: AnalyticsDateRange,
  filters: MerchantAnalyticsFilters,
  timeZone: string,
): SQL {
  const windowStart = sql`${range.from}::timestamp AT TIME ZONE ${timeZone}`;
  const windowEndExclusive = sql`${range.nextDayAfterTo}::timestamp AT TIME ZONE ${timeZone}`;

  const parts: SQL[] = [
    sql`s.merchant_id = ${merchantId}`,
    sql`s.voided_at IS NULL`,
    sql`s.created_at >= ${windowStart}`,
    sql`s.created_at < ${windowEndExclusive}`,
  ];

  if (filters.dayOfWeek !== undefined) {
    parts.push(
      sql`EXTRACT(DOW FROM (s.created_at AT TIME ZONE ${timeZone}))::int = ${filters.dayOfWeek}`,
    );
  }
  const segSql = buildCustomerSegmentSql(
    sql`s.customer_id`,
    merchantId,
    range,
    filters.customerSegment,
  );
  if (segSql) parts.push(segSql);
  if (filters.method || filters.staffId) {
    const visitSub: SQL[] = [sql`v.id = s.visit_id`, sql`v.voided = false`];
    if (filters.method) visitSub.push(sql`v.method = ${filters.method}`);
    if (filters.staffId) visitSub.push(sql`v.staff_id = ${filters.staffId}`);
    parts.push(sql`EXISTS (SELECT 1 FROM visits v WHERE ${sql.join(visitSub, sql` AND `)})`);
  }

  return sql.join(parts, sql` AND `);
}

async function queryOverviewPeriodSnapshot(
  tx: PgTx,
  merchantId: string,
  range: AnalyticsDateRange,
  filters: MerchantAnalyticsFilters,
  timeZone: string,
  nowTs: string,
) {
  const visitWhere = buildVisitFilterSql(merchantId, range, filters);
  const voidedWhere = buildVoidedVisitFilterSql(merchantId, range, filters);
  const reviewWhere = buildReviewFilterSql(merchantId, range, filters, timeZone);
  const deliveredWhere = buildRedemptionFilterSql(
    merchantId,
    'delivered_at',
    range,
    filters,
    timeZone,
  );
  const requestedWhere = buildRedemptionFilterSql(
    merchantId,
    'created_at',
    range,
    filters,
    timeZone,
  );
  const stampIssuedWhere = buildStampIssuedFilterSql(merchantId, range, filters, timeZone);

  const windowStart = sql`${range.from}::timestamp AT TIME ZONE ${timeZone}`;
  const windowEndExclusive = sql`${range.nextDayAfterTo}::timestamp AT TIME ZONE ${timeZone}`;

  const dailyVisitsRes = await tx.execute<{ date: string; count: number }>(sql`
    SELECT v.business_date::text AS date, COUNT(*)::int AS count
    FROM visits v
    WHERE ${visitWhere}
    GROUP BY v.business_date
    ORDER BY v.business_date ASC
  `);

  const customerSummaryRes = await tx.execute<{
    unique_customers: number;
    new_customers: number;
    returning_customers: number;
  }>(sql`
    WITH first_visit AS (
      SELECT customer_id, MIN(business_date) AS first_date
      FROM visits
      WHERE merchant_id = ${merchantId} AND voided = false
      GROUP BY customer_id
    ),
    period_customers AS (
      SELECT DISTINCT v.customer_id
      FROM visits v
      WHERE ${visitWhere}
    )
    SELECT
      COUNT(*)::int AS unique_customers,
      COUNT(*) FILTER (
        WHERE fv.first_date >= ${range.from}::date AND fv.first_date <= ${range.to}::date
      )::int AS new_customers,
      COUNT(*) FILTER (WHERE fv.first_date < ${range.from}::date)::int AS returning_customers
    FROM period_customers pc
    JOIN first_visit fv ON fv.customer_id = pc.customer_id
  `);

  const dailyRedemptionsRes = await tx.execute<{ date: string; count: number }>(sql`
    SELECT
      to_char(red.delivered_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS date,
      COUNT(*)::int AS count
    FROM redemptions red
    WHERE ${deliveredWhere} AND red.status = 'delivered'
    GROUP BY 1
    ORDER BY 1 ASC
  `);

  const redemptionRatesRes = await tx.execute<{
    requested: number;
    expired: number;
  }>(sql`
    SELECT
      COUNT(*)::int AS requested,
      -- RN-07: los canjes vencen sin proceso en segundo plano al superar expires_at.
      COUNT(*) FILTER (
        WHERE red.status = 'expired'
          OR (red.status = 'pending' AND red.expires_at <= ${nowTs}::timestamptz)
      )::int AS expired
    FROM redemptions red
    WHERE ${requestedWhere}
  `);

  const dailyReviewsRes = await tx.execute<{ date: string; count: number }>(sql`
    SELECT
      to_char(r.created_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS date,
      COUNT(*)::int AS count
    FROM reviews r
    WHERE ${reviewWhere}
    GROUP BY 1
    ORDER BY 1 ASC
  `);

  const reviewMetricsRes = await tx.execute<{
    review_count: number;
    score_sum: number;
    would_return_sample: number;
    would_return_true: number;
    low_rating_count: number;
    replied_count: number;
  }>(sql`
    SELECT
      COUNT(*)::int AS review_count,
      COALESCE(SUM(r.overall), 0)::int AS score_sum,
      COUNT(r.would_return)::int AS would_return_sample,
      COUNT(*) FILTER (WHERE r.would_return = true)::int AS would_return_true,
      COUNT(*) FILTER (WHERE r.overall <= 2)::int AS low_rating_count,
      COUNT(rr.review_id)::int AS replied_count
    FROM reviews r
    LEFT JOIN review_replies rr ON rr.review_id = r.id
    WHERE ${reviewWhere}
  `);

  const reviewConversionRes = await tx.execute<{ reviewed_visits: number }>(sql`
    SELECT COUNT(DISTINCT v.id)::int AS reviewed_visits
    FROM visits v
    JOIN reviews r ON r.visit_id = v.id AND r.status = 'published' AND r.deleted_at IS NULL
    WHERE ${visitWhere}
  `);

  const voidedRes = await tx.execute<{ total_all: number; voided_count: number }>(sql`
    SELECT
      COUNT(*)::int AS total_all,
      COUNT(*) FILTER (WHERE v.voided = true)::int AS voided_count
    FROM visits v
    WHERE ${voidedWhere}
  `);

  const favoritesRes = await tx.execute<{ new_favorites: number }>(sql`
    SELECT COUNT(*)::int AS new_favorites
    FROM favorites f
    WHERE f.merchant_id = ${merchantId}
      AND f.created_at >= ${windowStart}
      AND f.created_at < ${windowEndExclusive}
  `);

  const stampsRes = await tx.execute<{ issued: number; redeemed: number }>(sql`
    SELECT
      (
        SELECT COUNT(*)::int
        FROM stamps s
        WHERE ${stampIssuedWhere}
      ) AS issued,
      (
        SELECT COUNT(*)::int
        FROM stamps s
        JOIN redemptions red ON red.id = s.redemption_id
        WHERE ${deliveredWhere} AND red.status = 'delivered'
      ) AS redeemed
  `);

  const custRow = customerSummaryRes.rows[0];
  const revRow = reviewMetricsRes.rows[0];
  const redRateRow = redemptionRatesRes.rows[0];
  const voidRow = voidedRes.rows[0];
  const stampRow = stampsRes.rows[0];

  const redemptionsDelivered = dailyRedemptionsRes.rows.reduce((sum, r) => sum + r.count, 0);

  return {
    dailyVisits: dailyVisitsRes.rows,
    dailyRedemptions: dailyRedemptionsRes.rows,
    dailyReviews: dailyReviewsRes.rows,
    visitsTotal: dailyVisitsRes.rows.reduce((sum, r) => sum + r.count, 0),
    uniqueCustomers: custRow?.unique_customers ?? 0,
    newCustomers: custRow?.new_customers ?? 0,
    returningCustomers: custRow?.returning_customers ?? 0,
    redemptionsDelivered,
    redemptionsRequested: redRateRow?.requested ?? 0,
    redemptionsExpired: redRateRow?.expired ?? 0,
    reviewCount: revRow?.review_count ?? 0,
    scoreSum: revRow?.score_sum ?? 0,
    wouldReturnSample: revRow?.would_return_sample ?? 0,
    wouldReturnTrue: revRow?.would_return_true ?? 0,
    lowRatingCount: revRow?.low_rating_count ?? 0,
    repliedCount: revRow?.replied_count ?? 0,
    reviewedVisits: reviewConversionRes.rows[0]?.reviewed_visits ?? 0,
    totalVisitsIncludingVoided: voidRow?.total_all ?? 0,
    voidedVisits: voidRow?.voided_count ?? 0,
    newFavorites: favoritesRes.rows[0]?.new_favorites ?? 0,
    stampsIssued: stampRow?.issued ?? 0,
    stampsRedeemed: stampRow?.redeemed ?? 0,
  };
}

export function createMerchantAnalyticsRepository(db: Db) {
  async function runReadOnlyTx<T>(
    merchantId: string,
    fn: (tx: PgTx, merchant: { id: string; scoreSum: number; reviewCount: number }) => Promise<T>,
  ): Promise<T | undefined> {
    return db.transaction(
      async (tx) => {
        await tx.execute(sql`SET LOCAL statement_timeout = '5s'`);
        const [merchant] = await tx
          .select({
            id: merchants.id,
            scoreSum: merchants.scoreSum,
            reviewCount: merchants.reviewCount,
          })
          .from(merchants)
          .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)));
        if (!merchant) return undefined;
        return fn(tx, merchant);
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }

  return {
    async getOverviewData(
      merchantId: string,
      period: AnalyticsDateRange,
      previousPeriod: AnalyticsDateRange | null,
      filters: MerchantAnalyticsFilters,
      timeZone: string,
      nowInstant: Date,
    ) {
      return runReadOnlyTx(merchantId, async (tx, merchant) => {
        const nowTs = nowInstant.toISOString();
        const in30dTs = new Date(nowInstant.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

        const current = await queryOverviewPeriodSnapshot(
          tx,
          merchantId,
          period,
          filters,
          timeZone,
          nowTs,
        );
        const previous = previousPeriod
          ? await queryOverviewPeriodSnapshot(
              tx,
              merchantId,
              previousPeriod,
              filters,
              timeZone,
              nowTs,
            )
          : null;

        const totalsRes = await tx.execute<{ total_favorites: number }>(sql`
          SELECT COUNT(*)::int AS total_favorites
          FROM favorites
          WHERE merchant_id = ${merchantId}
        `);
        const expiringRes = await tx.execute<{ expiring_30d: number }>(sql`
          SELECT COUNT(*)::int AS expiring_30d
          FROM stamps
          WHERE merchant_id = ${merchantId}
            AND redemption_id IS NULL
            AND voided_at IS NULL
            AND expires_at > ${nowTs}::timestamptz
            AND expires_at <= ${in30dTs}::timestamptz
        `);
        const savedTargets = await tx
          .select({
            metricKey: merchantOkrTargets.metricKey,
            targetValue: merchantOkrTargets.targetValue,
            periodKind: merchantOkrTargets.periodKind,
            updatedAt: merchantOkrTargets.updatedAt,
          })
          .from(merchantOkrTargets)
          .where(eq(merchantOkrTargets.merchantId, merchantId));

        return {
          cumulativeScoreSum: merchant.scoreSum,
          cumulativeReviewCount: merchant.reviewCount,
          totalFavorites: totalsRes.rows[0]?.total_favorites ?? 0,
          stampsExpiring30d: expiringRes.rows[0]?.expiring_30d ?? 0,
          savedTargets,
          current,
          previous,
        };
      });
    },

    async getOperationsData(
      merchantId: string,
      period: AnalyticsDateRange,
      filters: MerchantAnalyticsFilters,
      timeZone: string,
    ) {
      return runReadOnlyTx(merchantId, async (tx) => {
        const visitWhere = buildVisitFilterSql(merchantId, period, filters);
        const voidedWhere = buildVoidedVisitFilterSql(merchantId, period, filters);
        const deliveredWhere = buildRedemptionFilterSql(
          merchantId,
          'delivered_at',
          period,
          filters,
          timeZone,
        );

        const hoursRows = await tx
          .select({
            dayOfWeek: openingHours.dayOfWeek,
            opensAt: openingHours.opensAt,
            closesAt: openingHours.closesAt,
          })
          .from(openingHours)
          .where(eq(openingHours.merchantId, merchantId));
        const heatmapRes = await tx.execute<{
          day_of_week: number;
          hour: number;
          visits: number;
        }>(sql`
          SELECT
            EXTRACT(DOW FROM (v.created_at AT TIME ZONE ${timeZone}))::int AS day_of_week,
            EXTRACT(HOUR FROM (v.created_at AT TIME ZONE ${timeZone}))::int AS hour,
            COUNT(*)::int AS visits
          FROM visits v
          WHERE ${visitWhere}
          GROUP BY 1, 2
        `);
        const methodRes = await tx.execute<{ method: VisitMethod; count: number }>(sql`
          SELECT v.method, COUNT(*)::int AS count
          FROM visits v
          WHERE ${visitWhere}
          GROUP BY v.method
        `);
        const staffVisitsRes = await tx.execute<{
          staff_id: string;
          staff_name: string;
          deactivated_at: Date | null;
          visits_confirmed: number;
        }>(sql`
          SELECT
            v.staff_id,
            u.name AS staff_name,
            u.deactivated_at,
            COUNT(*)::int AS visits_confirmed
          FROM visits v
          JOIN users u ON u.id = v.staff_id
          WHERE ${visitWhere}
          GROUP BY v.staff_id, u.name, u.deactivated_at
        `);
        const staffRedemptionsRes = await tx.execute<{
          staff_id: string;
          staff_name: string;
          deactivated_at: Date | null;
          redemptions_delivered: number;
        }>(sql`
          SELECT
            red.delivered_by AS staff_id,
            u.name AS staff_name,
            u.deactivated_at,
            COUNT(*)::int AS redemptions_delivered
          FROM redemptions red
          JOIN users u ON u.id = red.delivered_by
          WHERE ${deliveredWhere} AND red.status = 'delivered'
          GROUP BY red.delivered_by, u.name, u.deactivated_at
        `);
        const voidedRes = await tx.execute<{ total_all: number; voided_count: number }>(sql`
          SELECT
            COUNT(*)::int AS total_all,
            COUNT(*) FILTER (WHERE v.voided = true)::int AS voided_count
          FROM visits v
          WHERE ${voidedWhere}
        `);
        const reasonsRes = await tx.execute<{ reason: string; count: number }>(sql`
          SELECT
            COALESCE(NULLIF(btrim(v.void_reason), ''), 'Sin motivo especificado') AS reason,
            COUNT(*)::int AS count
          FROM visits v
          WHERE ${voidedWhere}
            AND v.voided = true
          GROUP BY 1
          ORDER BY count DESC, reason ASC
          LIMIT 5
        `);

        return {
          openingHours: hoursRows,
          heatmapCounts: heatmapRes.rows.map((r) => ({
            dayOfWeek: r.day_of_week,
            hour: r.hour,
            visits: r.visits,
          })),
          methodCounts: methodRes.rows,
          staffVisits: staffVisitsRes.rows,
          staffRedemptions: staffRedemptionsRes.rows,
          voidedTotalAll: voidedRes.rows[0]?.total_all ?? 0,
          voidedCount: voidedRes.rows[0]?.voided_count ?? 0,
          voidReasons: reasonsRes.rows,
        };
      });
    },

    async getCustomersData(
      merchantId: string,
      period: AnalyticsDateRange,
      filters: MerchantAnalyticsFilters,
      timeZone: string,
      nowInstant: Date,
    ) {
      return runReadOnlyTx(merchantId, async (tx) => {
        const visitWhere = buildVisitFilterSql(merchantId, period, filters);
        const windowEndExclusive = sql`${period.nextDayAfterTo}::timestamp AT TIME ZONE ${timeZone}`;
        const nowTs = nowInstant.toISOString();

        // Privacidad estricta: no consulta users.name ni users.email.
        const periodVisitsPerCustomerRes = await tx.execute<{
          customer_id: string;
          visits_in_period: number;
          is_new: boolean;
        }>(sql`
          WITH first_visit AS (
            SELECT customer_id, MIN(business_date) AS first_date
            FROM visits
            WHERE merchant_id = ${merchantId} AND voided = false
            GROUP BY customer_id
          )
          SELECT
            v.customer_id,
            COUNT(*)::int AS visits_in_period,
            (fv.first_date >= ${period.from}::date AND fv.first_date <= ${period.to}::date) AS is_new
          FROM visits v
          JOIN first_visit fv ON fv.customer_id = v.customer_id
          WHERE ${visitWhere}
          GROUP BY v.customer_id, fv.first_date
        `);
        const rfmPoolRes = await tx.execute<{
          total_visits: number;
          last_visit_date: string;
        }>(sql`
          SELECT
            COUNT(*)::int AS total_visits,
            MAX(v.business_date)::text AS last_visit_date
          FROM visits v
          WHERE v.merchant_id = ${merchantId}
            AND v.voided = false
            AND v.business_date <= ${period.to}::date
          GROUP BY v.customer_id
        `);
        const topCustomersRes = await tx.execute<{
          visits_in_period: number;
          total_visits: number;
          redemptions_delivered: number;
          active_stamps: number;
          avg_spend_cents: number | null;
          last_visit_date: string;
        }>(sql`
          WITH period_counts AS (
            SELECT v.customer_id, COUNT(*)::int AS visits_in_period
            FROM visits v
            WHERE ${visitWhere}
            GROUP BY v.customer_id
          ),
          all_time_visits AS (
            SELECT
              customer_id,
              COUNT(*)::int AS total_visits,
              MAX(business_date)::text AS last_visit_date
            FROM visits
            WHERE merchant_id = ${merchantId}
              AND voided = false
              AND business_date <= ${period.to}::date
            GROUP BY customer_id
          ),
          red_counts AS (
            SELECT customer_id, COUNT(*)::int AS redemptions_delivered
            FROM redemptions
            WHERE merchant_id = ${merchantId}
              AND status = 'delivered'
              AND delivered_at < ${windowEndExclusive}
            GROUP BY customer_id
          ),
          stamp_counts AS (
            SELECT customer_id, COUNT(*)::int AS active_stamps
            FROM stamps
            WHERE merchant_id = ${merchantId}
              AND redemption_id IS NULL
              AND voided_at IS NULL
              AND expires_at > ${nowTs}::timestamptz
            GROUP BY customer_id
          ),
          spend_avg AS (
            SELECT
              customer_id,
              ROUND(AVG(spend_per_person_cents))::int AS avg_spend_cents
            FROM reviews
            WHERE merchant_id = ${merchantId}
              AND status = 'published'
              AND deleted_at IS NULL
              AND spend_per_person_cents IS NOT NULL
              AND created_at < ${windowEndExclusive}
            GROUP BY customer_id
          )
          SELECT
            pc.visits_in_period,
            atv.total_visits,
            COALESCE(rc.redemptions_delivered, 0)::int AS redemptions_delivered,
            COALESCE(sc.active_stamps, 0)::int AS active_stamps,
            sa.avg_spend_cents,
            atv.last_visit_date
          FROM period_counts pc
          JOIN all_time_visits atv ON atv.customer_id = pc.customer_id
          LEFT JOIN red_counts rc ON rc.customer_id = pc.customer_id
          LEFT JOIN stamp_counts sc ON sc.customer_id = pc.customer_id
          LEFT JOIN spend_avg sa ON sa.customer_id = pc.customer_id
          ORDER BY
            pc.visits_in_period DESC,
            atv.total_visits DESC,
            COALESCE(rc.redemptions_delivered, 0) DESC,
            atv.last_visit_date DESC
          LIMIT 25
        `);
        const cohortsRes = await tx.execute<{
          cohort_month: string;
          month_offset: number;
          retained_customers: number;
        }>(sql`
          WITH first_month AS (
            SELECT
              customer_id,
              date_trunc('month', MIN(business_date)::timestamp)::date AS cohort_date
            FROM visits
            WHERE merchant_id = ${merchantId}
              AND voided = false
              AND business_date <= ${period.to}::date
            GROUP BY customer_id
          ),
          recent_cohorts AS (
            SELECT DISTINCT cohort_date
            FROM first_month
            ORDER BY cohort_date DESC
            LIMIT 6
          ),
          activity AS (
            SELECT DISTINCT
              v.customer_id,
              date_trunc('month', v.business_date::timestamp)::date AS active_month
            FROM visits v
            WHERE v.merchant_id = ${merchantId}
              AND v.voided = false
              AND v.business_date <= ${period.to}::date
          )
          SELECT
            to_char(fm.cohort_date, 'YYYY-MM') AS cohort_month,
            (
              (EXTRACT(YEAR FROM a.active_month)::int - EXTRACT(YEAR FROM fm.cohort_date)::int) * 12
              + (EXTRACT(MONTH FROM a.active_month)::int - EXTRACT(MONTH FROM fm.cohort_date)::int)
            )::int AS month_offset,
            COUNT(DISTINCT fm.customer_id)::int AS retained_customers
          FROM first_month fm
          JOIN recent_cohorts rc ON rc.cohort_date = fm.cohort_date
          JOIN activity a ON a.customer_id = fm.customer_id AND a.active_month >= fm.cohort_date
          GROUP BY 1, 2
          HAVING (
            (EXTRACT(YEAR FROM a.active_month)::int - EXTRACT(YEAR FROM fm.cohort_date)::int) * 12
            + (EXTRACT(MONTH FROM a.active_month)::int - EXTRACT(MONTH FROM fm.cohort_date)::int)
          ) BETWEEN 0 AND 11
          ORDER BY cohort_month ASC, month_offset ASC
        `);

        return {
          periodCustomers: periodVisitsPerCustomerRes.rows,
          rfmPool: rfmPoolRes.rows,
          topCustomers: topCustomersRes.rows,
          cohorts: cohortsRes.rows,
        };
      });
    },

    async getLoyaltyData(
      merchantId: string,
      period: AnalyticsDateRange,
      filters: MerchantAnalyticsFilters,
      timeZone: string,
      nowInstant: Date,
    ) {
      return runReadOnlyTx(merchantId, async (tx) => {
        const windowStart = sql`${period.from}::timestamp AT TIME ZONE ${timeZone}`;
        const windowEndExclusive = sql`${period.nextDayAfterTo}::timestamp AT TIME ZONE ${timeZone}`;
        const nowTs = nowInstant.toISOString();
        const in30dTs = new Date(nowInstant.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

        const requestedWhere = buildRedemptionFilterSql(
          merchantId,
          'created_at',
          period,
          filters,
          timeZone,
        );
        const deliveredWhere = buildRedemptionFilterSql(
          merchantId,
          'delivered_at',
          period,
          filters,
          timeZone,
        );
        const stampIssuedWhere = buildStampIssuedFilterSql(merchantId, period, filters, timeZone);

        const programRows = await tx
          .select({ expirationDays: stampPrograms.expirationDays })
          .from(stampPrograms)
          .where(eq(stampPrograms.merchantId, merchantId));
        const stampStatsRes = await tx.execute<{
          issued_in_period: number;
          redeemed_in_period: number;
          expired_in_period: number;
          voided_in_period: number;
          active_balance: number;
          expiring_in_30d: number;
        }>(sql`
          SELECT
            (
              SELECT COUNT(*)::int
              FROM stamps s
              WHERE ${stampIssuedWhere}
            ) AS issued_in_period,
            (
              SELECT COUNT(*)::int
              FROM stamps s
              JOIN redemptions red ON red.id = s.redemption_id
              WHERE ${deliveredWhere} AND red.status = 'delivered'
            ) AS redeemed_in_period,
            (
              SELECT COUNT(*)::int
              FROM stamps s
              WHERE s.merchant_id = ${merchantId}
                AND s.redemption_id IS NULL
                AND s.voided_at IS NULL
                AND s.expires_at >= ${windowStart}
                AND s.expires_at < ${windowEndExclusive}
                AND s.expires_at <= ${nowTs}::timestamptz
            ) AS expired_in_period,
            (
              SELECT COUNT(*)::int
              FROM stamps s
              WHERE s.merchant_id = ${merchantId}
                AND s.voided_at IS NOT NULL
                AND s.voided_at >= ${windowStart}
                AND s.voided_at < ${windowEndExclusive}
            ) AS voided_in_period,
            (
              SELECT COUNT(*)::int
              FROM stamps s
              WHERE s.merchant_id = ${merchantId}
                AND s.redemption_id IS NULL
                AND s.voided_at IS NULL
                AND s.expires_at > ${nowTs}::timestamptz
            ) AS active_balance,
            (
              SELECT COUNT(*)::int
              FROM stamps s
              WHERE s.merchant_id = ${merchantId}
                AND s.redemption_id IS NULL
                AND s.voided_at IS NULL
                AND s.expires_at > ${nowTs}::timestamptz
                AND s.expires_at <= ${in30dTs}::timestamptz
            ) AS expiring_in_30d
        `);
        const funnelRes = await tx.execute<{
          requested: number;
          delivered: number;
          expired: number;
          cancelled: number;
          median_delivery_minutes: number | null;
        }>(sql`
          SELECT
            COUNT(*)::int AS requested,
            COUNT(*) FILTER (WHERE red.status = 'delivered')::int AS delivered,
            -- RN-07: los canjes vencen sin proceso en segundo plano al superar expires_at.
            COUNT(*) FILTER (
              WHERE red.status = 'expired'
                OR (red.status = 'pending' AND red.expires_at <= ${nowTs}::timestamptz)
            )::int AS expired,
            COUNT(*) FILTER (WHERE red.status = 'cancelled')::int AS cancelled,
            (
              percentile_cont(0.5) WITHIN GROUP (
                ORDER BY EXTRACT(EPOCH FROM (red.delivered_at - red.created_at)) / 60.0
              ) FILTER (WHERE red.status = 'delivered' AND red.delivered_at IS NOT NULL)
            )::double precision AS median_delivery_minutes
          FROM redemptions red
          WHERE ${requestedWhere}
        `);
        const rewardsRes = await tx.execute<{
          reward_id: string;
          reward_name: string;
          menu_item_name: string;
          stamp_cost: number;
          active: boolean;
          delivered_count: number;
          price_cents: number;
        }>(sql`
          SELECT
            rw.id AS reward_id,
            rw.name AS reward_name,
            mi.name AS menu_item_name,
            rw.stamp_cost::int AS stamp_cost,
            rw.active,
            COUNT(red.id)::int AS delivered_count,
            mi.price_cents::int AS price_cents
          FROM rewards rw
          JOIN menu_items mi ON mi.id = rw.menu_item_id AND mi.merchant_id = rw.merchant_id
          LEFT JOIN redemptions red
            ON red.reward_id = rw.id
            AND red.status = 'delivered'
            AND ${deliveredWhere}
          WHERE rw.merchant_id = ${merchantId}
          GROUP BY rw.id, rw.name, mi.name, rw.stamp_cost, rw.active, mi.price_cents
          ORDER BY delivered_count DESC, rw.active DESC, rw.name ASC
        `);

        return {
          expirationDays: programRows[0]?.expirationDays ?? 180,
          stamps: stampStatsRes.rows[0],
          funnel: funnelRes.rows[0],
          rewards: rewardsRes.rows,
        };
      });
    },

    async getDiagnosisData(
      merchantId: string,
      period: AnalyticsDateRange,
      filters: MerchantAnalyticsFilters,
      timeZone: string,
      redactionVersion: number,
    ) {
      return runReadOnlyTx(merchantId, async (tx) => {
        const reviewWhere = buildReviewFilterSql(merchantId, period, filters, timeZone);
        const categoryFilterSql = filters.categoryId
          ? sql`AND mi.category_id = ${filters.categoryId}`
          : sql``;

        const summaryRes = await tx.execute<{
          review_count: number;
          overall_avg: number | null;
          would_return_sample: number;
          would_return_true: number;
          food_avg: number | null;
          food_count: number;
          service_avg: number | null;
          service_count: number;
          ambience_avg: number | null;
          ambience_count: number;
          cleanliness_avg: number | null;
          cleanliness_count: number;
          value_avg: number | null;
          value_count: number;
        }>(sql`
          SELECT
            COUNT(*)::int AS review_count,
            AVG(r.overall)::double precision AS overall_avg,
            COUNT(r.would_return)::int AS would_return_sample,
            COUNT(*) FILTER (WHERE r.would_return = true)::int AS would_return_true,
            AVG(r.food)::double precision AS food_avg,
            COUNT(r.food)::int AS food_count,
            AVG(r.service)::double precision AS service_avg,
            COUNT(r.service)::int AS service_count,
            AVG(r.ambience)::double precision AS ambience_avg,
            COUNT(r.ambience)::int AS ambience_count,
            AVG(r.cleanliness)::double precision AS cleanliness_avg,
            COUNT(r.cleanliness)::int AS cleanliness_count,
            AVG(r.value_for_money)::double precision AS value_avg,
            COUNT(r.value_for_money)::int AS value_count
          FROM reviews r
          WHERE ${reviewWhere}
        `);
        const scoreDistRes = await tx.execute<{ score: number; count: number }>(sql`
          SELECT r.overall::int AS score, COUNT(*)::int AS count
          FROM reviews r
          WHERE ${reviewWhere}
          GROUP BY r.overall
        `);
        const waitTimeRes = await tx.execute<{
          wait_time: string;
          count: number;
          avg_overall: number | null;
          would_return_sample: number;
          would_return_true: number;
        }>(sql`
          SELECT
            r.wait_time::text AS wait_time,
            COUNT(*)::int AS count,
            AVG(r.overall)::double precision AS avg_overall,
            COUNT(r.would_return)::int AS would_return_sample,
            COUNT(*) FILTER (WHERE r.would_return = true)::int AS would_return_true
          FROM reviews r
          WHERE ${reviewWhere} AND r.wait_time IS NOT NULL
          GROUP BY r.wait_time
        `);
        const mealTimeRes = await tx.execute<{
          key: string;
          count: number;
          avg_overall: number | null;
        }>(sql`
          SELECT
            r.meal_time::text AS key,
            COUNT(*)::int AS count,
            AVG(r.overall)::double precision AS avg_overall
          FROM reviews r
          WHERE ${reviewWhere} AND r.meal_time IS NOT NULL
          GROUP BY r.meal_time
          ORDER BY count DESC
        `);
        const serviceModeRes = await tx.execute<{
          key: string;
          count: number;
          avg_overall: number | null;
        }>(sql`
          SELECT
            r.service_mode::text AS key,
            COUNT(*)::int AS count,
            AVG(r.overall)::double precision AS avg_overall
          FROM reviews r
          WHERE ${reviewWhere} AND r.service_mode IS NOT NULL
          GROUP BY r.service_mode
          ORDER BY count DESC
        `);
        const occasionRes = await tx.execute<{
          key: string;
          count: number;
          avg_overall: number | null;
        }>(sql`
          SELECT
            r.occasion::text AS key,
            COUNT(*)::int AS count,
            AVG(r.overall)::double precision AS avg_overall
          FROM reviews r
          WHERE ${reviewWhere} AND r.occasion IS NOT NULL
          GROUP BY r.occasion
          ORDER BY count DESC
        `);
        const spendRes = await tx.execute<{
          sample_size: number;
          p25_cents: number | null;
          median_cents: number | null;
          p75_cents: number | null;
          avg_cents: number | null;
        }>(sql`
          SELECT
            COUNT(r.spend_per_person_cents)::int AS sample_size,
            ROUND(percentile_cont(0.25) WITHIN GROUP (ORDER BY r.spend_per_person_cents))::int AS p25_cents,
            ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY r.spend_per_person_cents))::int AS median_cents,
            ROUND(percentile_cont(0.75) WITHIN GROUP (ORDER BY r.spend_per_person_cents))::int AS p75_cents,
            ROUND(AVG(r.spend_per_person_cents))::int AS avg_cents
          FROM reviews r
          WHERE ${reviewWhere} AND r.spend_per_person_cents IS NOT NULL
        `);
        const tagsRes = await tx.execute<{
          tag: ReviewTag;
          count: number;
          avg_overall: number | null;
        }>(sql`
          SELECT
            tag,
            COUNT(*)::int AS count,
            AVG(r.overall)::double precision AS avg_overall
          FROM reviews r
          CROSS JOIN LATERAL unnest(r.tags) AS tag
          WHERE ${reviewWhere}
          GROUP BY tag
          ORDER BY count DESC, avg_overall DESC
          LIMIT 10
        `);
        const menuItemsRes = await tx.execute<{
          menu_item_id: string;
          name: string;
          category_name: string;
          review_count: number;
          avg_score: number;
          recommend_count: number;
          is_archived: boolean;
        }>(sql`
          SELECT
            mi.id AS menu_item_id,
            mi.name,
            mc.name AS category_name,
            COUNT(*)::int AS review_count,
            AVG(rmi.score)::double precision AS avg_score,
            COUNT(*) FILTER (WHERE rmi.recommends = true)::int AS recommend_count,
            (mi.archived_at IS NOT NULL) AS is_archived
          FROM review_menu_items rmi
          JOIN reviews r ON r.id = rmi.review_id
          JOIN menu_items mi ON mi.id = rmi.menu_item_id AND mi.merchant_id = rmi.merchant_id
          JOIN menu_categories mc ON mc.id = mi.category_id AND mc.merchant_id = mi.merchant_id
          WHERE ${reviewWhere}
            AND rmi.menu_item_id IS NOT NULL
            ${categoryFilterSql}
          GROUP BY mi.id, mi.name, mc.name, mi.archived_at
        `);
        // RN-42: nombres personalizados solo si están anonimizados con la versión vigente.
        const customMentionsRes = await tx.execute<{
          name_redacted: string;
          count: number;
          avg_score: number;
        }>(sql`
          SELECT
            rmi.custom_name_redacted AS name_redacted,
            COUNT(*)::int AS count,
            AVG(rmi.score)::double precision AS avg_score
          FROM review_menu_items rmi
          JOIN reviews r ON r.id = rmi.review_id
          WHERE ${reviewWhere}
            AND rmi.menu_item_id IS NULL
            AND r.redaction_version = ${redactionVersion}
            AND rmi.custom_name_redacted IS NOT NULL
          GROUP BY rmi.custom_name_redacted
          ORDER BY count DESC, avg_score DESC
          LIMIT 10
        `);
        const repliesRes = await tx.execute<{
          published_reviews: number;
          replied_count: number;
          median_reply_hours: number | null;
        }>(sql`
          SELECT
            COUNT(*)::int AS published_reviews,
            COUNT(rr.review_id)::int AS replied_count,
            (
              percentile_cont(0.5) WITHIN GROUP (
                ORDER BY EXTRACT(EPOCH FROM (rr.created_at - r.created_at)) / 3600.0
              ) FILTER (WHERE rr.review_id IS NOT NULL)
            )::double precision AS median_reply_hours
          FROM reviews r
          LEFT JOIN review_replies rr ON rr.review_id = r.id
          WHERE ${reviewWhere}
        `);

        return {
          summary: summaryRes.rows[0],
          scoreDistribution: scoreDistRes.rows,
          waitTimeImpact: waitTimeRes.rows,
          byMealTime: mealTimeRes.rows,
          byServiceMode: serviceModeRes.rows,
          byOccasion: occasionRes.rows,
          spendDistribution: spendRes.rows[0],
          topTags: tagsRes.rows,
          menuItems: menuItemsRes.rows,
          customMenuItemMentions: customMentionsRes.rows,
          ownerReplies: repliesRes.rows[0],
        };
      });
    },

    async getGoals(merchantId: string) {
      return runReadOnlyTx(merchantId, async (tx) => {
        const rows = await tx
          .select({
            metricKey: merchantOkrTargets.metricKey,
            targetValue: merchantOkrTargets.targetValue,
            periodKind: merchantOkrTargets.periodKind,
            updatedAt: merchantOkrTargets.updatedAt,
          })
          .from(merchantOkrTargets)
          .where(eq(merchantOkrTargets.merchantId, merchantId));
        return rows;
      });
    },

    async upsertGoals(
      merchantId: string,
      userId: string,
      targets: readonly {
        metricKey: MerchantOkrMetricKey;
        targetValue: number;
        periodKind: 'monthly' | 'quarterly';
      }[],
    ) {
      return db.transaction(async (tx) => {
        // RN-20, RN-22, RN-24, RN-27: revalida y bloquea usuario, comercio y membresía owner en la misma tx.
        const owned = await lockOwnedMerchant(tx, userId, merchantId);
        if (!owned) return undefined;

        const ordered = [...targets].sort((a, b) => a.metricKey.localeCompare(b.metricKey));
        await tx
          .insert(merchantOkrTargets)
          .values(
            ordered.map((target) => ({
              merchantId,
              metricKey: target.metricKey,
              targetValue: target.targetValue,
              periodKind: target.periodKind,
              updatedBy: userId,
            })),
          )
          .onConflictDoUpdate({
            target: [merchantOkrTargets.merchantId, merchantOkrTargets.metricKey],
            set: {
              targetValue: sql`excluded.target_value`,
              periodKind: sql`excluded.period_kind`,
              updatedBy: sql`excluded.updated_by`,
              updatedAt: sql`now()`,
            },
          });

        const allRows = await tx
          .select({
            metricKey: merchantOkrTargets.metricKey,
            targetValue: merchantOkrTargets.targetValue,
            periodKind: merchantOkrTargets.periodKind,
            updatedAt: merchantOkrTargets.updatedAt,
          })
          .from(merchantOkrTargets)
          .where(eq(merchantOkrTargets.merchantId, merchantId));

        return allRows;
      });
    },
  };
}

export type MerchantAnalyticsRepository = ReturnType<typeof createMerchantAnalyticsRepository>;
