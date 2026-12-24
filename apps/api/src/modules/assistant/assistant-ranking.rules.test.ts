import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RANKING_WEIGHTS,
  deriveRankingWeights,
  rankAssistantCandidates,
  type RankableAssistantCandidate,
} from './assistant-ranking.rules.ts';

function candidate(
  overrides: Partial<RankableAssistantCandidate> & { id: string },
): RankableAssistantCandidate {
  return {
    adjustedScore: 4.0,
    ...overrides,
  };
}

describe('assistant-ranking.rules (#332)', () => {
  it('los pesos por defecto y modulados siempre suman 1 y priorizan la preferencia blanda pedida', () => {
    const sum = (weights: ReturnType<typeof deriveRankingWeights>) =>
      weights.relevance +
      weights.adjustedScore +
      weights.aspectScore +
      weights.proximity +
      weights.priceFit +
      weights.popularity +
      weights.novelty;

    expect(sum(DEFAULT_RANKING_WEIGHTS)).toBeCloseTo(1, 8);

    const quietWeights = deriveRankingWeights([{ preference: 'quiet', weight: 0.9 }], false);
    expect(sum(quietWeights)).toBeCloseTo(1, 8);
    expect(quietWeights.aspectScore).toBeGreaterThan(DEFAULT_RANKING_WEIGHTS.aspectScore);

    const nearCheapWeights = deriveRankingWeights([{ preference: 'cheap', weight: 1 }], true);
    expect(sum(nearCheapWeights)).toBeCloseTo(1, 8);
    expect(nearCheapWeights.proximity).toBeGreaterThan(DEFAULT_RANKING_WEIGHTS.proximity);
    expect(nearCheapWeights.priceFit).toBeGreaterThan(DEFAULT_RANKING_WEIGHTS.priceFit);
  });

  it('rn15 y rn30 ordena por puntaje ajustado, precio, distancia, popularidad, novedad, espera y aspecto', () => {
    const a = candidate({
      id: 'a',
      adjustedScore: 3.9,
      priceCents: 900_000,
      distanceMeters: 800,
      recentReviews90d: 15,
      isNew: false,
      typicalWaitTime: 'under_10',
      aspectScores: { ambience: 3.8 },
    });
    const b = candidate({
      id: 'b',
      adjustedScore: 4.7,
      priceCents: 500_000,
      distanceMeters: 200,
      recentReviews90d: 3,
      isNew: true,
      typicalWaitTime: 'from_20_to_40',
      aspectScores: { ambience: 4.8 },
    });
    const c = candidate({
      id: 'c',
      adjustedScore: 4.3,
      isNew: false,
      recentReviews90d: 8,
    });

    expect(
      rankAssistantCandidates([a, b, c], { sort: [{ by: 'score', direction: 'desc' }] }).map(
        (x) => x.id,
      ),
    ).toEqual(['b', 'c', 'a']);
    expect(
      rankAssistantCandidates([a, b, c], { sort: [{ by: 'price', direction: 'asc' }] }).map(
        (x) => x.id,
      ),
    ).toEqual(['b', 'a', 'c']);
    expect(
      rankAssistantCandidates([a, b, c], { sort: [{ by: 'distance', direction: 'asc' }] }).map(
        (x) => x.id,
      ),
    ).toEqual(['b', 'a', 'c']);
    expect(
      rankAssistantCandidates([a, b, c], { sort: [{ by: 'popularity', direction: 'desc' }] }).map(
        (x) => x.id,
      ),
    ).toEqual(['a', 'c', 'b']);
    expect(
      rankAssistantCandidates([a, b, c], { sort: [{ by: 'novelty', direction: 'desc' }] }).map(
        (x) => x.id,
      ),
    ).toEqual(['b', 'c', 'a']);
    expect(
      rankAssistantCandidates([a, b, c], { sort: [{ by: 'wait_time', direction: 'asc' }] }).map(
        (x) => x.id,
      ),
    ).toEqual(['a', 'b', 'c']);
    expect(
      rankAssistantCandidates([a, b, c], {
        sort: [{ by: 'aspect', aspect: 'ambience', direction: 'desc' }],
      }).map((x) => x.id),
    ).toEqual(['b', 'a', 'c']);
  });

  it('rn15 y rn30 el ranking multicriterio pesa ambiente, cercanía, rapidez, popularidad, precio y recompensa', () => {
    const noisy = candidate({
      id: 'noisy',
      adjustedScore: 4.4,
      relevanceScore: 0.7,
      aspectScores: { ambience: 2.5 },
      distanceMeters: 2_000,
      recentReviews90d: 1,
      typicalWaitTime: 'over_40',
      hasReward: false,
    });
    const calm = candidate({
      id: 'calm',
      adjustedScore: 4.3,
      relevanceScore: 0.7,
      aspectScores: { ambience: 4.9 },
      distanceMeters: 250,
      recentReviews90d: 20,
      typicalWaitTime: 'under_10',
      hasReward: true,
      verifiedTags: ['work_friendly'],
    });

    const ranked = rankAssistantCandidates([noisy, calm], {
      soft: [
        { preference: 'good_ambience', weight: 1 },
        { preference: 'fast', weight: 0.8 },
        { preference: 'reward', weight: 0.6 },
      ],
      near: true,
    });

    expect(ranked.map((item) => item.id)).toEqual(['calm', 'noisy']);
  });

  it('rn15 usa relevanceScore para platos sin embedding, encadena múltiples sort y no mezcla centavos con priceRange', () => {
    const withoutEmbeddingLexicalMatch = candidate({
      id: 'lex-match',
      adjustedScore: 3.9,
      similarity: 0,
      relevanceScore: 1,
    });
    const semanticMatchHigherScore = candidate({
      id: 'sem-match',
      adjustedScore: 4.2,
      similarity: 0.86,
      relevanceScore: 0.4,
    });
    expect(
      rankAssistantCandidates([semanticMatchHigherScore, withoutEmbeddingLexicalMatch]).map(
        (x) => x.id,
      ),
    ).toEqual(['lex-match', 'sem-match']);

    const tiedScoreCloser = candidate({ id: 'closer', adjustedScore: 4.5, distanceMeters: 200 });
    const tiedScoreFarther = candidate({ id: 'farther', adjustedScore: 4.5, distanceMeters: 900 });
    expect(
      rankAssistantCandidates([tiedScoreFarther, tiedScoreCloser], {
        sort: [
          { by: 'score', direction: 'desc' },
          { by: 'distance', direction: 'asc' },
        ],
      }).map((x) => x.id),
    ).toEqual(['closer', 'farther']);

    const exactPrice = candidate({ id: 'exact', priceCents: 900_000 });
    const rangeFour = candidate({ id: 'range', priceRange: 4 });
    expect(
      rankAssistantCandidates([rangeFour, exactPrice], {
        sort: [{ by: 'price', direction: 'asc' }],
      }).map((x) => x.id),
    ).toEqual(['exact', 'range']);
  });

  it('desempata de forma determinista por puntaje ajustado e id', () => {
    const first = candidate({ id: 'z-id', adjustedScore: 4.2, relevanceScore: 0.5 });
    const second = candidate({ id: 'a-id', adjustedScore: 4.2, relevanceScore: 0.5 });
    const higher = candidate({ id: 'm-id', adjustedScore: 4.6, relevanceScore: 0.5 });

    expect(rankAssistantCandidates([first, second, higher]).map((x) => x.id)).toEqual([
      'm-id',
      'a-id',
      'z-id',
    ]);
  });
});
