import { z } from 'zod';

export const MERCHANT_OKR_METRIC_KEYS = [
  'visits_total',
  'returning_rate_pct',
  'average_score',
  'review_reply_rate_pct',
  'redemption_rate_pct',
  'review_conversion_pct',
] as const;

export const merchantOkrMetricKeySchema = z.enum(MERCHANT_OKR_METRIC_KEYS);
export type MerchantOkrMetricKey = z.infer<typeof merchantOkrMetricKeySchema>;

export type MerchantMetricUnit =
  'count' | 'percent' | 'score' | 'currency_ars' | 'minutes' | 'hours';

export type MerchantMetricDirection = 'up' | 'down' | 'neutral';
export type MerchantMetricCategory = 'okr' | 'kpi' | 'guardrail';

export type MerchantOkrObjective =
  'Crecer en demanda' | 'Retener y fidelizar' | 'Elevar la experiencia';

export type MerchantMetricDefinition = {
  id: string;
  label: string;
  description: string;
  formula: string;
  unit: MerchantMetricUnit;
  favorableDirection: MerchantMetricDirection;
  category: MerchantMetricCategory;
  objective: MerchantOkrObjective | null;
  defaultTarget: number | null;
};

export const MERCHANT_METRICS_CATALOG = {
  visits_total: {
    id: 'visits_total',
    label: 'Visitas válidas',
    description: 'Cantidad de visitas confirmadas en el período sin contar visitas anuladas.',
    formula: 'COUNT(visits) WHERE voided = false',
    unit: 'count',
    favorableDirection: 'up',
    category: 'okr',
    objective: 'Crecer en demanda',
    defaultTarget: 100,
  },
  unique_customers: {
    id: 'unique_customers',
    label: 'Clientes únicos',
    description: 'Personas distintas que registraron al menos una visita válida en el período.',
    formula: 'COUNT(DISTINCT customer_id) en visitas válidas',
    unit: 'count',
    favorableDirection: 'up',
    category: 'kpi',
    objective: null,
    defaultTarget: null,
  },
  returning_rate_pct: {
    id: 'returning_rate_pct',
    label: 'Tasa de clientes recurrentes',
    description: 'Porcentaje de clientes del período que ya habían visitado antes el comercio.',
    formula: '(Clientes recurrentes / Clientes únicos del período) × 100',
    unit: 'percent',
    favorableDirection: 'up',
    category: 'okr',
    objective: 'Retener y fidelizar',
    defaultTarget: 40,
  },
  redemptions_delivered: {
    id: 'redemptions_delivered',
    label: 'Canjes entregados',
    description: 'Recompensas efectivamente entregadas en el mostrador durante el período.',
    formula: "COUNT(redemptions) WHERE status = 'delivered'",
    unit: 'count',
    favorableDirection: 'up',
    category: 'kpi',
    objective: null,
    defaultTarget: null,
  },
  redemption_rate_pct: {
    id: 'redemption_rate_pct',
    label: 'Tasa de canje de sellos',
    description: 'Relación entre los sellos canjeados y los sellos emitidos en el período.',
    formula: '(Sellos canjeados / Sellos emitidos) × 100',
    unit: 'percent',
    favorableDirection: 'up',
    category: 'okr',
    objective: 'Retener y fidelizar',
    defaultTarget: 35,
  },
  average_score: {
    id: 'average_score',
    label: 'Puntuación del período',
    description: 'Promedio simple de la puntuación general de reseñas publicadas del período.',
    formula: 'SUM(overall) / COUNT(reseñas publicadas)',
    unit: 'score',
    favorableDirection: 'up',
    category: 'okr',
    objective: 'Elevar la experiencia',
    defaultTarget: 4.5,
  },
  cumulative_average_score: {
    id: 'cumulative_average_score',
    label: 'Puntuación acumulada',
    description: 'Promedio histórico de reseñas publicadas (visible desde 3 reseñas, RN-14).',
    formula: 'score_sum / review_count',
    unit: 'score',
    favorableDirection: 'up',
    category: 'kpi',
    objective: null,
    defaultTarget: null,
  },
  would_return_rate_pct: {
    id: 'would_return_rate_pct',
    label: 'Intención de retorno',
    description: 'Porcentaje de reseñas con respuesta que indican que volverían al comercio.',
    formula: '(Reseñas con would_return = true / Reseñas que respondieron) × 100',
    unit: 'percent',
    favorableDirection: 'up',
    category: 'kpi',
    objective: null,
    defaultTarget: null,
  },
  new_favorites: {
    id: 'new_favorites',
    label: 'Nuevos favoritos',
    description: 'Clientes que guardaron el comercio en sus favoritos durante el período.',
    formula: 'COUNT(favorites) en el período',
    unit: 'count',
    favorableDirection: 'up',
    category: 'kpi',
    objective: null,
    defaultTarget: null,
  },
  total_favorites: {
    id: 'total_favorites',
    label: 'Favoritos totales',
    description: 'Total histórico de clientes que tienen guardado el comercio en favoritos.',
    formula: 'COUNT(favorites) acumulados',
    unit: 'count',
    favorableDirection: 'up',
    category: 'kpi',
    objective: null,
    defaultTarget: null,
  },
  review_conversion_pct: {
    id: 'review_conversion_pct',
    label: 'Conversión visita a reseña',
    description: 'Porcentaje de visitas válidas del período que generaron una reseña publicada.',
    formula: '(Reseñas publicadas de visitas del período / Visitas válidas) × 100',
    unit: 'percent',
    favorableDirection: 'up',
    category: 'okr',
    objective: 'Elevar la experiencia',
    defaultTarget: 25,
  },
  review_reply_rate_pct: {
    id: 'review_reply_rate_pct',
    label: 'Tasa de respuesta a reseñas',
    description: 'Porcentaje de reseñas publicadas del período que ya tienen respuesta del dueño.',
    formula: '(Reseñas respondidas / Reseñas publicadas del período) × 100',
    unit: 'percent',
    favorableDirection: 'up',
    category: 'okr',
    objective: 'Elevar la experiencia',
    defaultTarget: 80,
  },
  stamp_expiration_rate_pct: {
    id: 'stamp_expiration_rate_pct',
    label: 'Tasa de sellos vencidos',
    description: 'Porcentaje de sellos que vencieron en el período sobre los sellos emitidos.',
    formula: '(Sellos vencidos en el período / Sellos emitidos en el período) × 100',
    unit: 'percent',
    favorableDirection: 'down',
    category: 'kpi',
    objective: null,
    defaultTarget: null,
  },
  avg_spend_per_person_cents: {
    id: 'avg_spend_per_person_cents',
    label: 'Gasto estimado por persona',
    description: 'Promedio de gasto por persona declarado por clientes en sus reseñas.',
    formula: 'AVG(spend_per_person_cents) en reseñas publicadas',
    unit: 'currency_ars',
    favorableDirection: 'neutral',
    category: 'kpi',
    objective: null,
    defaultTarget: null,
  },
  voided_visit_rate_pct: {
    id: 'voided_visit_rate_pct',
    label: 'Tasa de visitas anuladas',
    description: 'Guardrail operativo: porcentaje de visitas registradas que fueron anuladas.',
    formula: '(Visitas anuladas / Total de visitas registradas) × 100',
    unit: 'percent',
    favorableDirection: 'down',
    category: 'guardrail',
    objective: null,
    defaultTarget: null,
  },
  low_rating_rate_pct: {
    id: 'low_rating_rate_pct',
    label: 'Reseñas críticas (≤ 2 ★)',
    description:
      'Guardrail de experiencia: proporción de reseñas con puntuación de 1 o 2 estrellas.',
    formula: '(Reseñas con overall <= 2 / Reseñas publicadas) × 100',
    unit: 'percent',
    favorableDirection: 'down',
    category: 'guardrail',
    objective: null,
    defaultTarget: null,
  },
  expired_redemption_rate_pct: {
    id: 'expired_redemption_rate_pct',
    label: 'Canjes vencidos sin entregar',
    description: 'Guardrail de caja: pedidos de canje que expiraron tras 15 min sin entregarse.',
    formula: "(Canjes 'expired' / Total de canjes solicitados) × 100",
    unit: 'percent',
    favorableDirection: 'down',
    category: 'guardrail',
    objective: null,
    defaultTarget: null,
  },
  stamps_expiring_30d: {
    id: 'stamps_expiring_30d',
    label: 'Sellos por vencer (30 días)',
    description:
      'Guardrail de retención: sellos vigentes hoy que vencerán en los próximos 30 días.',
    formula: 'COUNT(stamps) vigentes con expires_at <= now() + 30d',
    unit: 'count',
    favorableDirection: 'down',
    category: 'guardrail',
    objective: null,
    defaultTarget: null,
  },
} as const satisfies Record<string, MerchantMetricDefinition>;

export type MerchantMetricId = keyof typeof MERCHANT_METRICS_CATALOG;
export const MERCHANT_METRIC_DEFINITIONS: readonly MerchantMetricDefinition[] =
  Object.values(MERCHANT_METRICS_CATALOG);
