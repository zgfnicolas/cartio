import type { AssistantQuerySpec, AssistantRelaxedConstraint } from '@cartio/shared';

// Relajación de restricciones (#333, RN-30): si lo duro no trae resultados, el servidor saca de a una
// restricción, en un orden fijo de menor a mayor importancia según el tipo de pedido, y avisa cuál sacó.
// Nunca se relajan la dieta (dato de salud), las exclusiones ni los comercios o platos que el cliente
// nombró, ni `scope: 'mine'` (#334): aflojarlo mostraría comercios que no son del cliente.
// La zona sí puede relajarse (después de la cercanía y antes del precio): se informa como `place`.

/** Intentos de relajación por consulta: cada uno cuenta como ronda y como llamada (RN-31). */
export const MAX_RELAXATION_ATTEMPTS = 3;

type RelaxationTarget = 'dish' | 'merchant' | 'reward';

type Hard = AssistantQuerySpec['hard'];
type RelaxationStep = {
  code: AssistantRelaxedConstraint;
  /** Los campos de `hard` que se sacan juntos. */
  fields: ReadonlyArray<keyof Hard>;
  /** Si además hay un orden por esta restricción, también se saca. */
  sortKey?: 'distance';
};

const STEPS = {
  payment_methods: { code: 'payment_methods', fields: ['paymentMethods'] },
  services: { code: 'services', fields: ['services'] },
  wait_time: { code: 'wait_time', fields: ['maxWaitTime'] },
  aspect_score: { code: 'aspect_score', fields: ['minAspectScore'] },
  score: { code: 'score', fields: ['minScore'] },
  occasion: { code: 'occasion', fields: ['occasion'] },
  meal_time: { code: 'meal_time', fields: ['mealTime'] },
  service_mode: { code: 'service_mode', fields: ['serviceMode'] },
  reward: { code: 'reward', fields: ['hasReward'] },
  new: { code: 'new', fields: ['isNew'] },
  open_now: { code: 'open_now', fields: ['openNow', 'at'] },
  distance: { code: 'distance', fields: ['maxDistanceMeters', 'near'], sortKey: 'distance' },
  place: { code: 'place', fields: ['placeSlug', 'placeId'] },
  merchant_price: { code: 'price', fields: ['maxSpendPerPersonCents'] },
  dish_price: { code: 'price', fields: ['minPriceCents', 'maxPriceCents'] },
  price_range: { code: 'price', fields: ['priceRanges'] },
  type: { code: 'type', fields: ['types'] },
  category: { code: 'category', fields: ['categories'] },
} as const satisfies Record<string, RelaxationStep>;

type StepKey = keyof typeof STEPS;

// De la restricción que menos importa a la que más.
const ORDER: Record<RelaxationTarget, readonly StepKey[]> = {
  dish: [
    'payment_methods',
    'services',
    'score',
    'open_now',
    'distance',
    'place',
    'price_range',
    'dish_price',
    'type',
    'category',
  ],
  merchant: [
    'payment_methods',
    'services',
    'wait_time',
    'aspect_score',
    'score',
    'occasion',
    'meal_time',
    'service_mode',
    'reward',
    'new',
    'open_now',
    'distance',
    'place',
    'merchant_price',
    'price_range',
    'type',
  ],
  reward: ['type'],
};

export function relaxationTarget(spec: AssistantQuerySpec): RelaxationTarget | undefined {
  switch (spec.target) {
    case 'dish':
    case 'merchant':
      return spec.target;
    case 'reward':
      // `my_stamps` (#334) muestra el cartón del cliente tal cual: no hay nada para aflojar.
      return spec.hard.scope === 'mine' ? undefined : spec.target;
    default:
      // review_insight, merchant_info y compare buscan una cosa puntual: no hay nada para aflojar.
      return undefined;
  }
}

function isSet(hard: Hard, fields: ReadonlyArray<keyof Hard>): boolean {
  return fields.some((field) => hard[field] !== undefined && hard[field] !== false);
}

/**
 * La próxima restricción a sacar y la especificación sin ella, o `undefined` si no queda ninguna que
 * se pueda aflojar. Quitar "cerca" también quita el orden por distancia, que ya no tiene sentido.
 */
export function nextRelaxation(
  spec: AssistantQuerySpec,
): { code: AssistantRelaxedConstraint; spec: AssistantQuerySpec } | undefined {
  const target = relaxationTarget(spec);
  if (!target) return undefined;
  for (const key of ORDER[target]) {
    const step: RelaxationStep = STEPS[key];
    if (!isSet(spec.hard, step.fields)) continue;
    const hard = { ...spec.hard };
    for (const field of step.fields) delete hard[field];
    const sort =
      step.sortKey === undefined
        ? spec.sort
        : spec.sort.filter((clause) => clause.by !== step.sortKey);
    return { code: step.code, spec: { ...spec, hard, sort } };
  }
  return undefined;
}
