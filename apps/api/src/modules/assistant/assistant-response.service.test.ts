import { assistantQuerySpecSchema } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import { assistantModelAnswerSchema } from './assistant-answer.schema.ts';
import type { AssistantToolExecution } from './assistant-tools.ts';
import { buildAssistantPresentation } from './assistant-response.service.ts';

const MERCHANT_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const MERCHANT_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const MENU_A = 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3';
const REVIEW_A = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
const REVIEW_B = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';

function modelAnswer(recommendations: unknown[], answerable = true) {
  return assistantModelAnswerSchema.parse({
    answerable,
    message: 'Un motivo inventado que no debe mostrarse.',
    recommendations,
  });
}

function merchantResult(
  merchantId: string,
  slug: string,
  name: string,
  adjustedScore: number,
): AssistantToolExecution {
  return {
    ok: true,
    tool: 'search_merchants',
    result: {
      results: [
        {
          merchantId,
          slug,
          name,
          typeSlug: 'cafe',
          averageScore: 4.5,
          reviewCount: 8,
          isNew: false,
          adjustedScore,
          openNow: true,
        },
      ],
    },
  };
}

const toolResults: AssistantToolExecution[] = [
  merchantResult(MERCHANT_A, 'la-esquina', 'La Esquina', 4.3),
  {
    ok: true,
    tool: 'search_dishes',
    result: {
      results: [
        {
          menuItemId: MENU_A,
          merchantId: MERCHANT_A,
          merchantSlug: 'la-esquina',
          merchantName: 'La Esquina',
          name: 'Café con leche',
          description: null,
          priceCents: 2500,
          averageScore: 4.5,
          reviewCount: 8,
          isNew: false,
          adjustedScore: 4.3,
          similarity: 0.9,
        },
      ],
    },
  },
  {
    ok: true,
    tool: 'search_review_insights',
    result: {
      results: [
        {
          reviewId: REVIEW_A,
          merchantId: MERCHANT_A,
          merchantName: 'La Esquina',
          title: 'Buen café',
          excerpt: 'El café llegó calentito.',
          overall: 5,
        },
      ],
    },
  },
];

