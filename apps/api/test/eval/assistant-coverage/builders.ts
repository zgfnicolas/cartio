// Helpers para escribir las preguntas del eval de cobertura sin repetir la estructura.
import type {
  CoverageConversation,
  CoverageDimension,
  CoverageQuestion,
  ExcludeSpec,
  HardSpec,
  MerchantLocation,
  RankSpec,
} from './types.ts';

/** Plaza 25 de Mayo de Corrientes: un punto céntrico para los "cerca mío" (con permiso de ubicación). */
export const PLAZA: MerchantLocation = { latitude: -27.4691, longitude: -58.8306 };
/** Un punto de la Costanera, al oeste del centro. */
export const COSTANERA: MerchantLocation = { latitude: -27.4626, longitude: -58.8426 };

/** Zona del puerto, sobre la Costanera (Café del Puerto está en esta punta). */
export const PUERTO: MerchantLocation = { latitude: -27.464, longitude: -58.838 };
/** Peatonal Junín, donde están la parrilla y varios locales céntricos. */
export const PEATONAL: MerchantLocation = { latitude: -27.4676, longitude: -58.8346 };

type RecommendOptions = {
  exclude?: ExcludeSpec;
  rank?: RankSpec;
  userLocation?: MerchantLocation;
  conversation?: CoverageConversation;
  /** `false` cuando el asistente actual no ve el dato (dieta, aspectos, ocasión…). */
  supportedToday?: boolean;
};

export function recommend(
  id: string,
  dimension: CoverageDimension,
  question: string,
  hard: HardSpec,
  options: RecommendOptions = {},
): CoverageQuestion {
  const { supportedToday = true, ...rest } = options;
  return { id, dimension, question, expect: 'recommend', hard, supportedToday, ...rest };
}

export function abstain(
  id: string,
  dimension: CoverageDimension,
  question: string,
  options: Pick<RecommendOptions, 'userLocation' | 'conversation'> & { impossible?: HardSpec } = {},
): CoverageQuestion {
  return { id, dimension, question, expect: 'abstain', supportedToday: true, ...options };
}

export const dish = (hard: Omit<HardSpec, 'target'>): HardSpec => ({ target: 'dish', ...hard });
export const merchant = (hard: Omit<HardSpec, 'target'>): HardSpec => ({
  target: 'merchant',
  ...hard,
});
