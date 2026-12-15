import { describe, expect, it } from 'vitest';
import { RRF_K, fuseRankings } from './search-ranking.ts';

const idOf = (item: { id: string }) => item.id;

describe('fuseRankings', () => {
  it('suma 1 / (k + posición) por cada ranking donde aparece', () => {
    const fused = fuseRankings([[{ id: 'a' }, { id: 'b' }], [{ id: 'b' }]], idOf);

    expect(fused.find(({ item }) => item.id === 'a')?.score).toBeCloseTo(1 / (RRF_K + 1));
    expect(fused.find(({ item }) => item.id === 'b')?.score).toBeCloseTo(
      1 / (RRF_K + 2) + 1 / (RRF_K + 1),
    );
  });

  it('devuelve cada elemento una sola vez y conserva el orden de aparición', () => {
    const fused = fuseRankings(
      [
        [{ id: 'x' }, { id: 'y' }],
        [{ id: 'z' }, { id: 'x' }],
      ],
      idOf,
    );

    expect(fused.map(({ item }) => item.id)).toEqual(['x', 'y', 'z']);
  });

  it('deja elegir qué versión conservar con merge', () => {
    const fused = fuseRankings(
      [[{ id: 'a', distance: null as number | null }], [{ id: 'a', distance: 0.1 }]],
      idOf,
      (current, incoming) => (current.distance === null ? incoming : current),
    );

    expect(fused[0]?.item.distance).toBe(0.1);
  });

  it('sin rankings no devuelve nada', () => {
    expect(fuseRankings([[], []], idOf)).toEqual([]);
  });
});