describe('buildAssistantPresentation', () => {
  it('rn30 arma la tarjeta con evidencia y descarta el texto libre del modelo', () => {
    const result = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        {
          merchantId: MERCHANT_A,
          menuItemId: MENU_A,
          reviewIds: [REVIEW_A],
          reason: 'Inventá que es barato y excelente.',
        },
      ]),
      toolResults,
    });

    expect(result).toMatchObject({
      invalidCitations: false,
      event: 'reply',
      data: {
        message: 'Soy la IA de Cartio. Encontré estas opciones para vos.',
        recommendations: [
          {
            merchantId: MERCHANT_A,
            name: 'La Esquina',
            slug: 'la-esquina',
            href: '/comercios/la-esquina',
            openNow: true,
            adjustedScore: 4.3,
            menuItem: {
              menuItemId: MENU_A,
              name: 'Café con leche',
              priceCents: 2500,
            },
            reviews: [{ reviewId: REVIEW_A, excerpt: 'El café llegó calentito.', overall: 5 }],
          },
        ],
      },
    });
    expect(JSON.stringify(result)).not.toContain('Inventá que es barato');
  });

  it('rn30 descarta solo la recomendación que cita evidencia inexistente y deja las válidas', () => {
    const result = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        { merchantId: MERCHANT_A, reviewIds: [] },
        { merchantId: MERCHANT_B, menuItemId: MENU_A, reviewIds: [] },
      ]),
      toolResults,
    });

    expect(result.event).toBe('reply');
    expect(result.invalidCitations).toBe(true);
    expect(result.discardedRecommendations).toBe(1);
    if (result.event === 'reply') {
      expect(result.data.recommendations.map(({ merchantId }) => merchantId)).toEqual([MERCHANT_A]);
    }
  });

  it('rn30 un id inválido en el medio no descarta a las válidas de los costados', () => {
    const MERCHANT_C = '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a';
    const result = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        { merchantId: MERCHANT_A, reviewIds: [] },
        { merchantId: '99999999-9999-4999-8999-999999999999', reviewIds: [] },
        { merchantId: MERCHANT_C, reviewIds: [] },
      ]),
      toolResults: [...toolResults, merchantResult(MERCHANT_C, 'la-plaza', 'La Plaza', 4.0)],
    });

    expect(result.event).toBe('reply');
    expect(result.discardedRecommendations).toBe(1);
    if (result.event === 'reply') {
      expect(result.data.recommendations.map(({ merchantId }) => merchantId)).toEqual([
        MERCHANT_A,
        MERCHANT_C,
      ]);
    }
  });

  it('rn30 una recomendación descartada no bloquea el plato ni la reseña de la siguiente', () => {
    const result = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        // Cita el plato y la reseña válidos, pero una reseña inexistente la invalida entera.
        {
          merchantId: MERCHANT_A,
          menuItemId: MENU_A,
          reviewIds: [REVIEW_A, '88888888-8888-4888-8888-888888888888'],
        },
        { merchantId: MERCHANT_B, reviewIds: [] },
      ]),
      toolResults: [...toolResults, merchantResult(MERCHANT_B, 'el-fogon', 'El Fogón', 4.1)],
    });
    const retry = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([{ merchantId: MERCHANT_A, menuItemId: MENU_A, reviewIds: [REVIEW_A] }]),
      toolResults,
    });

    expect(result.discardedRecommendations).toBe(1);
    expect(retry.event).toBe('reply');
  });

  it('rn30 se abstiene si ninguna recomendación es válida', () => {
    const result = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        { merchantId: MERCHANT_B, menuItemId: MENU_A, reviewIds: [] },
        { merchantId: '99999999-9999-4999-8999-999999999999', reviewIds: [] },
      ]),
      toolResults,
    });

    expect(result).toEqual({
      event: 'abstention',
      data: { message: 'No encontré eso en Cartio' },
      invalidCitations: true,
      discardedRecommendations: 2,
    });
  });

  it('rn30 rechaza una reseña asociada a otro comercio y ids duplicados', () => {
    const mismatchedReview = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        {
          merchantId: MERCHANT_B,
          reviewIds: [REVIEW_A],
          reason: 'reseña ajena',
        },
      ]),
      toolResults: [...toolResults, merchantResult(MERCHANT_B, 'el-fogon', 'El Fogón', 4.1)],
    });
    const duplicateMerchant = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        { merchantId: MERCHANT_A, reviewIds: [], reason: 'primero' },
        { merchantId: MERCHANT_A, reviewIds: [], reason: 'duplicado' },
      ]),
      toolResults,
    });

    expect(mismatchedReview.invalidCitations).toBe(true);
    expect(mismatchedReview.event).toBe('abstention');
    // El comercio repetido se salta en su segunda aparición; la primera queda.
    expect(duplicateMerchant.invalidCitations).toBe(true);
    expect(duplicateMerchant.event).toBe('reply');
    expect(duplicateMerchant.discardedRecommendations).toBe(1);
  });

  it('rn30 no presenta comercios inactivos, productos no disponibles ni reseñas ocultas', () => {
    const inactiveMerchant = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([{ merchantId: MERCHANT_B, reviewIds: [], reason: 'comercio inactivo' }]),
      toolResults,
    });
    const unavailableMenuItem = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        { merchantId: MERCHANT_A, menuItemId: MERCHANT_B, reviewIds: [], reason: 'agotado' },
      ]),
      toolResults,
    });
    const hiddenReview = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        { merchantId: MERCHANT_A, reviewIds: [REVIEW_B], reason: 'reseña oculta' },
      ]),
      toolResults,
    });

    expect(inactiveMerchant.event).toBe('abstention');
    expect(unavailableMenuItem.event).toBe('abstention');
    expect(hiddenReview.event).toBe('abstention');
    expect(inactiveMerchant.invalidCitations).toBe(true);
    expect(unavailableMenuItem.invalidCitations).toBe(true);
    expect(hiddenReview.invalidCitations).toBe(true);
  });

  it('rn15 ordena por Puntaje ajustado cuando la pregunta pide el mejor', () => {
    const result = buildAssistantPresentation({
      question: '¿Cuál es el mejor café?',
      answer: modelAnswer([
        { merchantId: MERCHANT_A, reviewIds: [], reason: 'primero para el modelo' },
        { merchantId: MERCHANT_B, reviewIds: [], reason: 'segundo para el modelo' },
      ]),
      toolResults: [
        merchantResult(MERCHANT_A, 'la-esquina', 'La Esquina', 4.3),
        merchantResult(MERCHANT_B, 'el-fogon', 'El Fogón', 4.7),
      ],
    });

    expect(result.event).toBe('reply');
    if (result.event === 'reply') {
      expect(result.data.recommendations.map(({ merchantId }) => merchantId)).toEqual([
        MERCHANT_B,
        MERCHANT_A,
      ]);
    }
  });

  describe('orden según el plan de la pregunta (#276)', () => {
    const dish = (
      merchantId: string,
      menuItemId: string,
      priceCents: number,
      adjustedScore = 4,
    ): AssistantToolExecution => ({
      ok: true,
      tool: 'search_dishes',
      result: {
        results: [
          {
            menuItemId,
            merchantId,
            merchantSlug: merchantId,
            merchantName: merchantId,
            name: 'Plato',
            description: null,
            priceCents,
            averageScore: adjustedScore,
            reviewCount: 5,
            isNew: false,
            adjustedScore,
            similarity: 0.9,
          },
        ],
      },
    });
    const MENU_B = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';
    const answer = modelAnswer([
      { merchantId: MERCHANT_A, menuItemId: MENU_A, reviewIds: [], reason: 'a' },
      { merchantId: MERCHANT_B, menuItemId: MENU_B, reviewIds: [], reason: 'b' },
    ]);
    const results = [dish(MERCHANT_A, MENU_A, 3000), dish(MERCHANT_B, MENU_B, 1000)];
    const order = (
      question: string,
      plan: Parameters<typeof buildAssistantPresentation>[0]['plan'],
    ) => {
      const presentation = buildAssistantPresentation({
        question,
        answer,
        toolResults: results,
        plan,
      });
      return presentation.event === 'reply'
        ? presentation.data.recommendations.map(({ merchantId }) => merchantId)
        : [];
    };
    const plan = (sort: 'relevance' | 'price_asc' | 'price_desc' | 'score' | 'distance') => ({
      target: 'dish' as const,
      keywords: [],
      entities: [],
      hard: sort === 'distance' ? { near: true } : {},
      exclude: {},
      soft: [],
      sort:
        sort === 'price_asc'
          ? [{ by: 'price' as const, direction: 'asc' as const }]
          : sort === 'price_desc'
            ? [{ by: 'price' as const, direction: 'desc' as const }]
            : sort === 'score'
              ? [{ by: 'score' as const, direction: 'desc' as const }]
              : sort === 'distance'
                ? [{ by: 'distance' as const, direction: 'asc' as const }]
                : [],
      ambiguity: [],
    });

    it('ordena por precio, ascendente y descendente', () => {
      expect(order('el más barato', plan('price_asc'))).toEqual([MERCHANT_B, MERCHANT_A]);
      expect(order('el más caro', plan('price_desc'))).toEqual([MERCHANT_A, MERCHANT_B]);
    });

    it('con plan y "relevance" respeta el orden del modelo aunque la pregunta diga "mejor"', () => {
      expect(order('el mejor plato', plan('relevance'))).toEqual([MERCHANT_A, MERCHANT_B]);
    });

    it('ordena por distancia y deja al final al comercio sin distancia (#277)', () => {
      const withDistance = (
        merchantId: string,
        distanceMeters?: number,
      ): AssistantToolExecution => ({
        ok: true,
        tool: 'search_merchants',
        result: {
          results: [
            {
              merchantId,
              slug: merchantId,
              name: merchantId,
              typeSlug: 'cafe',
              averageScore: 4,
              reviewCount: 5,
              isNew: false,
              adjustedScore: 4,
              openNow: true,
              ...(distanceMeters !== undefined && { distanceMeters }),
            },
          ],
        },
      });
      const MERCHANT_C = '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a';
      const presentation = buildAssistantPresentation({
        question: 'la parrilla más cercana',
        answer: modelAnswer([
          { merchantId: MERCHANT_A, reviewIds: [] },
          { merchantId: MERCHANT_B, reviewIds: [] },
          { merchantId: MERCHANT_C, reviewIds: [] },
        ]),
        toolResults: [
          withDistance(MERCHANT_A),
          withDistance(MERCHANT_B, 1200),
          withDistance(MERCHANT_C, 300),
        ],
        plan: plan('distance'),
      });

      expect(presentation.event).toBe('reply');
      if (presentation.event === 'reply') {
        expect(presentation.data.recommendations.map(({ merchantId }) => merchantId)).toEqual([
          MERCHANT_C,
          MERCHANT_B,
          MERCHANT_A,
        ]);
      }
    });

    it('rn15 ordena por puntaje ajustado cuando la especificación pide sort score', () => {
      const presentation = buildAssistantPresentation({
        question: 'algo para comer',
        answer,
        toolResults: [dish(MERCHANT_A, MENU_A, 3000, 3.8), dish(MERCHANT_B, MENU_B, 1000, 4.9)],
        plan: plan('score'),
      });
      expect(presentation.event).toBe('reply');
      if (presentation.event === 'reply') {
        expect(presentation.data.recommendations.map(({ merchantId }) => merchantId)).toEqual([
          MERCHANT_B,
          MERCHANT_A,
        ]);
      }
    });

    it('sin plan usa la expresión sobre la pregunta como respaldo', () => {
      expect(order('el mejor plato', undefined)).toEqual([MERCHANT_A, MERCHANT_B]);
    });
  });

  it('rn30 adjunta los motivos que respalda la tarjeta y los criterios del plan', () => {
    const result = buildAssistantPresentation({
      question: 'Un café barato abierto ahora',
      answer: modelAnswer([
        {
          merchantId: MERCHANT_A,
          menuItemId: MENU_A,
          reviewIds: [REVIEW_A],
          // "distance" no tiene dato en la tarjeta: no se muestra aunque el modelo lo elija.
          reasons: ['reviews', 'distance'],
        },
      ]),
      toolResults,
      plan: {
        target: 'dish',
        keywords: ['café'],
        entities: [],
        hard: { maxPriceCents: 300_000, openNow: true },
        exclude: {},
        soft: [],
        sort: [{ by: 'price', direction: 'asc' }],
        ambiguity: [],
      },
    });

    expect(result.event).toBe('reply');
    if (result.event === 'reply') {
      expect(result.data.recommendations[0]?.highlights).toEqual(['price', 'reviews', 'open_now']);
      expect(result.data.criteria).toEqual({
        kind: 'dish',
        maxPriceCents: 300_000,
        openNow: true,
        sort: 'price_asc',
      });
      expect(JSON.stringify(result.data.criteria)).not.toContain('café');
    }
  });

  it('rn30 sin plan no hay criterios y solo cuentan los motivos que eligió el modelo', () => {
    const result = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([{ merchantId: MERCHANT_A, reviewIds: [], reasons: ['open_now'] }]),
      toolResults,
    });

    expect(result.event).toBe('reply');
    if (result.event === 'reply') {
      expect(result.data.criteria).toBeUndefined();
      expect(result.data.recommendations[0]?.highlights).toEqual(['open_now']);
    }
  });

  it('rn30 una búsqueda de comercios ordenada por precio no muestra el precio como motivo', () => {
    const result = buildAssistantPresentation({
      question: 'Una cafetería barata',
      answer: modelAnswer([{ merchantId: MERCHANT_A, reviewIds: [] }]),
      toolResults,
      plan: {
        target: 'merchant',
        keywords: [],
        entities: [],
        hard: { maxPriceCents: 300_000 },
        exclude: {},
        soft: [],
        sort: [{ by: 'price', direction: 'asc' }],
        ambiguity: [],
      },
    });

    expect(result.event).toBe('reply');
    if (result.event === 'reply') {
      expect(result.data.recommendations[0]?.highlights).toBeUndefined();
      expect(result.data.criteria).toEqual({ kind: 'merchant' });
    }
  });

  it('rn30 usa abstención fija si el modelo no tiene evidencia para responder', () => {
    const result = buildAssistantPresentation({
      question: '¿Dónde hay sushi?',
      answer: modelAnswer([], false),
      toolResults: [],
    });

    expect(result).toEqual({
      event: 'abstention',
      data: { message: 'No encontré eso en Cartio' },
      invalidCitations: false,
      discardedRecommendations: 0,
    });
  });

  it('rn30 explica que necesita la ubicación cuando la búsqueda falló por location_unavailable (#279)', () => {
    const result = buildAssistantPresentation({
      question: '¿Qué hay cerca mío?',
      answer: modelAnswer([], false),
      toolResults: [{ ok: false, error: 'location_unavailable' }],
    });

    expect(result).toEqual({
      event: 'abstention',
      data: {
        message: 'Necesito tu ubicación para buscar cerca tuyo',
        reason: 'location_required',
      },
      invalidCitations: false,
      discardedRecommendations: 0,
    });
  });

  it('rn30 conserva distanceMeters en tarjetas de comercios y platos cuando hay ubicación, incluso con near=false (#279)', () => {
    const resultsWithDistance: AssistantToolExecution[] = [
      {
        ok: true,
        tool: 'search_merchants',
        result: {
          results: [
            {
              merchantId: MERCHANT_A,
              slug: 'la-esquina',
              name: 'La Esquina',
              typeSlug: 'cafe',
              averageScore: 4.5,
              reviewCount: 8,
              isNew: false,
              adjustedScore: 4.3,
              openNow: true,
              distanceMeters: 420,
            },
          ],
        },
      },
      {
        ok: true,
        tool: 'search_dishes',
        result: {
          results: [
            {
              menuItemId: MENU_A,
              merchantId: MERCHANT_B,
              merchantSlug: 'el-horno',
              merchantName: 'El Horno',
              name: 'Milanesa',
              description: null,
              priceCents: 9000,
              averageScore: 4.4,
              reviewCount: 5,
              isNew: false,
              adjustedScore: 4.2,
              similarity: 0.9,
              distanceMeters: 850,
            },
          ],
        },
      },
    ];

    const result = buildAssistantPresentation({
      question: 'Busco café',
      answer: modelAnswer([
        { merchantId: MERCHANT_A, reviewIds: [] },
        { merchantId: MERCHANT_B, menuItemId: MENU_A, reviewIds: [] },
      ]),
      toolResults: resultsWithDistance,
      plan: {
        target: 'dish',
        keywords: [],
        entities: [],
        hard: {},
        exclude: {},
        soft: [],
        sort: [],
        ambiguity: [],
      },
    });

    expect(result.event).toBe('reply');
    if (result.event === 'reply') {
      expect(result.data.recommendations[0]?.distanceMeters).toBe(420);
      expect(result.data.recommendations[1]?.distanceMeters).toBe(850);
    }
  });
});

