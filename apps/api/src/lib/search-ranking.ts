// Fusión de rankings por posición (Reciprocal Rank Fusion) de la búsqueda del asistente (#275).
// Pura: no toca la base. La usan platos, comercios y reseñas.

/** Constante de RRF: cuánto pesa la posición. 60 es el valor habitual. */
export const RRF_K = 60;

/**
 * Une varios rankings en uno: cada aparición suma `1 / (k + posición)`. Se suman posiciones y no
 * puntajes porque las escalas (similitud por significado, `ts_rank_cd`, trigramas) no se pueden
 * comparar. Devuelve cada elemento una vez, con su puntaje, en el orden en que apareció por primera
 * vez: el desempate y el orden final los decide quien llama.
 *
 * `merge` elige qué versión conservar cuando un elemento aparece en más de un ranking (por ejemplo,
 * la que trae la distancia por significado).
 */
export function fuseRankings<Item>(
  rankings: readonly (readonly Item[])[],
  idOf: (item: Item) => string,
  merge: (current: Item, incoming: Item) => Item = (current) => current,
): { item: Item; score: number }[] {
  const fused = new Map<string, { item: Item; score: number }>();
  for (const ranking of rankings) {
    ranking.forEach((incoming, index) => {
      const contribution = 1 / (RRF_K + index + 1);
      const id = idOf(incoming);
      const current = fused.get(id);
      if (current) {
        current.score += contribution;
        current.item = merge(current.item, incoming);
      } else {
        fused.set(id, { item: incoming, score: contribution });
      }
    });
  }
  return [...fused.values()];
}
