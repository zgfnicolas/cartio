// RN-14 y RN-15: re-exporta las reglas puras compartidas en @cartio/shared para evitar acoplamiento entre módulos.
export {
  ADJUSTED_SCORE_PRIOR_WEIGHT,
  MIN_REVIEWS_FOR_SCORE,
  adjustedScore,
  globalAverage,
  toScoreSummary,
  type ScoreSummary,
} from '@cartio/shared';