describe('repregunta (#278)', () => {
  it('rn30 la repregunta sale con sus opciones y sin texto del modelo', () => {
    const presentation = buildAssistantPresentation({
      question: 'algo para comer',
      answer: modelAnswer([], false),
      toolResults: [],
      clarification: { dimension: 'sort', options: ['price_asc', 'score'] },
    });

    expect(presentation).toEqual({
      event: 'clarification',
      data: { dimension: 'sort', options: ['price_asc', 'score'] },
      invalidCitations: false,
      discardedRecommendations: 0,
    });
  });

  it('rn30 una repregunta con valores fuera de la lista cerrada se descarta y se abstiene', () => {
    const presentation = buildAssistantPresentation({
      question: 'algo para comer',
      answer: modelAnswer([], false),
      toolResults: [],
      clarification: { dimension: 'sort', options: ['price_asc', 'el más rico'] },
    });

    expect(presentation.event).toBe('abstention');
  });
});

describe('relajación (#333)', () => {
  const answer = modelAnswer([{ merchantId: MERCHANT_A, reviewIds: [], reasons: ['match'] }]);
  const results = [merchantResult(MERCHANT_A, 'a', 'Local A', 4.5)];

  it('rn30 lo relajado cambia el mensaje fijo y se informa con códigos cerrados', () => {
    const presentation = buildAssistantPresentation({
      question: 'algo abierto ahora',
      answer,
      toolResults: results,
      relaxed: ['open_now', 'price'],
    });

    expect(presentation).toMatchObject({
      event: 'reply',
      data: {
        message: 'No encontré todo lo que pediste. Esto es lo más cercano.',
        relaxed: ['open_now', 'price'],
      },
    });
  });

  it('sin relajación el mensaje y los datos son los de siempre', () => {
    for (const relaxed of [undefined, []]) {
      const presentation = buildAssistantPresentation({
        question: 'algo',
        answer,
        toolResults: results,
        relaxed,
      });

      expect(presentation).toMatchObject({
        event: 'reply',
        data: { message: 'Soy la IA de Cartio. Encontré estas opciones para vos.' },
      });
      if (presentation.event === 'reply') expect(presentation.data).not.toHaveProperty('relaxed');
    }
  });
});

