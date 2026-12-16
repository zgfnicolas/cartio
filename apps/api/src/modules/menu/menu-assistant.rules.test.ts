import { describe, expect, it } from 'vitest';
import { SEMANTIC_MIN_SIMILARITY, rankCandidates, sortMenuItems } from './menu-assistant.rules.ts';

function candidate(menuItemId: string, adjustedScore: number, cosineDistance: number | null) {
  return { menuItemId, adjustedScore, cosineDistance };
}

const near = 1 - SEMANTIC_MIN_SIMILARITY - 0.05; // más parecido que el mínimo
const far = 1 - SEMANTIC_MIN_SIMILARITY + 0.05; // menos parecido que el mínimo

describe('rankCandidates', () => {
  it('rn15 la relevancia manda: un plato sin relación no gana por tener mejor puntaje', () => {
    const milanesa = candidate('milanesa', 3.1, near);
    const medialuna = candidate('medialuna', 4.9, near);

    const ranked = rankCandidates({
      semantic: [milanesa, medialuna],
      lexical: [milanesa],
      fuzzy: [],
    });

    expect(ranked.map((item) => item.menuItemId)).toEqual(['milanesa', 'medialuna']);
  });

  it('rn15 el puntaje ajustado desempata entre candidatos igual de relevantes', () => {
    const baja = candidate('a-baja', 3.2, null);
    const alta = candidate('b-alta', 4.7, null);

    const ranked = rankCandidates({ semantic: [], lexical: [baja, alta], fuzzy: [alta, baja] });

    // Cada uno ocupa una posición distinta en un ranking, así que suman lo mismo.
    expect(ranked.map((item) => item.menuItemId)).toEqual(['b-alta', 'a-baja']);
  });

  it('rn30 descarta los vecinos por significado que no llegan a la similitud mínima', () => {
    const ranked = rankCandidates({
      semantic: [candidate('lejos', 5, far), candidate('sin-embedding', 5, null)],
      lexical: [],
      fuzzy: [],
    });

    expect(ranked).toEqual([]);
  });

  it('acepta por palabras o por trigramas un plato que no se parece por significado', () => {
    const ranked = rankCandidates({
      semantic: [candidate('lejos-con-palabra', 4, far)],
      lexical: [candidate('lejos-con-palabra', 4, far), candidate('sin-embedding', 2, null)],
      fuzzy: [candidate('con-falta', 4, null)],
    });

    expect(ranked.map((item) => item.menuItemId).toSorted()).toEqual([
      'con-falta',
      'lejos-con-palabra',
      'sin-embedding',
    ]);
  });

  it('suma las posiciones de los tres rankings con RRF', () => {
    const a = candidate('a', 1, near);
    const b = candidate('b', 5, near);
    const c = candidate('c', 6, null);

    // a es primero en los tres rankings aunque tenga el peor puntaje; b y c quedan segundos en uno
    // solo (misma suma de RRF) y los desempata el Puntaje ajustado (RN-15).
    const ranked = rankCandidates({ semantic: [a, b], lexical: [a, c], fuzzy: [a] });

    expect(ranked.map((row) => row.menuItemId)).toEqual(['a', 'c', 'b']);
  });

  it('informa la distancia aunque el primer ranking que lo trajo no la tuviera', () => {
    const sinDistancia = candidate('x', 4, null);
    const conDistancia = candidate('x', 4, near);

    const [ranked] = rankCandidates({
      semantic: [conDistancia],
      lexical: [sinDistancia],
      fuzzy: [],
    });

    expect(ranked?.cosineDistance).toBe(near);
  });

  it('es estable: con todo igual ordena por id', () => {
    const ranked = rankCandidates({
      semantic: [],
      lexical: [candidate('b', 4, null)],
      fuzzy: [candidate('a', 4, null)],
    });

    expect(ranked.map((item) => item.menuItemId)).toEqual(['a', 'b']);
  });
});

describe('sortMenuItems', () => {
  const item = (
    menuItemId: string,
    priceCents: number,
    adjustedScore: number,
    distance?: number,
  ) => ({
    menuItemId,
    priceCents,
    adjustedScore,
    ...(distance !== undefined && { distanceMeters: distance }),
  });
  const items = [item('a', 3000, 3.5, 900), item('b', 1000, 4.5, 200), item('c', 2000, 4.9)];
  const ids = (sorted: { menuItemId: string }[]) => sorted.map((row) => row.menuItemId);

  it('"relevance" respeta el orden de la búsqueda', () => {
    expect(ids(sortMenuItems(items, 'relevance'))).toEqual(['a', 'b', 'c']);
  });

  it('ordena por precio, ascendente y descendente', () => {
    expect(ids(sortMenuItems(items, 'price_asc'))).toEqual(['b', 'c', 'a']);
    expect(ids(sortMenuItems(items, 'price_desc'))).toEqual(['a', 'c', 'b']);
  });

  it('rn15 ordena por puntaje ajustado', () => {
    expect(ids(sortMenuItems(items, 'score'))).toEqual(['c', 'b', 'a']);
  });

  it('ordena por cercanía y deja al final los que no tienen distancia', () => {
    expect(ids(sortMenuItems(items, 'distance'))).toEqual(['b', 'a', 'c']);
  });

  it('un empate se desempata por puntaje ajustado y después por id', () => {
    const tied = [item('x', 1000, 3), item('y', 1000, 4), item('w', 1000, 4)];
    expect(ids(sortMenuItems(tied, 'price_asc'))).toEqual(['w', 'y', 'x']);
  });

  it('no modifica la lista original', () => {
    sortMenuItems(items, 'price_asc');
    expect(ids(items)).toEqual(['a', 'b', 'c']);
  });
});
