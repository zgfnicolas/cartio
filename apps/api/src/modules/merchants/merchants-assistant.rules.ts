import { fuseRankings } from '../../lib/search-ranking.ts';

// Reglas puras de la búsqueda de comercios del asistente (#275).

export type RankableMerchant = {
  merchantId: string;
  adjustedScore: number;
  distanceMeters?: number;
};

/**
 * Une el ranking por palabras con el de trigramas del nombre (faltas de ortografía) con RRF.
 * Orden final: relevancia; el empate lo desempata el puntaje ajustado (RN-15), después la
 * cercanía y, al final, el id, para que el resultado no cambie entre corridas.
 */
export function rankMerchantsByText<Merchant extends RankableMerchant>({
  primary,
  fuzzy,
}: {
  primary: readonly Merchant[];
  fuzzy: readonly Merchant[];
}): Merchant[] {
  return fuseRankings([primary, fuzzy], (merchant) => merchant.merchantId)
    .toSorted(
      (first, second) =>
        second.score - first.score ||
        second.item.adjustedScore - first.item.adjustedScore ||
        (first.item.distanceMeters ?? Number.POSITIVE_INFINITY) -
          (second.item.distanceMeters ?? Number.POSITIVE_INFINITY) ||
        first.item.merchantId.localeCompare(second.item.merchantId),
    )
    .map(({ item }) => item);
}