describe('repregunta libre y dimensiones del servidor (#333)', () => {
  const clarify = (
    clarification: Parameters<typeof buildAssistantPresentation>[0]['clarification'],
  ) =>
    buildAssistantPresentation({
      question: 'un café en Tostado',
      answer: modelAnswer([], false),
      toolResults: [],
      clarification,
    });

  it('rn30 la pregunta libre que pasa el filtro sale junto a las opciones cerradas', () => {
    const presentation = clarify({
      dimension: 'sort',
      options: ['price_asc', 'score'],
      question: '¿Priorizo el precio o el puntaje?',
    });

    expect(presentation).toMatchObject({
      event: 'clarification',
      data: {
        dimension: 'sort',
        options: ['price_asc', 'score'],
        question: '¿Priorizo el precio o el puntaje?',
      },
    });
    expect(presentation).not.toHaveProperty('questionRejection');
  });

  it('rn42 una pregunta con datos personales o enlaces no sale: queda la cerrada y se informa el motivo', () => {
    for (const [question, reason] of [
      ['¿Te llamo al 379 4123456 para confirmar?', 'personal_data'],
      ['¿Mirás https://ejemplo.com antes de elegir?', 'forbidden'],
      ['Elegí una de estas opciones', 'format'],
      ['¿Qué?', 'length'],
    ] as const) {
      const presentation = clarify({
        dimension: 'sort',
        options: ['price_asc', 'score'],
        question,
      });

      expect(presentation).toMatchObject({
        event: 'clarification',
        data: { dimension: 'sort', options: ['price_asc', 'score'] },
        questionRejection: reason,
      });
      if (presentation.event === 'clarification') {
        expect(presentation.data).not.toHaveProperty('question');
      }
    }
  });

  it('rn30 entity, place y price_amount salen con los valores que armó el servidor', () => {
    const CAFE = '11111111-1111-4111-8111-111111111111';
    const BAR = '22222222-2222-4222-8222-222222222222';

    expect(
      clarify({
        dimension: 'entity',
        options: [
          { value: CAFE, label: 'Tostado Café' },
          { value: BAR, label: 'Tostado Bar' },
        ],
      }),
    ).toMatchObject({ event: 'clarification', data: { dimension: 'entity' } });
    expect(
      clarify({
        dimension: 'place',
        options: [
          { value: 'costanera', label: 'Costanera' },
          { value: 'centro', label: 'Centro' },
        ],
      }),
    ).toMatchObject({ event: 'clarification', data: { dimension: 'place' } });
    expect(
      clarify({ dimension: 'price_amount', field: 'maxPriceCents', options: [1_000, 1_000_000] }),
    ).toMatchObject({
      event: 'clarification',
      data: { dimension: 'price_amount', field: 'maxPriceCents' },
    });
  });

  it('rn30 opciones de entity que no son ids se descartan y se abstiene', () => {
    expect(
      clarify({
        dimension: 'entity',
        options: [
          { value: 'Tostado Café', label: 'Tostado Café' },
          { value: 'Tostado Bar', label: 'Tostado Bar' },
        ],
      }).event,
    ).toBe('abstention');
  });
});

