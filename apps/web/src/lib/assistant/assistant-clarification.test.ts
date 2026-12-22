import { describe, expect, it } from 'vitest';

import {
  answerLabel,
  clarificationOptions,
  clarificationQuestion,
  type ClarificationData,
} from './assistant-clarification';

const answersOf = (data: ClarificationData) =>
  clarificationOptions(data).map((option) => option.answer);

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
    const answers = answersOf({
      dimension: 'sort',
      options: ['score', 'takeaway'],
    } as never);

    expect(answers).toEqual([{ dimension: 'sort', value: 'score' }]);
  });
});

describe('repregunta libre y dimensiones del servidor (#333)', () => {
  const CAFE = '11111111-1111-4111-8111-111111111111';
  const BAR = '22222222-2222-4222-8222-222222222222';

  it('rn30 usa la pregunta libre que validó el servidor y, sin ella, la cerrada', () => {
    const data: ClarificationData = { dimension: 'sort', options: ['price_asc', 'score'] };

    expect(clarificationQuestion({ ...data, question: '¿Vamos por precio o por puntaje?' })).toBe(
      '¿Vamos por precio o por puntaje?',
    );
    expect(clarificationQuestion(data)).toBe('¿Priorizo precio o puntaje?');
  });

  it.each([
    [
      {
        dimension: 'entity',
        options: [
          { value: CAFE, label: 'Tostado Café' },
          { value: BAR, label: 'Tostado Bar' },
        ],
      },
      '¿A cuál te referís?',
    ],
    [
      { dimension: 'price_amount', field: 'maxPriceCents', options: [1_000, 1_000_000] },
      '¿Qué monto querés decir?',
    ],
    [
      {
        dimension: 'place',
        options: [
          { value: 'costanera', label: 'Costanera' },
          { value: 'centro', label: 'Centro' },
        ],
      },
      '¿Dónde querés buscar?',
    ],
  ] as const)('pregunta cerrada de %j', (data, question) => {
    expect(clarificationQuestion(data as unknown as ClarificationData)).toBe(question);
  });

  it('rn30 las opciones de entity y place se llaman como en la base y llevan su valor validado', () => {
    const options = clarificationOptions({
      dimension: 'entity',
      options: [
        { value: CAFE, label: 'Tostado Café' },
        { value: BAR, label: 'Tostado Bar' },
      ],
    });

    expect(options).toEqual([
      { key: CAFE, answer: { dimension: 'entity', value: CAFE }, label: 'Tostado Café' },
      { key: BAR, answer: { dimension: 'entity', value: BAR }, label: 'Tostado Bar' },
    ]);
    expect(
      clarificationOptions({
        dimension: 'place',
        options: [
          { value: 'costanera', label: 'Costanera' },
          { value: 'centro', label: 'Centro' },
        ],
      }).map((option) => option.label),
    ).toEqual(['Costanera', 'Centro']);
  });

  it('rn30 descarta una opción con un valor que no es de la dimensión', () => {
    const answers = answersOf({
      dimension: 'entity',
      options: [
        { value: 'Tostado Café', label: 'Tostado Café' },
        { value: BAR, label: 'Tostado Bar' },
      ],
    } as unknown as ClarificationData);

    expect(answers).toEqual([{ dimension: 'entity', value: BAR }]);
  });

  it('los montos dudosos se muestran en pesos a partir de los centavos', () => {
    const labels = clarificationOptions({
      dimension: 'price_amount',
      field: 'maxPriceCents',
      options: [1_000, 1_000_000],
    }).map((option) => option.label);

    expect(labels[0]).toMatch(/^\$\s?10$/);
    expect(labels[1]).toMatch(/^\$\s?10\.000$/);
    expect(answerLabel({ dimension: 'price_amount', value: 1_000_000 })).toBe(labels[1]);
  });
});
