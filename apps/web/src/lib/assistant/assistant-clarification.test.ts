import { describe, expect, it } from 'vitest';

import {
  answerLabel,
  clarificationAnswers,
  clarificationQuestion,
} from './assistant-clarification';

describe('textos de la repregunta (#278)', () => {
  it('arma la pregunta de precio o puntaje cuando las opciones son esas dos', () => {
    expect(clarificationQuestion({ dimension: 'sort', options: ['price_asc', 'score'] })).toBe(
      '¿Priorizo precio o puntaje?',
    );
  });

  it.each([
    [{ dimension: 'sort', options: ['price_asc', 'score', 'distance'] }, '¿Qué priorizo?'],
    [{ dimension: 'service', options: ['dine_in', 'takeaway'] }, '¿Cómo lo querés?'],
    [{ dimension: 'type', options: ['cafe', 'bakery'] }, '¿Qué tipo de lugar buscás?'],
    [{ dimension: 'moment', options: ['open_now', 'any_time'] }, '¿Para cuándo?'],
    [{ dimension: 'price_range', options: [1, 2] }, '¿Qué rango de precio te sirve?'],
  ] as const)('pregunta por la dimensión %j', (data, question) => {
    expect(clarificationQuestion(data as never)).toBe(question);
  });

  it('rn30 las etiquetas salen de los valores cerrados, no de texto del servidor', () => {
    expect(answerLabel({ dimension: 'service', value: 'dine_in' })).toBe('Para comer ahí');
    expect(answerLabel({ dimension: 'service', value: 'takeaway' })).toBe('Para llevar');
    expect(answerLabel({ dimension: 'type', value: 'ice_cream_shop' })).toBe('Heladería');
    expect(answerLabel({ dimension: 'moment', value: 'any_time' })).toBe('Cuando sea');
    expect(answerLabel({ dimension: 'price_range', value: 3 })).toBe('$$$');
  });

  it('descarta las opciones que no son válidas para la dimensión', () => {
    const answers = clarificationAnswers({
      dimension: 'sort',
      options: ['score', 'takeaway'],
    } as never);

    expect(answers).toEqual([{ dimension: 'sort', value: 'score' }]);
  });
});
