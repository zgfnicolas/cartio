import { fuseRankings } from '../../lib/search-ranking.ts';
import { wallClockAt } from './merchants-hours.rules.ts';

// Reglas puras de la búsqueda de comercios del asistente (#275).

export type RankableMerchant = {
  merchantId: string;
  adjustedScore: number;
  distanceMeters?: number;
};

/**
 * Une el ranking por palabras con el de trigramas con RRF y devuelve puntaje normalizado `(0..1]`.
 */
export function rankMerchantsByTextWithRelevance<Merchant extends RankableMerchant>({
  primary,
  fuzzy,
}: {
  primary: readonly Merchant[];
  fuzzy: readonly Merchant[];
}): { item: Merchant; relevanceScore: number }[] {
  const fused = fuseRankings([primary, fuzzy], (merchant) => merchant.merchantId).toSorted(
    (first, second) =>
      second.score - first.score ||
      second.item.adjustedScore - first.item.adjustedScore ||
      (first.item.distanceMeters ?? Number.POSITIVE_INFINITY) -
        (second.item.distanceMeters ?? Number.POSITIVE_INFINITY) ||
      first.item.merchantId.localeCompare(second.item.merchantId),
  );
  const maxScore = fused[0]?.score ?? 0;
  return fused.map(({ item, score }) => ({
    item,
    relevanceScore: maxScore > 0 ? score / maxScore : 0,
  }));
}

/**
 * Une el ranking por palabras con el de trigramas del nombre (faltas de ortografía) con RRF.
 * Orden final: relevancia; el empate lo desempata el puntaje ajustado (RN-15), después la
 * cercanía y, al final, el id, para que el resultado no cambie entre corridas.
 */
export function rankMerchantsByText<Merchant extends RankableMerchant>(input: {
  primary: readonly Merchant[];
  fuzzy: readonly Merchant[];
}): Merchant[] {
  return rankMerchantsByTextWithRelevance(input).map(({ item }) => item);
}

/** Momento pedido por el usuario: día (hoy, mañana o 0 = domingo … 6 = sábado) y hora HH:mm. */
export type AssistantMoment = { day: 'today' | 'tomorrow' | number; time: string };

const MINUTES_PER_DAY = 24 * 60;

/**
 * Minuto de la semana en hora de negocio (día × 1440 + minutos) por el que se filtra "abierto".
 * RN-40: el día y la hora salen de la zona de negocio, nunca del reloj del servidor ni de UTC.
 * RN-41: sin momento, "abierto ahora" usa el instante actual; sin ninguno de los dos, no se filtra.
 */
export function resolveOpenAtWeekMinute({
  moment,
  openNow,
  now,
  timeZone,
}: {
  moment?: AssistantMoment | undefined;
  openNow: boolean;
  now: Date;
  timeZone: string;
}): number | undefined {
  if (!moment && !openNow) return undefined;
  const clock = wallClockAt(now, timeZone);
  if (!moment) return clock.dayOfWeek * MINUTES_PER_DAY + clock.minutes;

  const dayOfWeek =
    moment.day === 'today'
      ? clock.dayOfWeek
      : moment.day === 'tomorrow'
        ? (clock.dayOfWeek + 1) % 7
        : moment.day;
  const [hours = 0, minutes = 0] = moment.time.split(':').map(Number);
  return dayOfWeek * MINUTES_PER_DAY + hours * 60 + minutes;
}
