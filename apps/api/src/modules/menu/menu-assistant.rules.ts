import { fuseRankings } from '../../lib/search-ranking.ts';

// Reglas puras de la búsqueda de platos del asistente (#275): qué candidatos son relevantes y en
// qué orden se muestran. Sin acceso a la base, para probarlas con datos armados.

/**
 * Similitud mínima por significado para aceptar un plato que no coincide por palabras ni por
 * trigramas. e5 comprime las similitudes hacia arriba (lo no relacionado llega a 0,83): el
 * valor se calibra con la evaluación de `test/eval`, no se copia de otro modelo.
 */
export const SEMANTIC_MIN_SIMILARITY = 0.85;

export type RankableCandidate = {
  menuItemId: string;
  adjustedScore: number;
  /** `null` cuando el plato todavía no tiene embedding: puede entrar igual por palabras. */
  cosineDistance: number | null;
};

/** Los tres rankings de la búsqueda, cada uno ya ordenado por su propio criterio. */
export type CandidateRankings<Candidate extends RankableCandidate> = {
  semantic: readonly Candidate[];
  lexical: readonly Candidate[];
  fuzzy: readonly Candidate[];
};

export type RankedCandidateWithScore<Candidate extends RankableCandidate> = {
  item: Candidate;
  relevanceScore: number;
};

/**
 * Une los rankings con RRF y devuelve también el puntaje normalizado en `(0..1]` para el ranking
 * multicriterio del agente (`#332`, D8).
 */
export function rankCandidatesWithRelevance<Candidate extends RankableCandidate>(
  { semantic, lexical, fuzzy }: CandidateRankings<Candidate>,
  minSimilarity: number = SEMANTIC_MIN_SIMILARITY,
): RankedCandidateWithScore<Candidate>[] {
  const relevantSemantic = semantic.filter(
    (candidate) =>
      candidate.cosineDistance !== null && 1 - candidate.cosineDistance >= minSimilarity,
  );

  const fused = fuseRankings(
    [relevantSemantic, lexical, fuzzy],
    (candidate) => candidate.menuItemId,
    // La similitud se informa si algún ranking la calculó.
    (current, incoming) =>
      current.cosineDistance === null && incoming.cosineDistance !== null ? incoming : current,
  ).toSorted(
    (first, second) =>
      second.score - first.score ||
      second.item.adjustedScore - first.item.adjustedScore ||
      first.item.menuItemId.localeCompare(second.item.menuItemId),
  );
  const maxScore = fused[0]?.score ?? 0;
  return fused.map(({ item, score }) => ({
    item,
    relevanceScore: maxScore > 0 ? score / maxScore : 0,
  }));
}

/**
 * Une los rankings con RRF.
 *
 * - El ranking por significado solo aporta lo que supera `minSimilarity`: sin ese corte, una
 *   consulta sin datos ("tacos") devolvería siempre los vecinos más cercanos.
 * - Los rankings por palabras y por trigramas ya son relevantes por construcción.
 * - Orden final: relevancia (RRF); el empate lo desempata el puntaje ajustado (RN-15) y, al
 *   final, el id, para que el resultado no cambie entre corridas.
 */
export function rankCandidates<Candidate extends RankableCandidate>(
  rankings: CandidateRankings<Candidate>,
  minSimilarity: number = SEMANTIC_MIN_SIMILARITY,
): Candidate[] {
  return rankCandidatesWithRelevance(rankings, minSimilarity).map(({ item }) => item);
}

export const MENU_SORTS = ['relevance', 'price_asc', 'price_desc', 'score', 'distance'] as const;
export type MenuSort = (typeof MENU_SORTS)[number];

type SortableItem = {
  menuItemId: string;
  priceCents: number;
  adjustedScore: number;
  distanceMeters?: number | undefined;
};

/**
 * Reordena los platos que ya son relevantes (#276). "relevance" deja el orden de la búsqueda.
 * El puntaje ajustado (RN-15) y el id desempatan para que el resultado no cambie entre corridas.
 */
export function sortMenuItems<Item extends SortableItem>(
  items: readonly Item[],
  sort: MenuSort,
): Item[] {
  if (sort === 'relevance') return [...items];
  const primary: Record<Exclude<MenuSort, 'relevance'>, (item: Item) => number> = {
    price_asc: (item) => item.priceCents,
    price_desc: (item) => -item.priceCents,
    score: (item) => -item.adjustedScore,
    distance: (item) => item.distanceMeters ?? Number.POSITIVE_INFINITY,
  };
  const key = primary[sort];
  return items.toSorted(
    (first, second) =>
      key(first) - key(second) ||
      second.adjustedScore - first.adjustedScore ||
      first.menuItemId.localeCompare(second.menuItemId),
  );
}
