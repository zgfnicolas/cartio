import {
  assistantClarificationAnswerSchema,
  type AssistantClarificationAnswer,
  type AssistantClarificationDimension,
  type AssistantRefinement,
  type AssistantStreamEvent,
} from '@cartio/shared';

import { MERCHANT_TYPE_LABELS, formatPriceRange } from '@/lib/merchant-labels';
import { MERCHANT_SERVICE_LABELS } from '@/lib/merchant-profile/format';

// La repregunta llega con una dimensión y valores cerrados, nunca con frases (RN-30, #278). El texto
// de la pregunta y el de cada opción se arman acá.
export type ClarificationData = Omit<
  Extract<AssistantStreamEvent, { event: 'clarification' }>['data'],
  'remainingToday'
>;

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
  }
}

/** Las opciones de la repregunta como respuestas ya validadas; las que no cumplen el esquema se descartan. */
export function clarificationAnswers(data: ClarificationData): AssistantClarificationAnswer[] {
  return data.options.flatMap((value) => {
    const parsed = assistantClarificationAnswerSchema.safeParse({
      dimension: data.dimension,
      value,
    });
    return parsed.success ? [parsed.data] : [];
  });
}

const QUESTIONS: Record<AssistantClarificationDimension, string> = {
  sort: '¿Qué priorizo?',
  service: '¿Cómo lo querés?',
  type: '¿Qué tipo de lugar buscás?',
  moment: '¿Para cuándo?',
  price_range: '¿Qué rango de precio te sirve?',
};

export function clarificationQuestion(data: ClarificationData): string {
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