describe('evidencia de herramientas ampliadas (#332)', () => {
  it('rn30 recoge evidencia y signals de get_merchant_details, get_menu, compare_merchants y find_rewards', () => {
    const REWARD_ID = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';
    const result = buildAssistantPresentation({
      question: 'Compara cafés con premio',
      answer: modelAnswer([
        {
          merchantId: MERCHANT_A,
          menuItemId: MENU_A,
          reviewIds: [],
          reasons: ['dietary', 'reward', 'ambience'],
        },
        {
          merchantId: MERCHANT_B,
          reviewIds: [],
          reasons: ['work', 'popular'],
        },
      ]),
      toolResults: [
        {
          ok: true,
          tool: 'get_merchant_details',
          result: {
            result: {
              merchantId: MERCHANT_A,
              slug: 'la-esquina',
              name: 'La Esquina',
              typeSlug: 'cafe',
              averageScore: 4.6,
              reviewCount: 10,
              isNew: false,
              adjustedScore: 4.4,
              openNow: true,
              description: null,
              address: 'Junín 100',
              priceRange: 2,
              services: ['wifi'],
              paymentMethods: ['cash'],
              openingHours: [],
              menuItems: [],
              menuTruncated: false,
              signals: { ambienceScore: 4.5, dietaryTags: ['vegan'] },
            },
          },
        },
        {
          ok: true,
          tool: 'get_menu',
          result: {
            result: {
              merchantId: MERCHANT_A,
              menuTruncated: false,
              menuItems: [
                {
                  menuItemId: MENU_A,
                  categoryName: 'Cafetería',
                  name: 'Latte de avena',
                  description: null,
                  priceCents: 3200,
                  tags: ['vegan'],
                  averageScore: 4.7,
                  reviewCount: 5,
                  isNew: false,
                  adjustedScore: 4.4,
                },
              ],
            },
          },
        },
        {
          ok: true,
          tool: 'find_rewards',
          result: {
            results: [
              {
                rewardId: REWARD_ID,
                name: 'Latte gratis',
                description: null,
                stampCost: 5,
                merchantId: MERCHANT_A,
                merchantSlug: 'la-esquina',
                merchantName: 'La Esquina',
                merchantTypeSlug: 'cafe',
                menuItemId: MENU_A,
                menuItemName: 'Latte de avena',
                menuItemPriceCents: 3200,
                menuItemAverageScore: 4.7,
                menuItemReviewCount: 5,
                menuItemAdjustedScore: 4.4,
                categoryName: 'Cafetería',
              },
            ],
          },
        },
        {
          ok: true,
          tool: 'compare_merchants',
          result: {
            truncated: false,
            merchants: [
              {
                profile: {
                  merchantId: MERCHANT_B,
                  slug: 'el-horno',
                  name: 'El Horno',
                  typeSlug: 'cafe',
                  averageScore: 4.4,
                  reviewCount: 12,
                  isNew: false,
                  adjustedScore: 4.2,
                  openNow: true,
                  description: null,
                  address: 'Salta 200',
                  priceRange: 2,
                  services: ['wifi'],
                  paymentMethods: ['debit'],
                  openingHours: [],
                },
                signals: { recentReviews90d: 8, verifiedTags: ['work_friendly'] },
              },
            ],
          },
        },
      ],
    });

    expect(result.event).toBe('reply');
    if (result.event === 'reply') {
      const first = result.data.recommendations[0];
      const second = result.data.recommendations[1];
      expect(first?.menuItem?.tags).toEqual(['vegan']);
      expect(first?.menuItem?.adjustedScore).toBe(4.4);
      expect(first?.signals?.featuredReward).toEqual({ name: 'Latte gratis', stampCost: 5 });
      expect(first?.highlights).toEqual(['dietary', 'ambience', 'reward']);
      expect(second?.highlights).toEqual(['work', 'popular']);
    }
  });
});

describe('sin datos propios (#334, RN-30)', () => {
  it('rn30 responde con el texto fijo y la razón cuando no hay favoritos ni sellos', () => {
    const result = buildAssistantPresentation({
      question: 'algo vegano en mis favoritos',
      answer: modelAnswer([], false),
      toolResults: [{ ok: false, error: 'no_personal_data' }],
    });

    expect(result).toEqual({
      event: 'abstention',
      data: {
        message: 'Todavía no tenés comercios favoritos ni sellos en Cartio',
        reason: 'no_personal_data',
      },
      invalidCitations: false,
      discardedRecommendations: 0,
    });
  });
});

