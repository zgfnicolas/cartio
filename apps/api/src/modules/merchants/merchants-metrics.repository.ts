import { and, eq, gte, isNull, lt, lte, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants, redemptions, reviews, visits } from '../../db/schema/index.ts';
import type { BusinessDateWindow } from './merchants-metrics.rules.ts';

export function createMerchantMetricsRepository(db: Db) {
  return {
    async getMetricsSnapshot(merchantId: string, window: BusinessDateWindow, timeZone: string) {
      // RN-40: límites exactos de la ventana en la zona horaria del negocio, aptos para índices.
      const windowStart = sql`${window.from}::timestamp AT TIME ZONE ${timeZone}`;
      const windowEndExclusive = sql`${window.nextDayAfterTo}::timestamp AT TIME ZONE ${timeZone}`;

      // Una sola conexión y snapshot MVCC consistente entre acumulado y período (RN-14, RN-24).
      return db.transaction(
        async (tx) => {
          // RN-24: un comercio desactivado no expone métricas; corta temprano sin consultar el resto.
          const [merchant] = await tx
            .select({
              scoreSum: merchants.scoreSum,
              reviewCount: merchants.reviewCount,
            })
            .from(merchants)
            .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)));
          if (!merchant) return undefined;

          // HU-19, RN-25: visitas por día de negocio sin contar las anuladas.
          const dailyVisits = await tx
            .select({
              date: visits.businessDate,
              count: sql<number>`count(*)::int`,
            })
            .from(visits)
            .where(
              and(
                eq(visits.merchantId, merchantId),
                eq(visits.voided, false),
                gte(visits.businessDate, window.from),
                lte(visits.businessDate, window.to),
              ),
            )
            .groupBy(visits.businessDate);

          // HU-19, RN-07: solo canjes entregados en la ventana en hora de negocio.
          const [redemptionRow] = await tx
            .select({
              deliveredCount: sql<number>`count(*)::int`,
            })
            .from(redemptions)
            .where(
              and(
                eq(redemptions.merchantId, merchantId),
                eq(redemptions.status, 'delivered'),
                gte(redemptions.deliveredAt, windowStart),
                lt(redemptions.deliveredAt, windowEndExclusive),
              ),
            );

          // HU-19, RN-13, RN-16: solo reseñas publicadas y no borradas creadas en la ventana.
          const [reviewRow] = await tx
            .select({
              periodReviewCount: sql<number>`count(*)::int`,
              periodScoreSum: sql<number>`coalesce(sum(${reviews.overall}), 0)::int`,
            })
            .from(reviews)
            .where(
              and(
                eq(reviews.merchantId, merchantId),
                eq(reviews.status, 'published'),
                isNull(reviews.deletedAt),
                gte(reviews.createdAt, windowStart),
                lt(reviews.createdAt, windowEndExclusive),
              ),
            );

          return {
            dailyVisits,
            deliveredCount: redemptionRow?.deliveredCount ?? 0,
            periodReviewCount: reviewRow?.periodReviewCount ?? 0,
            periodScoreSum: reviewRow?.periodScoreSum ?? 0,
            cumulativeScoreSum: merchant.scoreSum,
            cumulativeReviewCount: merchant.reviewCount,
          };
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      );
    },
  };
}

export type MerchantMetricsRepository = ReturnType<typeof createMerchantMetricsRepository>;
