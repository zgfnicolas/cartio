import { describe, expect, it } from 'vitest';

import {
  addStatus,
  assistantErrorInfo,
  availableRefinements,
  buildHistory,
  phaseMessage,
  searchSummary,
  STARTER_BATCH_COUNT,
  STARTER_QUESTIONS_VISIBLE,
  starterQuestionBatch,
  starterQuestions,
  turnLabel,
  type AssistantTurn,
} from './assistant-turns';

const empty = { steps: [], tools: [] };

describe('addStatus', () => {
  it('suma un paso por cada herramienta o fase nueva, con el texto del servidor', () => {
    const first = addStatus(empty, { phase: 'searching', tool: 'search_dishes' });
    const second = addStatus(first, { phase: 'generating' });

    expect(second.steps.map((step) => step.label)).toEqual([
      'Buscando platos en los menús…',
      'Preparando una respuesta con esos resultados…',
    ]);
    expect(second.tools).toEqual(['search_dishes']);
  });

  it('no repite un paso igual al anterior', () => {
    let trace = addStatus(empty, { phase: 'searching', tool: 'search_review_insights' });
    trace = addStatus(trace, { phase: 'searching', tool: 'search_review_insights' });

    expect(trace.steps).toHaveLength(1);
  });

  it('una herramienta que vuelve sin ser consecutiva es otro paso pero no repite la fuente', () => {
    let trace = addStatus(empty, { phase: 'searching', tool: 'search_dishes' });
    trace = addStatus(trace, { phase: 'searching', tool: 'search_review_insights' });
    trace = addStatus(trace, { phase: 'searching', tool: 'search_dishes' });

    expect(trace.steps).toHaveLength(3);
    expect(trace.tools).toEqual(['search_dishes', 'search_review_insights']);
  });

  it('una búsqueda sin herramienta usa el texto genérico y no suma fuentes', () => {
    const trace = addStatus(empty, { phase: 'searching' });

    expect(trace.steps).toEqual([
      { key: 'searching', label: 'Buscando en comercios, platos y reseñas de Cartio…' },
    ]);
    expect(trace.tools).toEqual([]);
  });
});

describe('searchSummary', () => {
  it.each([
    [[], 'Buscó en Cartio'],
    [['search_dishes'], 'Buscó en menús'],
    [['search_dishes', 'search_review_insights'], 'Buscó en menús y reseñas'],
    [
      ['search_dishes', 'search_review_insights', 'search_merchants'],
      'Buscó en menús, reseñas y comercios',
    ],
    [['get_merchant_details'], 'Buscó en fichas de comercios'],
    [
      ['get_menu', 'compare_merchants', 'find_rewards'],
      'Buscó en cartas, comparaciones y recompensas',
    ],
    [['resolve_place', 'list_vocabulary'], 'Buscó en zonas y el catálogo'],
    [['my_favorites', 'my_stamps'], 'Buscó en tus favoritos y tus sellos'],
  ] as const)('con %j dice "%s"', (tools, expected) => {
    expect(searchSummary(tools)).toBe(expected);
  });
});

describe('phaseMessage', () => {
  it('sin fase dice que está conectando y la herramienta solo se informa al buscar', () => {
    expect(phaseMessage(undefined)).toBe('Conectando con el asistente…');
    expect(phaseMessage('generating', 'search_review_insights')).toBe(
      'Preparando una respuesta con esos resultados…',
    );
  });
});

const MERCHANT = '11111111-1111-4111-8111-111111111111';
const ITEM = '33333333-3333-4333-8333-333333333333';

const replyTurn = (
  id: string,
  overrides: Partial<Extract<AssistantTurn, { state: 'reply' }>> = {},
): Extract<AssistantTurn, { state: 'reply' }> => ({
  id,
  question: `pregunta ${id}`,
  state: 'reply',
  message: 'Listo',
  recommendations: [
    {
      merchantId: MERCHANT,
      slug: 'cafe-sur',
      name: 'Café Sur',
      href: '/comercios/cafe-sur',
      reviews: [],
      menuItem: {
        menuItemId: ITEM,
        name: 'Café',
        description: null,
        priceCents: 1000,
        averageScore: null,
        reviewCount: 0,
        adjustedScore: 3,
      },
    },
  ],
  steps: [],
  tools: [],
  ...overrides,
});

