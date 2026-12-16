import { fuseRankings } from '../../lib/search-ranking.ts';

// Reglas puras de la búsqueda de reseñas del asistente (#275).

/**
 * Similitud mínima por significado para aceptar una reseña que no comparte palabras con la
 * consulta (lo no relacionado llega a 0,84; las palabras exactas ya las cubre la búsqueda por
 * texto). Se calibra con la evaluación de `test/eval`, no se copia de otro modelo.
 */
export const REVIEW_SEMANTIC_MIN_SIMILARITY = 0.86;

export type RankableReview = {
  reviewId: string;
  /** `null` cuando la reseña todavía no tiene embedding: puede entrar igual por palabras. */
  cosineDistance: number | null;
};

/**
 * Une el ranking por significado (solo lo que supera `minSimilarity`) con el de palabras. Orden
 * final: relevancia (RRF); el empate lo desempata la cercanía por significado y, al final, el id.
 */
export function rankReviews<Review extends RankableReview>(
  { semantic, lexical }: { semantic: readonly Review[]; lexical: readonly Review[] },
  minSimilarity: number = REVIEW_SEMANTIC_MIN_SIMILARITY,
): Review[] {
  const relevantSemantic = semantic.filter(
    (review) => review.cosineDistance !== null && 1 - review.cosineDistance >= minSimilarity,
  );

  return fuseRankings(
    [relevantSemantic, lexical],
    (review) => review.reviewId,
    (current, incoming) =>
      current.cosineDistance === null && incoming.cosineDistance !== null ? incoming : current,
  )
    .toSorted(
      (first, second) =>
        second.score - first.score ||
        (first.item.cosineDistance ?? Number.POSITIVE_INFINITY) -
          (second.item.cosineDistance ?? Number.POSITIVE_INFINITY) ||
        first.item.reviewId.localeCompare(second.item.reviewId),
    )
    .map(({ item }) => item);
}
