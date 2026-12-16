import { describe, expect, it } from 'vitest';
import { REVIEW_SEMANTIC_MIN_SIMILARITY, rankReviews } from './reviews-assistant.rules.ts';

const review = (reviewId: string, cosineDistance: number | null) => ({ reviewId, cosineDistance });
const near = 1 - REVIEW_SEMANTIC_MIN_SIMILARITY - 0.02;
const far = 1 - REVIEW_SEMANTIC_MIN_SIMILARITY + 0.02;

describe('rankReviews', () => {
  it('rn30 descarta lo que solo se parece por significado por debajo del mínimo', () => {
    expect(
      rankReviews({ semantic: [review('lejos', far), review('sin', null)], lexical: [] }),
    ).toEqual([]);
  });

  it('acepta por palabras una reseña sin embedding o poco parecida', () => {
    const ranked = rankReviews({
      semantic: [review('lejos-con-palabra', far)],
      lexical: [review('lejos-con-palabra', far), review('sin-embedding', null)],
    });

    expect(ranked.map((row) => row.reviewId)).toEqual(['lejos-con-palabra', 'sin-embedding']);
  });

  it('gana la que reúne significado y palabras', () => {
    const ranked = rankReviews({
      semantic: [review('solo-significado', near), review('ambas', near + 0.01)],
      lexical: [review('ambas', near + 0.01)],
    });

    expect(ranked[0]?.reviewId).toBe('ambas');
  });

  it('con la misma relevancia desempata la cercanía y después el id', () => {
    const ranked = rankReviews({
      semantic: [],
      lexical: [review('b', null)],
    });
    const ties = rankReviews({
      semantic: [review('b-lejos', near)],
      lexical: [review('a-cerca', near - 0.01)],
    });

    expect(ranked.map((row) => row.reviewId)).toEqual(['b']);
    expect(ties.map((row) => row.reviewId)).toEqual(['a-cerca', 'b-lejos']);
  });
});
