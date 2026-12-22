import type { MerchantLocation } from '@cartio/shared';
import { and, asc, desc, eq, gte, inArray, lt, notInArray, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants } from '../../db/schema/index.ts';
import { anyWordTsQuery, TRIGRAM_MIN_SIMILARITY, trigramSimilarity } from '../../db/text-search.ts';
import {
  buildActiveMerchantFilterConditions,
  loadOpeningHoursByMerchant,
} from './merchants-listing-filters.repository.ts';
import { adjustedScore } from './merchants-listing.repository.ts';
import { MIN_REVIEWS_FOR_SCORE } from './merchants-score.rules.ts';

export type MerchantAssistantCatalogFilters = Pick<
  MerchantAssistantSearchFilters,
  | 'type'
  | 'types'
  | 'excludeTypes'
  | 'excludeMerchantIds'
  | 'eligibleMerchantIds'
  | 'isNew'
  | 'openAtWeekMinute'
  | 'minScore'
  | 'priceRanges'
  | 'services'
  | 'paymentMethods'
  | 'location'
  | 'radiusMeters'
>;

export type MerchantAssistantSearchFilters = {
  /** Texto de la consulta ya normalizado (`normalizeSearchText`); si falta, no se busca por texto. */
  text?: string;
  /** Consulta expandida con sinónimos para el canal léxico `search_tsv` (#332). */
  lexicalText?: string;
  type?: string;
  types?: readonly string[];
  excludeTypes?: readonly string[];
  excludeMerchantIds?: readonly string[];
  /** Conjunto permitido tras cruzar con `merchant_insights`; `[]` fuerza resultado vacío. */
  eligibleMerchantIds?: readonly string[];
  isNew?: boolean;
  openAtWeekMinute?: number;
  minScore?: number;
  priceRanges?: readonly number[];
  services?: readonly string[];
  paymentMethods?: readonly string[];
  location?: MerchantLocation;
  near?: boolean;
  radiusMeters: number;
  limit: number;
  candidateLimit: number;
};

const publicSummaryColumns = {
  merchantId: merchants.id,
  slug: merchants.slug,
  name: merchants.name,
  typeSlug: merchants.typeSlug,
  description: merchants.description,
  address: merchants.address,
  priceRange: merchants.priceRange,
  services: merchants.services,
  paymentMethods: merchants.paymentMethods,
  scoreSum: merchants.scoreSum,
  reviewCount: merchants.reviewCount,
  adjustedScore: adjustedScore.mapWith(Number),
};

function appendExtraMerchantConditions(
  conditions: SQL[],
  filters: MerchantAssistantCatalogFilters,
): void {
  if (filters.types?.length) {
    conditions.push(inArray(merchants.typeSlug, [...filters.types]));
  }
  if (filters.excludeTypes?.length) {
    conditions.push(notInArray(merchants.typeSlug, [...filters.excludeTypes]));
  }
  if (filters.excludeMerchantIds?.length) {
    conditions.push(notInArray(merchants.id, [...filters.excludeMerchantIds]));
  }
  if (filters.eligibleMerchantIds !== undefined) {
    conditions.push(
      filters.eligibleMerchantIds.length > 0
        ? inArray(merchants.id, [...filters.eligibleMerchantIds])
        : sql`false`,
    );
  }
  if (filters.isNew === true) {
    conditions.push(lt(merchants.reviewCount, MIN_REVIEWS_FOR_SCORE));
  } else if (filters.isNew === false) {
    conditions.push(gte(merchants.reviewCount, MIN_REVIEWS_FOR_SCORE));
  }
}