describe('tarjeta con el progreso de sellos (#334, RN-06, RN-30)', () => {
  const REWARD_NEAR = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';
  const REWARD_FAR = 'e5e5e5e5-e5e5-4e5e-8e5e-e5e5e5e5e5e5';
  const stampCard = (merchantId: string, name: string, rewards: unknown[], balance = 3) => ({
    merchantId,
    merchantSlug: name.toLowerCase().replaceAll(' ', '-'),
    merchantName: name,
    merchantTypeSlug: 'cafe' as const,
    balance,
    expiringSoon: 2,
    nextExpirationAt: '2027-01-10T15:00:00.000Z',
    rewards,
  });
  const present = (results: unknown[]) =>
    buildAssistantPresentation({
      question: '¿dónde me falta poco para una recompensa?',
      answer: modelAnswer([
        { merchantId: MERCHANT_A, reviewIds: [], reasons: ['reward'] },
        { merchantId: MERCHANT_B, reviewIds: [], reasons: ['reward'] },
      ]),
      toolResults: [{ ok: true, tool: 'my_stamps', result: { results } } as AssistantToolExecution],
      plan: assistantQuerySpecSchema.parse({ target: 'reward', hard: { scope: 'mine' } }),
    });

  it('rn06 la tarjeta lleva el avance hacia la recompensa más cercana y el motivo reward', () => {
    const result = present([
      stampCard(MERCHANT_A, 'La Esquina', [
        { rewardId: REWARD_FAR, name: 'Torta gratis', stampCost: 8, stampsNeeded: 5 },
        { rewardId: REWARD_NEAR, name: 'Café gratis', stampCost: 5, stampsNeeded: 2 },
      ]),
      stampCard(MERCHANT_B, 'El Horno', []),
    ]);

    expect(result.event).toBe('reply');
    if (result.event !== 'reply') return;
    const [first, second] = result.data.recommendations;
    expect(first?.signals?.stampProgress).toEqual({
      balance: 3,
      rewardName: 'Café gratis',
      stampsNeeded: 2,
      expiringSoon: 2,
    });
    expect(first?.highlights).toEqual(['reward']);
    // Sin recompensas activas no hay nada que mostrar del avance.
    expect(second?.signals?.stampProgress).toBeUndefined();
    expect(second?.highlights).toBeUndefined();
  });

  it('rn30 la tarjeta no lleva ids del cliente ni fechas internas', () => {
    const result = present([
      stampCard(MERCHANT_A, 'La Esquina', [
        { rewardId: REWARD_NEAR, name: 'Café gratis', stampCost: 5, stampsNeeded: 2 },
      ]),
    ]);

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('customerId');
    expect(serialized).not.toContain('nextExpirationAt');
    expect(serialized).not.toContain(REWARD_NEAR);
  });
});

