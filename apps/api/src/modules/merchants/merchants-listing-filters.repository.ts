import type { MerchantFeaturedReward } from '@cartio/shared';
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
import { menuItems, merchants, openingHours, rewards } from '../../db/schema/index.ts';
import {
  anyWordTsQuery,
  TRIGRAM_MIN_SIMILARITY,
  trigramSimilarity,
  unaccentLower,
} from '../../db/text-search.ts';
import { normalizeSearchText } from '../../lib/search-text.ts';
import type { OpeningHourRange } from './merchants-hours.rules.ts';
import { MIN_REVIEWS_FOR_SCORE } from './merchants-score.rules.ts';

const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

export type MerchantCatalogFilters = {
  q?: string | undefined;
  type?: string | undefined;
  // Minuto de la semana en hora de negocio (día × 1440 + minutos); solo si se filtra por abierto.
  openAtWeekMinute?: number | undefined;
  minScore?: number | undefined;
  priceRanges?: readonly number[] | undefined;
  tags?: readonly string[] | undefined;
  // El comercio ofrece TODOS los servicios / acepta TODOS los medios de pago pedidos.
  services?: readonly string[] | undefined;
  paymentMethods?: readonly string[] | undefined;
};

// RN-41: la misma regla que `isOpenNow`, en minutos de la semana: la franja nocturna sigue en el
// día siguiente (incluso de sábado a domingo), 00:00–00:00 son 24 h y el cierre es exclusivo.
export function openAt(weekMinute: number): SQL {
  const start = sql`(${openingHours.dayOfWeek} * ${MINUTES_PER_DAY}::int + (EXTRACT(EPOCH FROM ${openingHours.opensAt}) / 60)::int)`;
  const rawEnd = sql`(${openingHours.dayOfWeek} * ${MINUTES_PER_DAY}::int + (EXTRACT(EPOCH FROM ${openingHours.closesAt}) / 60)::int)`;
  const end = sql`(CASE WHEN ${rawEnd} <= ${start} THEN ${rawEnd} + ${MINUTES_PER_DAY}::int ELSE ${rawEnd} END)`;
  const now = sql`${weekMinute}::int`;
  const nextWeek = sql`${weekMinute + MINUTES_PER_WEEK}::int`;
  return sql`((${now} >= ${start} AND ${now} < ${end}) OR (${nextWeek} >= ${start} AND ${nextWeek} < ${end}))`;
}

export function buildActiveMerchantFilterConditions(
  db: Db,
  filters: MerchantCatalogFilters,
): SQL[] {
  // RN-24: un comercio desactivado no aparece en los listados públicos.
  const conditions: SQL[] = [eq(merchants.active, true)];
  if (filters.q !== undefined) {
    const normalized = normalizeSearchText(filters.q);
    if (normalized.length === 0) {
      conditions.push(sql`false`);
    } else {
      const tsQuery = anyWordTsQuery(normalized);
      const similarity = trigramSimilarity(normalized, sql`${merchants.name}`);
      const pattern = `%${normalized.replace(/[%_\\]/g, '\\$&')}%`;
      conditions.push(
        sql`(
          ${merchants.searchTsv} @@ ${tsQuery}
          OR ${gte(similarity, TRIGRAM_MIN_SIMILARITY)}
          OR ${unaccentLower(sql`${merchants.name}`)} LIKE ${unaccentLower(pattern)} ESCAPE '\\'
          OR ${unaccentLower(sql`${merchants.address}`)} LIKE ${unaccentLower(pattern)} ESCAPE '\\'
        )`,
      );
    }
  }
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
          .where(and(eq(openingHours.merchantId, merchants.id), openAt(filters.openAtWeekMinute))),
      ),
    );
  }
  if (filters.services?.length) {
    conditions.push(arrayContains(merchants.services, [...filters.services]));
  }
  if (filters.paymentMethods?.length) {
    conditions.push(arrayContains(merchants.paymentMethods, [...filters.paymentMethods]));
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
  return conditions;
}

export async function loadOpeningHoursByMerchant(
  db: Db,
  merchantIds: readonly string[],
): Promise<Map<string, OpeningHourRange[]>> {
  const hoursByMerchant = new Map<string, OpeningHourRange[]>();
  if (merchantIds.length === 0) return hoursByMerchant;

  // Carga en lote de los horarios de la página para calcular "abierto ahora" (RN-41).
  const hoursRows = await db
    .select({
      merchantId: openingHours.merchantId,
      dayOfWeek: openingHours.dayOfWeek,
      opensAt: openingHours.opensAt,
      closesAt: openingHours.closesAt,
    })
    .from(openingHours)
    .where(inArray(openingHours.merchantId, [...merchantIds]));

  for (const { merchantId, ...range } of hoursRows) {
    const list = hoursByMerchant.get(merchantId);
    if (list) list.push(range);
    else hoursByMerchant.set(merchantId, [range]);
  }
  return hoursByMerchant;
}

export async function loadFeaturedRewardsByMerchant(
  db: Db,
  merchantIds: readonly string[],
): Promise<Map<string, MerchantFeaturedReward>> {
  const rewardsByMerchant = new Map<string, MerchantFeaturedReward>();
  if (merchantIds.length === 0) return rewardsByMerchant;

  // RN-26: recompensa activa cuyo producto del menú no está archivado, priorizando la de menor costo.
  const rewardRows = await db
    .select({
      merchantId: rewards.merchantId,
      name: rewards.name,
      stampCost: rewards.stampCost,
    })
    .from(rewards)
    .innerJoin(
      menuItems,
      and(eq(menuItems.id, rewards.menuItemId), eq(menuItems.merchantId, rewards.merchantId)),
    )
    .where(
      and(
        inArray(rewards.merchantId, [...merchantIds]),
        eq(rewards.active, true),
        isNull(menuItems.archivedAt),
      ),
    )
    .orderBy(asc(rewards.stampCost), asc(rewards.createdAt), asc(rewards.id));

  for (const { merchantId, name, stampCost } of rewardRows) {
    if (!rewardsByMerchant.has(merchantId)) {
      rewardsByMerchant.set(merchantId, { name, stampCost });
    }
  }
  return rewardsByMerchant;
}