export function createMerchantAssistantRepository(db: Db) {
  return {
    // Sin texto: los comercios por puntaje ajustado (o por cercanía), en `primary`. Con texto, dos
    // rankings: por palabras (texto completo en español, `primary`) y por trigramas del nombre
    // (faltas de ortografía, `fuzzy`); el servicio los fusiona (merchants-assistant.rules.ts).
    async searchActive(filters: MerchantAssistantSearchFilters) {
      const conditions: SQL[] = buildActiveMerchantFilterConditions(db, {
        type: filters.type,
        openAtWeekMinute: filters.openAtWeekMinute,
        minScore: filters.minScore,
        priceRanges: filters.priceRanges,
        services: filters.services,
        paymentMethods: filters.paymentMethods,
      });
      appendExtraMerchantConditions(conditions, filters);

      const origin = filters.location
        ? sql`ST_SetSRID(ST_MakePoint(${filters.location.longitude}, ${filters.location.latitude}), 4326)::geography`
        : undefined;
      const filterByRadius = origin !== undefined && (filters.near ?? true);
      const distanceKnn = filterByRadius
        ? sql`(${merchants.location}::geography) <-> ${origin}`
        : undefined;
      if (filterByRadius) {
        conditions.push(
          sql`ST_DWithin((${merchants.location}::geography), ${origin}, ${filters.radiusMeters})`,
        );
      }

      const columns = {
        ...publicSummaryColumns,
        ...(origin && {
          distanceMeters: sql<number>`
            round(ST_Distance((${merchants.location}::geography), ${origin}))::int
          `.mapWith(Number),
        }),
      };
      const search = (where: SQL[]) =>
        db
          .select(columns)
          .from(merchants)
          .where(and(...conditions, ...where));
      type Row = Awaited<ReturnType<typeof search>>[number];

      let primary: Row[];
      let fuzzy: Row[] = [];
      const lexicalText = filters.lexicalText ?? filters.text ?? '';
      const fuzzyText = filters.text ?? '';
      if (lexicalText || fuzzyText) {
        const tsQuery = anyWordTsQuery(lexicalText || fuzzyText);
        const textRank = sql`ts_rank_cd(${merchants.searchTsv}, ${tsQuery})`;
        const similarity = trigramSimilarity(fuzzyText || lexicalText, sql`${merchants.name}`);
        [primary, fuzzy] = await Promise.all([
          lexicalText
            ? search([sql`${merchants.searchTsv} @@ ${tsQuery}`])
                .orderBy(desc(textRank), sql`${adjustedScore} DESC`, asc(merchants.id))
                .limit(filters.candidateLimit)
            : Promise.resolve([]),
          fuzzyText
            ? search([gte(similarity, TRIGRAM_MIN_SIMILARITY)])
                .orderBy(desc(similarity), sql`${adjustedScore} DESC`, asc(merchants.id))
                .limit(filters.candidateLimit)
            : Promise.resolve([]),
        ]);
      } else {
        primary = distanceKnn
          ? await search([]).orderBy(distanceKnn).limit(filters.candidateLimit)
          : await search([])
              .orderBy(sql`${adjustedScore} DESC`, asc(merchants.id))
              .limit(filters.limit);
      }

      const ids = [...new Set([...primary, ...fuzzy].map((row) => row.merchantId))];
      if (ids.length === 0) return { primary: [], fuzzy: [] };

      const hoursByMerchant = await loadOpeningHoursByMerchant(db, ids);
      const withHours = (row: Row) => ({
        ...row,
        openingHours: hoursByMerchant.get(row.merchantId) ?? [],
      });
      return { primary: primary.map(withHours), fuzzy: fuzzy.map(withHours) };
    },

    // Ids de los comercios activos que cumplen los filtros del comercio (#276): el menú los usa
    // para cruzar "un plato de una parrilla abierta ahora" sin pedir cada comercio por separado.
    async findEligibleIds(filters: MerchantAssistantCatalogFilters, limit: number) {
      const conditions: SQL[] = buildActiveMerchantFilterConditions(db, {
        type: filters.type,
        openAtWeekMinute: filters.openAtWeekMinute,
        minScore: filters.minScore,
        priceRanges: filters.priceRanges,
        services: filters.services,
        paymentMethods: filters.paymentMethods,
      });
      appendExtraMerchantConditions(conditions, filters);
      if (filters.location) {
        const origin = sql`ST_SetSRID(ST_MakePoint(${filters.location.longitude}, ${filters.location.latitude}), 4326)::geography`;
        conditions.push(
          sql`ST_DWithin((${merchants.location}::geography), ${origin}, ${filters.radiusMeters})`,
        );
      }
      const rows = await db
        .select({ merchantId: merchants.id })
        .from(merchants)
        .where(and(...conditions))
        // Orden determinista: si hay más comercios que el tope, el corte no depende del plan de Postgres.
        .orderBy(asc(merchants.id))
        .limit(limit);
      return rows.map((row) => row.merchantId);
    },

    async findPublicSummariesByIds(merchantIds: readonly string[]) {
      if (merchantIds.length === 0) return [];
      const rows = await db
        .select(publicSummaryColumns)
        .from(merchants)
        .where(and(inArray(merchants.id, [...merchantIds]), eq(merchants.active, true)));
      const hoursByMerchant = await loadOpeningHoursByMerchant(db, merchantIds);
      return rows.map((row) => ({
        ...row,
        openingHours: hoursByMerchant.get(row.merchantId) ?? [],
      }));
    },

    async findPublicSummaryById(merchantId: string) {
      const [row] = await db
        .select(publicSummaryColumns)
        .from(merchants)
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)));
      if (!row) return undefined;

      const hoursByMerchant = await loadOpeningHoursByMerchant(db, [row.merchantId]);
      return { ...row, openingHours: hoursByMerchant.get(row.merchantId) ?? [] };
    },
  };
}

export type MerchantAssistantRepository = ReturnType<typeof createMerchantAssistantRepository>;
