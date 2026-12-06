import {
  and,
  arrayContains,
  asc,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuItems, merchants, openingHours } from '../../db/schema/index.ts';
import type { MerchantListCursor } from './merchants-listing.rules.ts';
import type { OpeningHourRange } from './merchants-hours.rules.ts';
import { ADJUSTED_SCORE_PRIOR_WEIGHT, MIN_REVIEWS_FOR_SCORE } from './merchants-score.rules.ts';

const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

export type MerchantListFilters = {
  type?: string | undefined;
  // Minuto de la semana en hora de negocio (día × 1440 + minutos); solo si se filtra por abierto.
  openAtWeekMinute?: number | undefined;
  minScore?: number | undefined;
  priceRanges?: readonly number[] | undefined;
  tags?: readonly string[] | undefined;
  cursor?: MerchantListCursor | undefined;
  limit: number;
};

// RN-15: C de comercios, solo con la suma y la cantidad cacheadas en `merchants` (nunca productos).
// Es un texto fijo sin datos del usuario: PostgreSQL lo evalúa una sola vez por consulta.
const merchantAverage = sql`(SELECT COALESCE(SUM(m2.score_sum)::float8 / NULLIF(SUM(m2.review_count), 0), 0) FROM merchants AS m2)`;

// RN-15: (suma + m·C) / (cantidad + m), en float8 para que el cursor compare el mismo valor exacto.
const adjustedScore = sql<number>`((${merchants.scoreSum} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int * ${merchantAverage}) / (${merchants.reviewCount} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int))::float8`;

// RN-41: la misma regla que `isOpenNow`, en minutos de la semana: la franja nocturna sigue en el
// día siguiente (incluso de sábado a domingo), 00:00–00:00 son 24 h y el cierre es exclusivo.
function openAt(weekMinute: number): SQL {
  const start = sql`(${openingHours.dayOfWeek} * ${MINUTES_PER_DAY}::int + (EXTRACT(EPOCH FROM ${openingHours.opensAt}) / 60)::int)`;
  const rawEnd = sql`(${openingHours.dayOfWeek} * ${MINUTES_PER_DAY}::int + (EXTRACT(EPOCH FROM ${openingHours.closesAt}) / 60)::int)`;
  const end = sql`(CASE WHEN ${rawEnd} <= ${start} THEN ${rawEnd} + ${MINUTES_PER_DAY}::int ELSE ${rawEnd} END)`;
  const now = sql`${weekMinute}::int`;
  const nextWeek = sql`${weekMinute + MINUTES_PER_WEEK}::int`;
  return sql`((${now} >= ${start} AND ${now} < ${end}) OR (${nextWeek} >= ${start} AND ${nextWeek} < ${end}))`;
}

export function createMerchantListingRepository(db: Db) {
  return {
    async listActive(filters: MerchantListFilters) {
      const conditions: SQL[] = [eq(merchants.active, true)];
      if (filters.type !== undefined) conditions.push(eq(merchants.typeSlug, filters.type));
      if (filters.priceRanges?.length) {
        conditions.push(inArray(merchants.priceRange, [...filters.priceRanges]));
      }
      if (filters.minScore !== undefined) {
        // RN-14: la Puntuación mostrada se redondea a un decimal, así que "≥ N" equivale a
        // promedio ≥ N − 0,05; en enteros: suma·20 ≥ (N·20 − 1)·cantidad. Deja afuera a los "Nuevo".
        conditions.push(
          gte(merchants.reviewCount, MIN_REVIEWS_FOR_SCORE),
          sql`${merchants.scoreSum} * 20 >= ${Math.round(filters.minScore * 20) - 1}::int * ${merchants.reviewCount}`,
        );
      }
      if (filters.openAtWeekMinute !== undefined) {
        conditions.push(
          exists(
            db
              .select({ one: sql`1` })
              .from(openingHours)
              .where(
                and(eq(openingHours.merchantId, merchants.id), openAt(filters.openAtWeekMinute)),
              ),
          ),
        );
      }
      if (filters.tags?.length) {
        // Un mismo producto del menú (aunque esté agotado) que reúna todas las etiquetas pedidas.
        conditions.push(
          exists(
            db
              .select({ one: sql`1` })
              .from(menuItems)
              .where(
                and(
                  eq(menuItems.merchantId, merchants.id),
                  isNull(menuItems.archivedAt),
                  arrayContains(menuItems.tags, [...filters.tags]),
                ),
              ),
          ),
        );
      }
      if (filters.cursor) {
        const { adjustedScore: lastScore, id } = filters.cursor;
        conditions.push(
          sql`(${adjustedScore} < ${lastScore}::float8 OR (${adjustedScore} = ${lastScore}::float8 AND ${merchants.id} > ${id}::uuid))`,
        );
      }

      const rows = await db
        .select({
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
          adjustedScore: adjustedScore.mapWith(Number),
        })
        .from(merchants)
        .where(and(...conditions))
        .orderBy(sql`${adjustedScore} DESC`, asc(merchants.id))
        .limit(filters.limit + 1);

      if (rows.length === 0) return [];

      // Carga en lote de los horarios de la página para calcular "abierto ahora" (RN-41).
      const hoursRows = await db
        .select({
          merchantId: openingHours.merchantId,
          dayOfWeek: openingHours.dayOfWeek,
          opensAt: openingHours.opensAt,
          closesAt: openingHours.closesAt,
        })
        .from(openingHours)
        .where(
          inArray(
            openingHours.merchantId,
            rows.map((row) => row.id),
          ),
        );
      const hoursByMerchant = new Map<string, OpeningHourRange[]>();
      for (const { merchantId, ...range } of hoursRows) {
        const list = hoursByMerchant.get(merchantId);
        if (list) list.push(range);
        else hoursByMerchant.set(merchantId, [range]);
      }

      return rows.map((row) => ({ ...row, openingHours: hoursByMerchant.get(row.id) ?? [] }));
    },
  };
}

export type MerchantListingRepository = ReturnType<typeof createMerchantListingRepository>;
