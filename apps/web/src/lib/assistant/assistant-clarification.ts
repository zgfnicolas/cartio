import {
  assistantClarificationAnswerSchema,
  type AssistantClarificationAnswer,
  type AssistantClarificationDimension,
  type AssistantRefinement,
  type AssistantStreamEvent,
} from '@cartio/shared';

import { MERCHANT_TYPE_LABELS, formatPriceRange } from '@/lib/merchant-labels';
import { MERCHANT_SERVICE_LABELS, formatPriceArs } from '@/lib/merchant-profile/format';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

// La repregunta llega con una dimensión y valores cerrados (RN-30, #278, #333). El texto de cada opción
// se arma acá, salvo el nombre de un comercio, plato o lugar, que sale de la base. La pregunta libre
// (`question`) ya la validó el servidor: sin ella se usa la cerrada de cada dimensión.
export type ClarificationData = DistributiveOmit<
  Extract<AssistantStreamEvent, { event: 'clarification' }>['data'],
  'remainingToday'
>;

/** Una opción lista para mostrar: la respuesta validada y el texto del chip. */
export type ClarificationOption = {
  key: string;
  answer: AssistantClarificationAnswer;
  label: string;
};

const SORT_LABELS = {
  price_asc: 'Más barato',
  score: 'Mejor puntuado',
  distance: 'Más cerca',
} as const satisfies Record<
  Extract<AssistantClarificationAnswer, { dimension: 'sort' }>['value'],
  string
>;

export function answerLabel(answer: AssistantClarificationAnswer): string {
  switch (answer.dimension) {
    case 'sort':
      return SORT_LABELS[answer.value];
    case 'service':
      return answer.value === 'dine_in' ? 'Para comer ahí' : MERCHANT_SERVICE_LABELS[answer.value];
    case 'type':
      return MERCHANT_TYPE_LABELS[answer.value];
    case 'moment':
      return answer.value === 'open_now' ? 'Abierto ahora' : 'Cuando sea';
    case 'price_range':
      return formatPriceRange(answer.value);
    case 'price_amount':
      return formatPriceArs(answer.value);
    // El nombre sale de la opción que mandó el servidor; esto es solo el respaldo.
    case 'entity':
      return 'Esta opción';
    case 'place':
      return 'Esta zona';
  }
}

/**
 * Las opciones de la repregunta con su texto. Cada una pasa por el esquema de respuesta: la que no
 * cumple (valor de otra dimensión, id inválido) se descarta (RN-30).
 */
export function clarificationOptions(data: ClarificationData): ClarificationOption[] {
  const raw: Array<{ value: unknown; label?: string }> = data.options.map((option) =>
    typeof option === 'object' ? option : { value: option },
  );
  return raw.flatMap(({ value, label }) => {
    const parsed = assistantClarificationAnswerSchema.safeParse({
      dimension: data.dimension,
      value,
    });
    if (!parsed.success) return [];
    return [
      {
        key: String(parsed.data.value),
        answer: parsed.data,
        label: label ?? answerLabel(parsed.data),
      },
    ];
  });
}

const QUESTIONS: Record<AssistantClarificationDimension, string> = {
  sort: '¿Qué priorizo?',
  service: '¿Cómo lo querés?',
  type: '¿Qué tipo de lugar buscás?',
  moment: '¿Para cuándo?',
  price_range: '¿Qué rango de precio te sirve?',
  entity: '¿A cuál te referís?',
  price_amount: '¿Qué monto querés decir?',
  place: '¿Dónde querés buscar?',
};

export function clarificationQuestion(data: ClarificationData): string {
  // La pregunta libre del servidor, ya validada (#333); si falta, la cerrada de la dimensión.
  if (data.question) return data.question;
  const sorts: readonly unknown[] = data.options;
  if (data.dimension === 'sort' && sorts.length === 2) {
    if (sorts.includes('price_asc') && sorts.includes('score'))
      return '¿Priorizo precio o puntaje?';
  }
  return QUESTIONS[data.dimension];
}

export const REFINEMENT_LABELS = {
  cheaper: 'Más barato',
  open_now: 'Abierto ahora',
  near: 'Cerca mío',
} as const satisfies Record<AssistantRefinement, string>;
