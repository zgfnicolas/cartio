import { and, cosineDistance, desc, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants, reviews } from '../../db/schema/index.ts';
import { REDACTION_VERSION } from '@cartio/shared';
import { anyWordTsQuery } from '../../db/text-search.ts';

export type ReviewsAssistantSearchFilters = {
  embedding?: number[];
  /** Texto de la consulta ya normalizado (`normalizeSearchText`); vacío si no hay palabras. */
  text: string;
  merchantId?: string;
  menuItemId?: string;
  /** Cuántos candidatos trae cada ranking. */
  candidateLimit: number;
};

export function createReviewsAssistantRepository(db: Db) {
  return {
    // Dos rankings sobre las reseñas visibles (RN-30: publicadas, no borradas, de comercios
    // activos): por significado (pgvector) y por palabras (texto completo en español). El servicio
    // los fusiona (reviews-assistant.rules.ts).
    async findPublishedCandidates(filters: ReviewsAssistantSearchFilters) {
      const conditions: SQL[] = [
        eq(reviews.status, 'published'),
        isNull(reviews.deletedAt),
        eq(reviews.redactionVersion, REDACTION_VERSION),
        isNotNull(reviews.bodyRedacted),
        eq(merchants.active, true),
        ...(filters.merchantId ? [eq(reviews.merchantId, filters.merchantId)] : []),
        ...(filters.menuItemId
          ? [
              sql`EXISTS (
                SELECT 1
                FROM review_menu_items rmi
                WHERE rmi.review_id = ${reviews.id}
                  AND rmi.menu_item_id = ${filters.menuItemId}
              )`,
            ]
          : []),
      ];
      const distance = filters.embedding
        ? cosineDistance(reviews.embedding, filters.embedding)
        : undefined;
      const search = (where: SQL[]) =>
        db
          .select({
            reviewId: reviews.id,
            merchantId: merchants.id,
            merchantName: merchants.name,
            title: reviews.titleRedacted,
            body: sql<string>`${reviews.bodyRedacted}`,
            overall: reviews.overall,
            // NULL <=> vector da NULL: la reseña sin embedding no tiene distancia.
            cosineDistance: distance
              ? distance.mapWith((value: unknown) => (value === null ? null : Number(value)))
              : sql<number | null>`NULL::float8`,
          })
          .from(reviews)
          .innerJoin(merchants, eq(merchants.id, reviews.merchantId))
          .where(and(...conditions, ...where));

      if (!distance && filters.text.length === 0) {
        const lexical = await search([])
          .orderBy(desc(reviews.createdAt), reviews.id)
          .limit(filters.candidateLimit);
        return { semantic: [], lexical };
      }

      const tsQuery = anyWordTsQuery(filters.text);
      const textRank = sql`ts_rank_cd(${reviews.searchTsv}, ${tsQuery})`;
      const [semantic, lexical] = await Promise.all([
        distance
          ? search([isNotNull(reviews.embedding)])
              .orderBy(distance, reviews.id)
              .limit(filters.candidateLimit)
          : Promise.resolve([]),
        filters.text.length > 0
          ? search([sql`${reviews.searchTsv} @@ ${tsQuery}`])
              .orderBy(desc(textRank), reviews.id)
              .limit(filters.candidateLimit)
          : Promise.resolve([]),
      ]);
      return { semantic, lexical };
    },
  };
}

export type ReviewsAssistantRepository = ReturnType<typeof createReviewsAssistantRepository>;
