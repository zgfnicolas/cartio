import { z } from 'zod';

// RN-14 y RN-15: reglas puras de la Puntuación y del Puntaje ajustado, sin I/O.

export const MIN_REVIEWS_FOR_SCORE = 3;
// RN-15: peso de la media general en el promedio bayesiano.
export const ADJUSTED_SCORE_PRIOR_WEIGHT = 5;

export const scoreSummaryFields = {
  averageScore: z.number().min(1).max(5).nullable(),
  reviewCount: z.int().nonnegative(),
  isNew: z.boolean(),
};

export type ScoreSummary = {
  averageScore: number | null;
  reviewCount: number;
  isNew: boolean;
};

export function scoreMatchesReviewCount({
  isNew,
  reviewCount,
  averageScore,
}: ScoreSummary): boolean {
  return isNew
    ? reviewCount < MIN_REVIEWS_FOR_SCORE && averageScore === null
    : reviewCount >= MIN_REVIEWS_FOR_SCORE && averageScore !== null;
}

export const scoreMismatchMessage =
  'La puntuación y la marca Nuevo tienen que coincidir con la cantidad de reseñas';

export function toScoreSummary(scoreSum: number, reviewCount: number): ScoreSummary {
  // RN-14: la Puntuación se muestra desde 3 reseñas; antes figura como "Nuevo".
  if (reviewCount < MIN_REVIEWS_FOR_SCORE) {
    return { averageScore: null, reviewCount, isNew: true };
  }
  // Redondeo a un decimal, mitad hacia arriba, desde enteros: coincide con el filtro "≥ N" del
  // listado (toFixed puede bajar 4,35 a 4,3 por la representación binaria).
  return {
    averageScore: Math.round((scoreSum * 10) / reviewCount) / 10,
    reviewCount,
    isNew: false,
  };
}

// RN-15: C es el promedio de todas las reseñas publicadas de un mismo tipo de ítem (comercios o
// productos, nunca mezclados). Sin reseñas, C = 0 y todos los ítems empatan.
export function globalAverage(totalScoreSum: number, totalReviewCount: number): number {
  return totalReviewCount > 0 ? totalScoreSum / totalReviewCount : 0;
}

// RN-15: v/(v+m)·R + m/(v+m)·C, que con R = suma/v queda (suma + m·C) / (v + m).
export function adjustedScore(
  scoreSum: number,
  reviewCount: number,
  average: number,
  priorWeight = ADJUSTED_SCORE_PRIOR_WEIGHT,
): number {
  return (scoreSum + priorWeight * average) / (reviewCount + priorWeight);
}
