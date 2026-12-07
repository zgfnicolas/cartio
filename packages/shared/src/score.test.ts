import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ADJUSTED_SCORE_PRIOR_WEIGHT,
  MIN_REVIEWS_FOR_SCORE,
  adjustedScore,
  globalAverage,
  scoreMatchesReviewCount,
  toScoreSummary,
} from './score.ts';

test('rn14 muestra la Puntuación desde 3 reseñas y antes marca "Nuevo"', () => {
  assert.equal(MIN_REVIEWS_FOR_SCORE, 3);
  assert.deepEqual(toScoreSummary(0, 0), { averageScore: null, reviewCount: 0, isNew: true });
  assert.deepEqual(toScoreSummary(5, 1), { averageScore: null, reviewCount: 1, isNew: true });
  assert.deepEqual(toScoreSummary(10, 2), { averageScore: null, reviewCount: 2, isNew: true });
  assert.deepEqual(toScoreSummary(14, 3), { averageScore: 4.7, reviewCount: 3, isNew: false });
});

test('rn14 redondea a un decimal con la mitad hacia arriba', () => {
  assert.equal(toScoreSummary(87, 20).averageScore, 4.4);
  assert.equal(toScoreSummary(79, 20).averageScore, 4);
  assert.equal(toScoreSummary(77, 20).averageScore, 3.9);
});

test('rn14 valida la coherencia entre averageScore, reviewCount e isNew', () => {
  assert.equal(scoreMatchesReviewCount({ averageScore: null, reviewCount: 2, isNew: true }), true);
  assert.equal(scoreMatchesReviewCount({ averageScore: 4.5, reviewCount: 3, isNew: false }), true);
  assert.equal(scoreMatchesReviewCount({ averageScore: 4.5, reviewCount: 2, isNew: true }), false);
  assert.equal(
    scoreMatchesReviewCount({ averageScore: null, reviewCount: 3, isNew: false }),
    false,
  );
  assert.equal(scoreMatchesReviewCount({ averageScore: null, reviewCount: 3, isNew: true }), false);
});

test('rn15 calcula C por separado para comercios y productos sin mezclarlos', () => {
  // Comercios con promedio global alto (4,5) y productos con promedio global más bajo (3,0).
  const merchantC = globalAverage(90, 20);
  const menuItemC = globalAverage(60, 20);
  assert.equal(merchantC, 4.5);
  assert.equal(menuItemC, 3);
  assert.equal(globalAverage(0, 0), 0);

  // Un mismo puntaje parcial (10 en 2 reseñas) rinde distinto según el C de su universo.
  const merchantRank = adjustedScore(10, 2, merchantC);
  const menuItemRank = adjustedScore(10, 2, menuItemC);
  assert.ok(merchantRank > menuItemRank);
  assert.equal(ADJUSTED_SCORE_PRIOR_WEIGHT, 5);
  assert.equal(merchantRank, (10 + 5 * 4.5) / 7);
  assert.equal(menuItemRank, (10 + 5 * 3) / 7);
});

test('rn15 un "Nuevo" con 5 estrellas no le gana a un comercio o producto consolidado con 4,6', () => {
  const average = 4.2;
  assert.ok(adjustedScore(10, 2, average) < adjustedScore(920, 200, average));
});