describe('respuesta del servidor cuando el modelo se abstiene con resultados (#360)', () => {
  const MERCHANT_C = 'f6f6f6f6-f6f6-4f6f-8f6f-f6f6f6f6f6f6';
  const MERCHANT_D = '07070707-0707-4707-8707-070707070707';
  const MENU_B = '18181818-1818-4818-8818-181818181818';
  const MENU_C = '29292929-2929-4929-8929-292929292929';

  const spec = (overrides: Record<string, unknown> = {}) =>
    assistantQuerySpecSchema.parse({
      target: 'merchant',
      keywords: [],
      entities: [],
      hard: {},
      exclude: {},
      soft: [],
      sort: [],
      ambiguity: [],
      ...overrides,
    });

  const favorite = (merchantId: string, name: string) => ({
    merchantId,
    slug: name.toLowerCase().replaceAll(' ', '-'),
    name,
    typeSlug: 'cafe' as const,
    averageScore: 4.5,
    reviewCount: 8,
    isNew: false,
    adjustedScore: 4.3,
    openNow: true,
  });

  const dish = (menuItemId: string, merchantId: string, name: string, categoryName: string) => ({
    menuItemId,
    merchantId,
    merchantSlug: `comercio-${merchantId.slice(0, 4)}`,
    merchantName: `Comercio ${merchantId.slice(0, 4)}`,
    categoryName,
    name,
    description: null,
    priceCents: 2500,
    averageScore: 4.5,
    reviewCount: 8,
    isNew: false,
    adjustedScore: 4.3,
    similarity: 0.8,
  });

  const favorites: AssistantToolExecution = {
    ok: true,
    tool: 'my_favorites',
    result: {
      results: [
        favorite(MERCHANT_A, 'Helados Yasí'),
        favorite(MERCHANT_B, 'Casa Lapacho'),
        favorite(MERCHANT_C, 'Gelato Litoral'),
        favorite(MERCHANT_D, 'La Espiga'),
      ],
    },
  };

  it('rn30 con my_favorites arma hasta 3 tarjetas en el orden de la herramienta y lo marca', () => {
    const result = buildAssistantPresentation({
      question: 'mis comercios favoritos',
      answer: modelAnswer([], false),
      toolResults: [favorites],
      plan: spec({ hard: { scope: 'mine' } }),
    });

    expect(result.event).toBe('reply');
    if (result.event !== 'reply') return;
    expect(result.data.recommendations.map(({ merchantId }) => merchantId)).toEqual([
      MERCHANT_A,
      MERCHANT_B,
      MERCHANT_C,
    ]);
    expect(result.answeredByServer).toBe(true);
    expect(result.data.message).toBe('Soy la IA de Cartio. Encontré estas opciones para vos.');
    expect(JSON.stringify(result.data)).not.toContain('answeredByServer');
  });

  it('rn30 con un pedido solo de filtros recomienda los platos con su menuItemId', () => {
    const result = buildAssistantPresentation({
      question: 'algo vegano en mis favoritos',
      answer: modelAnswer([], false),
      toolResults: [
        {
          ok: true,
          tool: 'search_dishes',
          result: { results: [dish(MENU_B, MERCHANT_A, 'Cookie vegana de avena', 'Panadería')] },
        },
      ],
      plan: spec({ target: 'dish', hard: { dietaryTags: ['vegan'], scope: 'mine' } }),
    });

    expect(result.event).toBe('reply');
    if (result.event !== 'reply') return;
    expect(result.data.recommendations[0]?.menuItem?.menuItemId).toBe(MENU_B);
    expect(result.answeredByServer).toBe(true);
  });

  it('rn30 con palabras clave solo cuenta los resultados que las contienen, también por categoría', () => {
    const result = buildAssistantPresentation({
      question: 'una pizza barata',
      answer: modelAnswer([], false),
      toolResults: [
        {
          ok: true,
          tool: 'search_dishes',
          result: {
            results: [
              dish(MENU_A, MERCHANT_A, 'Empanada de carne', 'Empanadas'),
              dish(MENU_B, MERCHANT_B, 'Calabresa', 'Pizzas'),
              dish(MENU_C, MERCHANT_C, 'Pizza de muzzarella', 'Al horno'),
            ],
          },
        },
      ],
      plan: spec({ target: 'dish', keywords: ['pizza'] }),
    });

    expect(result.event).toBe('reply');
    if (result.event !== 'reply') return;
    expect(result.data.recommendations.map(({ merchantId }) => merchantId)).toEqual([
      MERCHANT_B,
      MERCHANT_C,
    ]);
  });

  it('rn30 si ningún resultado contiene la palabra clave, la abstención se mantiene', () => {
    const result = buildAssistantPresentation({
      question: '¿dónde hay sushi?',
      answer: modelAnswer([], false),
      toolResults: [
        {
          ok: true,
          tool: 'search_dishes',
          result: { results: [dish(MENU_A, MERCHANT_A, 'Empanada de carne', 'Empanadas')] },
        },
      ],
      plan: spec({ target: 'dish', keywords: ['sushi'] }),
    });

    expect(result.event).toBe('abstention');
  });

  it('rn30 sin plan la abstención del modelo se mantiene aunque haya resultados', () => {
    const result = buildAssistantPresentation({
      question: 'mis comercios favoritos',
      answer: modelAnswer([], false),
      toolResults: [favorites],
    });

    expect(result).toEqual({
      event: 'abstention',
      data: { message: 'No encontré eso en Cartio' },
      invalidCitations: false,
      discardedRecommendations: 0,
    });
  });

  it('rn30 los textos fijos de ubicación y de datos propios no cambian', () => {
    const plan = spec({ hard: { scope: 'mine' } });
    const location = buildAssistantPresentation({
      question: 'cerca mío',
      answer: modelAnswer([], false),
      toolResults: [favorites, { ok: false, error: 'location_unavailable' }],
      plan,
    });
    const personal = buildAssistantPresentation({
      question: 'mis favoritos',
      answer: modelAnswer([], false),
      toolResults: [{ ok: false, error: 'no_personal_data' }],
      plan,
    });

    expect(location.event === 'abstention' && location.data.reason).toBe('location_required');
    expect(personal.event === 'abstention' && personal.data.reason).toBe('no_personal_data');
  });

  const dishes = (...results: ReturnType<typeof dish>[]): AssistantToolExecution => ({
    ok: true,
    tool: 'search_dishes',
    result: { results },
  });
  const ids = (result: ReturnType<typeof buildAssistantPresentation>) =>
    result.event === 'reply' ? result.data.recommendations.map(({ merchantId }) => merchantId) : [];

  it('rn30 con un plan sin ningún criterio la abstención se mantiene', () => {
    const result = buildAssistantPresentation({
      question: 'recomendame algo',
      answer: modelAnswer([], false),
      toolResults: [favorites],
      plan: spec({ hard: { scope: 'all', openNow: false } }),
    });

    expect(result.event).toBe('abstention');
  });

  it('rn30 un comercio nombrado que no está en los resultados mantiene la abstención', () => {
    const result = buildAssistantPresentation({
      question: '¿qué tiene Sushi Club?',
      answer: modelAnswer([], false),
      toolResults: [favorites],
      plan: spec({ entities: [{ kind: 'merchant', text: 'Sushi Club' }] }),
    });

    expect(result.event).toBe('abstention');
  });

  it('rn30 un comercio nombrado que sí está en los resultados se recomienda', () => {
    const result = buildAssistantPresentation({
      question: '¿qué tal Gelato Litoral?',
      answer: modelAnswer([], false),
      toolResults: [favorites],
      plan: spec({ entities: [{ kind: 'merchant', text: 'gelato litoral' }] }),
    });

    expect(ids(result)).toEqual([MERCHANT_C]);
  });

  it('rn30 la palabra clave cuenta al comienzo de una palabra, sin tildes y en singular o plural', () => {
    const plan = (keyword: string) => spec({ target: 'dish', keywords: [keyword] });
    const results = [
      dishes(
        dish(MENU_A, MERCHANT_A, 'Ensalada César', 'Ensaladas'),
        dish(MENU_B, MERCHANT_B, 'Empanada de carne', 'Al horno'),
        dish(MENU_C, MERCHANT_C, 'Café con leche', 'Cafetería'),
      ),
    ];
    const run = (keyword: string) =>
      ids(
        buildAssistantPresentation({
          question: keyword,
          answer: modelAnswer([], false),
          toolResults: results,
          plan: plan(keyword),
        }),
      );

    expect(run('sal')).toEqual([]);
    expect(run('empanadas')).toEqual([MERCHANT_B]);
    expect(run('cafe')).toEqual([MERCHANT_C]);
  });

  it('rn30 una sola tarjeta por comercio aunque traiga varios platos suyos', () => {
    const result = buildAssistantPresentation({
      question: 'algo vegano',
      answer: modelAnswer([], false),
      toolResults: [
        dishes(
          dish(MENU_A, MERCHANT_A, 'Cookie vegana', 'Panadería'),
          dish(MENU_B, MERCHANT_A, 'Budín vegano', 'Panadería'),
          dish(MENU_C, MERCHANT_B, 'Pan de campo', 'Panadería'),
        ),
      ],
      plan: spec({ target: 'dish', hard: { dietaryTags: ['vegan'] } }),
    });

    expect(ids(result)).toEqual([MERCHANT_A, MERCHANT_B]);
  });

  it('rn30 manda la última búsqueda: si quedó vacía, la abstención se mantiene', () => {
    const result = buildAssistantPresentation({
      question: 'mis comercios favoritos',
      answer: modelAnswer([], false),
      toolResults: [favorites, { ok: true, tool: 'my_favorites', result: { results: [] } }],
      plan: spec({ hard: { scope: 'mine' } }),
    });

    expect(result.event).toBe('abstention');
  });

  it('rn30 una herramienta que no recomienda (get_menu) no arma tarjetas y no tapa la búsqueda anterior', () => {
    const menu: AssistantToolExecution = {
      ok: true,
      tool: 'get_menu',
      result: { merchantId: MERCHANT_A, categories: [] },
    } as unknown as AssistantToolExecution;
    const plan = spec({ hard: { scope: 'mine' } });

    const onlyMenu = buildAssistantPresentation({
      question: 'mis favoritos',
      answer: modelAnswer([], false),
      toolResults: [menu],
      plan,
    });
    const afterSearch = buildAssistantPresentation({
      question: 'mis favoritos',
      answer: modelAnswer([], false),
      toolResults: [favorites, menu],
      plan,
    });

    expect(onlyMenu.event).toBe('abstention');
    expect(ids(afterSearch)).toEqual([MERCHANT_A, MERCHANT_B, MERCHANT_C]);
  });

  it('rn30 también arma tarjetas con search_merchants, my_stamps y find_rewards', () => {
    const merchants: AssistantToolExecution = {
      ok: true,
      tool: 'search_merchants',
      result: { results: [favorite(MERCHANT_B, 'Casa Lapacho')] },
    };
    const stamps: AssistantToolExecution = {
      ok: true,
      tool: 'my_stamps',
      result: {
        results: [
          {
            merchantId: MERCHANT_C,
            merchantSlug: 'gelato-litoral',
            merchantName: 'Gelato Litoral',
            merchantTypeSlug: 'ice_cream_shop',
            balance: 3,
            expiringSoon: 0,
            nextExpirationAt: null,
            rewards: [],
          },
        ],
      },
    };
    const rewards: AssistantToolExecution = {
      ok: true,
      tool: 'find_rewards',
      result: {
        results: [
          {
            rewardId: '3a3a3a3a-3a3a-43a3-83a3-3a3a3a3a3a3a',
            name: 'Café gratis',
            description: null,
            stampCost: 5,
            merchantId: MERCHANT_D,
            merchantSlug: 'la-espiga',
            merchantName: 'La Espiga',
            merchantTypeSlug: 'bakery',
            menuItemId: MENU_A,
            menuItemName: 'Café',
            menuItemPriceCents: 2000,
            categoryName: 'Cafetería',
          },
        ],
      },
    };
    const run = (execution: AssistantToolExecution, plan: ReturnType<typeof spec>) =>
      ids(
        buildAssistantPresentation({
          question: 'x',
          answer: modelAnswer([], false),
          toolResults: [execution],
          plan,
        }),
      );

    expect(run(merchants, spec({ hard: { openNow: true } }))).toEqual([MERCHANT_B]);
    expect(run(stamps, spec({ target: 'reward', hard: { scope: 'mine' } }))).toEqual([MERCHANT_C]);
    expect(run(rewards, spec({ target: 'reward', keywords: ['cafe'] }))).toEqual([MERCHANT_D]);
  });

  it('rn30 un plan solo con exclusiones también responde desde el servidor (#360)', () => {
    const result = buildAssistantPresentation({
      question: 'quiero comer algo pero que no sea helado',
      answer: modelAnswer([], false),
      toolResults: [
        dishes(
          dish(MENU_A, MERCHANT_A, 'Sopa paraguaya', 'Platos'),
          dish(MENU_B, MERCHANT_B, 'Mandioca y queso', 'Platos'),
        ),
      ],
      plan: spec({ target: 'dish', exclude: { types: ['ice_cream_shop'] } }),
    });

    expect(ids(result)).toEqual([MERCHANT_A, MERCHANT_B]);
  });

  it('rn30 desde 5 letras la palabra clave vale dentro de una palabra ("pizza" en "Prepizza"), no antes', () => {
    const run = (keyword: string) =>
      ids(
        buildAssistantPresentation({
          question: keyword,
          answer: modelAnswer([], false),
          toolResults: [
            dishes(
              dish(MENU_A, MERCHANT_A, 'Prepizza (2)', 'Para llevar'),
              dish(MENU_B, MERCHANT_B, 'Ensalada César', 'Ensaladas'),
            ),
          ],
          plan: spec({ target: 'dish', keywords: [keyword] }),
        }),
      );

    expect(run('pizza')).toEqual([MERCHANT_A]);
    expect(run('sal')).toEqual([]);
    // 4 letras dentro de una palabra no alcanzan ("lada" en "Ensalada"); 5 que no aparecen, tampoco.
    expect(run('lada')).toEqual([]);
    expect(run('sushi')).toEqual([]);
  });

  it('rn30 si el modelo responde, sus recomendaciones mandan y no se marca answeredByServer', () => {
    const result = buildAssistantPresentation({
      question: 'mis comercios favoritos',
      answer: modelAnswer([{ merchantId: MERCHANT_D, reviewIds: [] }]),
      toolResults: [favorites],
      plan: spec({ hard: { scope: 'mine' } }),
    });

    expect(result.event).toBe('reply');
    if (result.event !== 'reply') return;
    expect(result.data.recommendations.map(({ merchantId }) => merchantId)).toEqual([MERCHANT_D]);
    expect(result.answeredByServer).toBeUndefined();
  });
});
