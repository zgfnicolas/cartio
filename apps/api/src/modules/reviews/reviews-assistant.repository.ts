import { and, cosineDistance, desc, eq, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants, reviews } from '../../db/schema/index.ts';
import { REDACTION_VERSION } from '@cartio/shared';
import { anyWordTsQuery } from '../../db/text-search.ts';

export type ReviewsAssistantSearchFilters = {
  embedding: number[];
  /** Texto de la consulta ya normalizado (`normalizeSearchText`); vacío si no hay palabras. */
  text: string;
  merchantId?: string;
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
      ];
      const distance = cosineDistance(reviews.embedding, filters.embedding);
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
            cosineDistance: distance.mapWith((value: unknown) =>
              value === null ? null : Number(value),
            ),
          })
          .from(reviews)
          .innerJoin(merchants, eq(merchants.id, reviews.merchantId))
          .where(and(...conditions, ...where));

      const tsQuery = anyWordTsQuery(filters.text);
      const textRank = sql`ts_rank_cd(${reviews.searchTsv}, ${tsQuery})`;
      const [semantic, lexical] = await Promise.all([
        search([isNotNull(reviews.embedding)])
          .orderBy(distance, reviews.id)
          .limit(filters.candidateLimit),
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
