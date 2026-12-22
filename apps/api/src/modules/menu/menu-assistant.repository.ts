import type { MerchantLocation } from '@cartio/shared';
import { ADJUSTED_SCORE_PRIOR_WEIGHT } from '@cartio/shared';
import {
  and,
  arrayContains,
  cosineDistance,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { normalizeSearchText } from '../../lib/search-text.ts';
import { anyWordTsQuery, TRIGRAM_MIN_SIMILARITY, trigramSimilarity } from '../../db/text-search.ts';
import { menuCategories, menuItems, merchants } from '../../db/schema/index.ts';

export type MenuAssistantSearchFilters = {
  embedding?: number[];
  /** Texto de la consulta ya normalizado (`normalizeSearchText`): va a la búsqueda por palabras y a los trigramas. */
  text: string;
  /** Consulta expandida con sinónimos para el canal léxico `search_tsv` (#332). */
  lexicalText?: string;
  maxPriceCents?: number;
  minPriceCents?: number;
  /** Solo platos de estos comercios (ya filtrados por tipo, horario, servicios…). */
  merchantIds?: readonly string[];
  /** Categoría pedida ("postres"), normalizada: coincide por palabras o por trigramas. */
  category?: string;
  categories?: readonly string[];
  dietaryTags?: readonly string[];
  excludeDietaryTags?: readonly string[];
  excludeCategories?: readonly string[];
  excludeTerms?: readonly string[];
  location?: MerchantLocation;
  near?: boolean;
  radiusMeters: number;
  candidateLimit: number;
};

export type MenuAssistantCandidate = {
  menuItemId: string;
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  categoryName?: string;
  name: string;
  description: string | null;
  priceCents: number;
  tags?: string[];
  scoreSum: number;
  reviewCount: number;
  adjustedScore: number;
  /** `null` si el plato todavía no tiene embedding (entra igual por palabras). */
  cosineDistance: number | null;
  distanceMeters?: number;
};

/** Los tres rankings de la búsqueda, cada uno ordenado por su propio criterio. */
export type MenuAssistantCandidateRankings = {
  semantic: MenuAssistantCandidate[];
  lexical: MenuAssistantCandidate[];
  fuzzy: MenuAssistantCandidate[];
};

export type MenuAssistantMenuItem = {
  menuItemId: string;
  categoryName: string;
  name: string;
  description: string | null;
  priceCents: number;
  tags: string[];
  scoreSum: number;
  reviewCount: number;
  adjustedScore: number;
};

// Peso de una coincidencia en la categoría frente a una en el nombre del plato (#276).
const CATEGORY_WEIGHT = 0.3;
const CATEGORY_WEIGHT_TRIGRAM = 0.9;

const productAverage = sql`(
  SELECT COALESCE(SUM(mi.score_sum)::float8 / NULLIF(SUM(mi.review_count), 0), 0)
  FROM menu_items AS mi
)`;

const adjustedProductScore = sql<number>`(
  (${menuItems.scoreSum} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int * ${productAverage})
  / (${menuItems.reviewCount} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int)
)::float8`;

export function createMenuAssistantRepository(db: Pick<Db, 'select'>) {
  return {
    // Tres rankings sobre el mismo conjunto visible (comercio activo, plato no archivado y
    // disponible): por significado (pgvector), por palabras (texto completo en español) y por
    // trigramas (faltas de ortografía). El servicio los fusiona (menu-assistant.rules.ts).
    async findAvailableCandidates(
      filters: MenuAssistantSearchFilters,
    ): Promise<MenuAssistantCandidateRankings> {
      const conditions: SQL[] = [
        eq(merchants.active, true),
        isNull(menuItems.archivedAt),
        eq(menuItems.available, true),
      ];
      if (filters.maxPriceCents !== undefined) {
        conditions.push(lte(menuItems.priceCents, filters.maxPriceCents));
      }

      if (filters.minPriceCents !== undefined) {
        conditions.push(gte(menuItems.priceCents, filters.minPriceCents));
      }
      if (filters.merchantIds) {
        // Sin comercios elegibles no hay platos: inArray vacío no es válido en SQL.
        conditions.push(
          filters.merchantIds.length > 0
            ? inArray(menuItems.merchantId, [...filters.merchantIds])
            : sql`false`,
        );
      }
      if (filters.category) {
        conditions.push(
          sql`(${menuCategories.searchTsv} @@ ${anyWordTsQuery(filters.category)} OR ${gte(trigramSimilarity(filters.category, sql`${menuCategories.name}`), TRIGRAM_MIN_SIMILARITY)})`,
        );
      }
      if (filters.categories?.length) {
        const categoryConditions = filters.categories
          .map((cat) => normalizeSearchText(cat))
          .filter((cat) => cat.length > 0)
          .map(
            (cat) =>
              sql`(${menuCategories.searchTsv} @@ ${anyWordTsQuery(cat)} OR ${gte(trigramSimilarity(cat, sql`${menuCategories.name}`), TRIGRAM_MIN_SIMILARITY)})`,
          );
        const categoryOr = or(...categoryConditions);
        if (categoryOr) conditions.push(categoryOr);
      }
      if (filters.dietaryTags?.length) {
        conditions.push(arrayContains(menuItems.tags, [...filters.dietaryTags]));
      }
      if (filters.excludeDietaryTags?.length) {
        for (const tag of filters.excludeDietaryTags) {
          conditions.push(sql`NOT (${tag} = ANY(${menuItems.tags}))`);
        }
      }
      if (filters.excludeCategories?.length) {
        for (const category of filters.excludeCategories) {
          const normalized = normalizeSearchText(category);
          if (normalized.length > 0) {
            conditions.push(
              sql`NOT (${menuCategories.searchTsv} @@ ${anyWordTsQuery(normalized)} OR ${gte(trigramSimilarity(normalized, sql`${menuCategories.name}`), TRIGRAM_MIN_SIMILARITY)})`,
            );
          }
        }
      }
      if (filters.excludeTerms?.length) {
        for (const term of filters.excludeTerms) {
          const normalized = normalizeSearchText(term);
          if (normalized.length > 0) {
            conditions.push(
              sql`strpos(f_unaccent(lower(${menuItems.name} || ' ' || COALESCE(${menuItems.description}, ''))), ${normalized}) = 0`,
            );
          }
        }
      }

      const origin = filters.location
        ? sql`ST_SetSRID(
            ST_MakePoint(${filters.location.longitude}, ${filters.location.latitude}),
            4326
          )::geography`
        : undefined;
      if (origin && (filters.near ?? true)) {
        conditions.push(
          sql`ST_DWithin((${merchants.location}::geography), ${origin}, ${filters.radiusMeters})`,
        );
      }

      const distance = filters.embedding
        ? cosineDistance(menuItems.embedding, filters.embedding)
        : undefined;
      const columns = {
        menuItemId: menuItems.id,
        merchantId: merchants.id,
        merchantSlug: merchants.slug,
        merchantName: merchants.name,
        categoryName: menuCategories.name,
        name: menuItems.name,
        description: menuItems.description,
        priceCents: menuItems.priceCents,
        tags: menuItems.tags,
        scoreSum: menuItems.scoreSum,
        reviewCount: menuItems.reviewCount,
        adjustedScore: adjustedProductScore.mapWith(Number),
        // NULL <=> vector da NULL: el plato sin embedding no tiene distancia.
        cosineDistance: distance
          ? distance.mapWith((value: unknown) => (value === null ? null : Number(value)))
          : sql<number | null>`NULL::float8`,
        ...(origin && {
          distanceMeters: sql<number>`
            round(ST_Distance((${merchants.location}::geography), ${origin}))::int
          `.mapWith(Number),
        }),
      };
      const search = (where: SQL[]) =>
        db
          .select(columns)
          .from(menuItems)
          .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
          .innerJoin(menuCategories, eq(menuCategories.id, menuItems.categoryId))
          .where(and(...conditions, ...where));

      const lexicalText = filters.lexicalText ?? filters.text;
      const hasLexical = lexicalText.length > 0;
      const hasFuzzy = filters.text.length > 0;
      const tsQuery = anyWordTsQuery(lexicalText);
      // El plato también se encuentra por su categoría (#276: "hamburgesa" → categoría
      // "Hamburguesas"), pero una coincidencia en el nombre vale más que una en la categoría.
      const textRank = sql`(
        ts_rank_cd(${menuItems.searchTsv}, ${tsQuery})
        + ${CATEGORY_WEIGHT}::float8 * ts_rank_cd(${menuCategories.searchTsv}, ${tsQuery})
      )`;
      const similarity = sql<number>`GREATEST(
        ${trigramSimilarity(filters.text, sql`${menuItems.name}`)},
        ${CATEGORY_WEIGHT_TRIGRAM}::float8 * ${trigramSimilarity(filters.text, sql`${menuCategories.name}`)}
      )`;

      if (!distance && !hasLexical && !hasFuzzy) {
        const lexical = await search([])
          .orderBy(desc(adjustedProductScore), menuItems.id)
          .limit(filters.candidateLimit);
        return { semantic: [], lexical, fuzzy: [] };
      }

      const [semantic, lexical, fuzzy] = await Promise.all([
        distance
          ? search([isNotNull(menuItems.embedding)])
              .orderBy(distance, desc(adjustedProductScore), menuItems.id)
              .limit(filters.candidateLimit)
          : Promise.resolve([]),
        hasLexical
          ? search([
              sql`(${menuItems.searchTsv} @@ ${tsQuery} OR ${menuCategories.searchTsv} @@ ${tsQuery})`,
            ])
              .orderBy(desc(textRank), desc(adjustedProductScore), menuItems.id)
              .limit(filters.candidateLimit)
          : Promise.resolve([]),
        hasFuzzy
          ? search([gte(similarity, TRIGRAM_MIN_SIMILARITY)])
              .orderBy(desc(similarity), desc(adjustedProductScore), menuItems.id)
              .limit(filters.candidateLimit)
          : Promise.resolve([]),
      ]);

      return { semantic, lexical, fuzzy };
    },

    // Platos del contexto de la conversación (#278): solo los que siguen visibles (RN-30).
    async findAvailableByIds(menuItemIds: readonly string[]) {
      if (menuItemIds.length === 0) return [];
      return db
        .select({
          menuItemId: menuItems.id,
          merchantId: menuItems.merchantId,
          name: menuItems.name,
        })
        .from(menuItems)
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        .where(
          and(
            inArray(menuItems.id, [...menuItemIds]),
            eq(merchants.active, true),
            isNull(menuItems.archivedAt),
            eq(menuItems.available, true),
          ),
        );
    },

    async findAvailableByMerchant(
      merchantId: string,
      limit: number,
      category?: string,
      dietaryTags?: readonly string[],
    ): Promise<MenuAssistantMenuItem[]> {
      const normalizedCategory = category ? normalizeSearchText(category) : '';
      const conditions: SQL[] = [
        eq(merchants.id, merchantId),
        eq(merchants.active, true),
        isNull(menuItems.archivedAt),
        eq(menuItems.available, true),
      ];
      if (normalizedCategory.length > 0) {
        conditions.push(
          sql`(${menuCategories.searchTsv} @@ ${anyWordTsQuery(normalizedCategory)} OR ${gte(trigramSimilarity(normalizedCategory, sql`${menuCategories.name}`), TRIGRAM_MIN_SIMILARITY)})`,
        );
      }
      if (dietaryTags?.length) {
        conditions.push(arrayContains(menuItems.tags, [...dietaryTags]));
      }
      return db
        .select({
          menuItemId: menuItems.id,
          categoryName: menuCategories.name,
          name: menuItems.name,
          description: menuItems.description,
          priceCents: menuItems.priceCents,
          tags: menuItems.tags,
          scoreSum: menuItems.scoreSum,
          reviewCount: menuItems.reviewCount,
          adjustedScore: adjustedProductScore.mapWith(Number),
        })
        .from(menuItems)
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        .innerJoin(menuCategories, eq(menuCategories.id, menuItems.categoryId))
        .where(and(...conditions))
        .orderBy(menuCategories.sortOrder, menuItems.sortOrder, menuItems.id)
        .limit(limit);
    },
  };
}

export type MenuAssistantRepository = ReturnType<typeof createMenuAssistantRepository>;