describe('buildHistory (#278)', () => {
  it('lleva solo las vueltas terminadas, con ids y criterios del servidor', () => {
    const history = buildHistory([
      replyTurn('1', { criteria: { kind: 'dish', openNow: true } }),
      { id: '2', question: 'algo', state: 'error', error: assistantErrorInfo('network_error') },
      {
        id: '3',
        question: 'otra',
        state: 'abstention',
        message: 'No encontré eso en Cartio',
        steps: [],
        tools: [],
      },
      { id: '4', question: 'algo para comer', state: 'cancelled' },
    ]);

    expect(history).toEqual([
      {
        question: 'pregunta 1',
        outcome: 'reply',
        merchantIds: [MERCHANT],
        menuItemIds: [ITEM],
        criteria: { kind: 'dish', openNow: true },
      },
      { question: 'otra', outcome: 'abstention' },
    ]);
  });

  it('recuerda la dimensión de una repregunta', () => {
    const history = buildHistory([
      {
        id: '1',
        question: 'algo para comer',
        state: 'clarification',
        clarification: { dimension: 'sort', options: ['price_asc', 'score'] },
        steps: [],
        tools: [],
      },
    ]);

    expect(history).toEqual([
      { question: 'algo para comer', outcome: 'clarification', dimension: 'sort' },
    ]);
  });

  it('se queda con las últimas 3 vueltas, de la más vieja a la más nueva', () => {
    const history = buildHistory(['1', '2', '3', '4', '5'].map((id) => replyTurn(id)));

    expect(history.map((turn) => turn.question)).toEqual([
      'pregunta 3',
      'pregunta 4',
      'pregunta 5',
    ]);
  });
});

describe('availableRefinements (#278)', () => {
  it('ofrece los dos refinamientos sobre una respuesta sin filtros', () => {
    expect(availableRefinements(replyTurn('1'))).toEqual(['cheaper', 'open_now']);
  });

  it('oculta el que ya se aplicó, por los criterios o por el chip tocado', () => {
    expect(
      availableRefinements(replyTurn('1', { criteria: { kind: 'dish', sort: 'price_asc' } })),
    ).toEqual(['open_now']);
    expect(
      availableRefinements(replyTurn('1', { followUp: { kind: 'refine', refine: 'open_now' } })),
    ).toEqual(['cheaper']);
  });

  it('rn31 ofrece "near" solo cuando hay ubicación activa y no se buscó por cercanía (#279)', () => {
    expect(availableRefinements(replyTurn('1'), true)).toEqual(['cheaper', 'open_now', 'near']);
    expect(
      availableRefinements(replyTurn('1', { criteria: { kind: 'merchant', near: true } }), true),
    ).toEqual(['cheaper', 'open_now']);
    expect(
      availableRefinements(replyTurn('1', { followUp: { kind: 'refine', refine: 'near' } }), true),
    ).toEqual(['cheaper', 'open_now']);
  });
});

describe('turnLabel (#278)', () => {
  it('muestra el texto del chip y, sin chip, la pregunta escrita', () => {
    expect(turnLabel({ question: 'un café' })).toBe('un café');
    expect(
      turnLabel({ question: 'un café', followUp: { kind: 'refine', refine: 'cheaper' } }),
    ).toBe('Más barato');
    expect(turnLabel({ question: 'un café', followUp: { kind: 'refine', refine: 'near' } })).toBe(
      'Cerca mío',
    );
    expect(
      turnLabel({
        question: 'algo',
        followUp: { kind: 'answer', answer: { dimension: 'type', value: 'cafe' } },
      }),
    ).toBe('Cafetería');
  });

  it('un comercio o una zona elegidos se llaman como en la base (#333)', () => {
    expect(
      turnLabel({
        question: 'algo en Tostado',
        followUp: {
          kind: 'answer',
          answer: { dimension: 'entity', value: '22222222-2222-4222-8222-222222222222' },
          label: 'Tostado Bar',
        },
      }),
    ).toBe('Tostado Bar');
    expect(
      turnLabel({
        question: 'algo',
        followUp: { kind: 'answer', answer: { dimension: 'place', value: 'costanera' } },
      }),
    ).toBe('Esta zona');
  });
});

describe('assistantErrorInfo (#278)', () => {
  it('rn31 el tope de tokens del cliente y el de "ocupado" tienen su propio aviso', () => {
    expect(assistantErrorInfo('assistant_token_limit', 429)).toMatchObject({
      canRetry: false,
      dailyLimit: true,
    });
    const busy = assistantErrorInfo('assistant_server_busy', 503);
    expect(busy).toMatchObject({ canRetry: false });
    expect(busy.message).not.toContain('un minuto');
  });

  it('rn31 el tope técnico de pedidos no se confunde con las 20 consultas', () => {
    const info = assistantErrorInfo('assistant_request_limit', 429);

    expect(info).toMatchObject({ canRetry: false, dailyLimit: true });
    expect(info.message).toContain('máximo de pedidos de hoy');
    expect(info.message).not.toContain('20 consultas');
  });
});

describe('starterQuestionBatch (#286)', () => {
  it('agrupa las 12 preguntas de ejemplo en 4 tandas de 3 y cicla al pasar el final', () => {
    expect(starterQuestions).toHaveLength(12);
    expect(STARTER_QUESTIONS_VISIBLE).toBe(3);
    expect(STARTER_BATCH_COUNT).toBe(4);

    const seen = new Set<string>();
    for (let index = 0; index < STARTER_BATCH_COUNT; index += 1) {
      const batch = starterQuestionBatch(index);
      expect(batch).toHaveLength(3);
      for (const question of batch) seen.add(question);
    }
    expect(seen.size).toBe(12);
    expect(starterQuestionBatch(4)).toEqual(starterQuestionBatch(0));
    expect(starterQuestionBatch(-1)).toEqual(starterQuestionBatch(3));
  });
});
