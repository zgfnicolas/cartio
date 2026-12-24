import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ASSISTANT_TOOL_NAMES,
  assistantQueryRequestSchema,
  assistantRecommendationSignalsSchema,
  assistantStreamEventSchema,
} from './assistant.ts';

describe('assistantQueryRequestSchema', () => {
  it('acepta una pregunta y ubicación válidas y recorta la pregunta', () => {
    assert.deepEqual(
      assistantQueryRequestSchema.parse({
        question: '  ¿Dónde hay buen café?  ',
        location: { longitude: -58.38, latitude: -34.6 },
      }),
      {
        question: '¿Dónde hay buen café?',
        location: { longitude: -58.38, latitude: -34.6 },
      },
    );
  });

  it('rechaza preguntas vacías, demasiado largas o con NUL', () => {
    for (const question of ['', ' ', 'x'.repeat(501), 'pregunta\0maliciosa']) {
      assert.equal(assistantQueryRequestSchema.safeParse({ question }).success, false);
    }
  });

  it('rechaza campos extra y coordenadas fuera de rango', () => {
    assert.equal(
      assistantQueryRequestSchema.safeParse({
        question: '¿Qué hay?',
        customerId: 'falso',
      }).success,
      false,
    );
    assert.equal(
      assistantQueryRequestSchema.safeParse({
        question: '¿Qué hay?',
        location: { longitude: 181, latitude: 0 },
      }).success,
      false,
    );
  });
});

describe('assistantStreamEventSchema', () => {
  const eventId = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
  const merchantId = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';

  it('rn30 acepta las 11 herramientas solo mientras se busca y rechaza legadas o desconocidas', () => {
    const status = (data: unknown) =>
      assistantStreamEventSchema.safeParse({ id: eventId, event: 'status', data }).success;

    for (const tool of ASSISTANT_TOOL_NAMES) {
      assert.equal(status({ phase: 'searching', tool }), true);
    }
    assert.equal(status({ phase: 'searching' }), true);
    assert.equal(status({ phase: 'searching', tool: 'search_menu_items' }), false);
    assert.equal(status({ phase: 'searching', tool: 'search_reviews' }), false);
    assert.equal(status({ phase: 'searching', tool: 'get_merchant' }), false);
    assert.equal(status({ phase: 'searching', tool: 'delete_everything' }), false);
    assert.equal(status({ phase: 'searching', tool: 'my_favorites' }), true);
    assert.equal(status({ phase: 'searching', tool: 'my_stamps' }), true);
    // Ninguna herramienta personal recibe el id del cliente: las 11 son las únicas aceptadas.
    assert.equal(ASSISTANT_TOOL_NAMES.length, 11);
    assert.equal(status({ phase: 'generating', tool: 'search_dishes' }), false);
    assert.equal(status({ phase: 'validating', tool: 'search_merchants' }), false);
    assert.equal(status({ phase: 'searching', tool: 'search_dishes', extra: 1 }), false);
  });

  it('valida el framing tipado de estado y respuesta del servidor', () => {
    assert.equal(
      assistantStreamEventSchema.safeParse({
        id: eventId,
        event: 'status',
        data: { phase: 'searching' },
      }).success,
      true,
    );
    assert.equal(
      assistantStreamEventSchema.safeParse({
        id: eventId,
        event: 'reply',
        data: {
          message: 'Soy la IA de Cartio. Encontré estas opciones para vos.',
          recommendations: [
            {
              merchantId,
              slug: 'la-esquina',
              name: 'La Esquina',
              href: '/comercios/la-esquina',
              averageScore: 4.5,
              reviewCount: 8,
              adjustedScore: 4.3,
              menuItem: {
                menuItemId: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
                name: 'Café con leche',
                description: null,
                priceCents: 2500,
                averageScore: 4.5,
                reviewCount: 8,
                adjustedScore: 4.3,
              },
              reviews: [],
            },
          ],
        },
      }).success,
      true,
    );
  });

  it('rechaza tarjetas con campos extra o links que no son fichas internas', () => {
    const result = assistantStreamEventSchema.safeParse({
      id: eventId,
      event: 'reply',
      data: {
        message: 'Soy la IA de Cartio. Encontré estas opciones para vos.',
        recommendations: [
          {
            merchantId,
            slug: 'la-esquina',
            name: 'La Esquina',
            href: 'https://example.com',
            reviews: [],
            email: 'cliente@example.com',
          },
        ],
      },
    });
    assert.equal(result.success, false);
  });

  describe('motivos y criterios de la respuesta (#277)', () => {
    const card = (extra: Record<string, unknown> = {}) => ({
      merchantId,
      slug: 'la-esquina',
      name: 'La Esquina',
      href: '/comercios/la-esquina',
      reviews: [],
      ...extra,
    });
    const reply = (data: Record<string, unknown>) =>
      assistantStreamEventSchema.safeParse({
        id: eventId,
        event: 'reply',
        data: { message: 'Soy la IA de Cartio. Encontré estas opciones para vos.', ...data },
      }).success;

    it('acepta lo relajado, la próxima apertura y los criterios con lugar y exclusiones (#333)', () => {
      assert.equal(
        reply({
          recommendations: [
            card({ signals: { opensAt: { day: 'today', time: '20:00' } }, openNow: false }),
          ],
          relaxed: ['open_now'],
          criteria: {
            kind: 'dish',
            dietaryTags: ['vegan'],
            excludeDietaryTags: ['spicy'],
            excludeTypes: ['fast_food'],
            place: { slug: 'costanera', name: 'Costanera' },
          },
        }),
        true,
      );
    });

    it('rn30 rechaza restricciones relajadas fuera de la lista, vacías o de más de tres', () => {
      const recommendations = [card()];
      assert.equal(reply({ recommendations, relaxed: ['dieta'] }), false);
      assert.equal(reply({ recommendations, relaxed: [] }), false);
      assert.equal(
        reply({ recommendations, relaxed: ['open_now', 'price', 'distance', 'score'] }),
        false,
      );
      assert.equal(
        reply({
          recommendations: [card({ signals: { opensAt: { day: 'ayer', time: '20:00' } } })],
        }),
        false,
      );
      assert.equal(
        reply({
          recommendations: [card({ signals: { opensAt: { day: 'today', time: '25:00' } } })],
        }),
        false,
      );
    });

    it('acepta motivos de la lista cerrada ampliada, signals verificadas y criterios cerrados (#332)', () => {
      assert.equal(
        reply({
          recommendations: [
            card({
              highlights: ['dietary', 'ambience', 'speed', 'reward'],
              menuItem: {
                menuItemId: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
                name: 'Milanesa sin TACC',
                description: null,
                priceCents: 850_000,
                tags: ['gluten_free'],
                averageScore: 4.5,
                reviewCount: 4,
                adjustedScore: 4.3,
              },
              signals: {
                dietaryTags: ['gluten_free'],
                ambienceScore: 4.4,
                serviceScore: 4.5,
                valueScore: 4.2,
                typicalWaitTime: 'under_10',
                featuredReward: { name: 'Café gratis', stampCost: 5 },
                stampProgress: {
                  balance: 3,
                  rewardName: 'Café gratis',
                  stampsNeeded: 2,
                  expiringSoon: 1,
                },
                recentReviews90d: 8,
                verifiedTags: ['work_friendly', 'generous_portions'],
              },
            }),
          ],
          criteria: {
            kind: 'dish',
            maxPriceCents: 1_000_000,
            maxSpendPerPersonCents: 1_200_000,
            dietaryTags: ['gluten_free'],
            openNow: true,
            at: { day: 0, time: '21:00' },
            services: ['wifi'],
            paymentMethods: ['debit'],
            priceRanges: [1, 2],
            hasReward: true,
            isNew: false,
            occasion: 'family',
            mealTime: 'dinner',
            serviceMode: 'dine_in',
            maxWaitTime: 'from_10_to_20',
            sort: 'price_asc',
            near: true,
          },
        }),
        true,
      );
      assert.equal(
        reply({
          recommendations: [
            card({
              highlights: ['service', 'value', 'portions', 'family'],
            }),
            card({
              highlights: ['work', 'popular', 'new', 'match'],
            }),
          ],
          criteria: { kind: 'compare', sort: 'wait_time' },
        }),
        true,
      );
      assert.equal(
        reply({
          recommendations: [card({ signals: { unknownField: true } })],
        }),
        false,
      );
    });

    it('rn30 rechaza un motivo fuera de la lista, más de cuatro motivos y texto libre en los criterios', () => {
      assert.equal(reply({ recommendations: [card({ highlights: ['es_el_mejor'] })] }), false);
      assert.equal(
        reply({
          recommendations: [
            card({ highlights: ['price', 'score', 'reviews', 'open_now', 'distance'] }),
          ],
        }),
        false,
      );
      assert.equal(
        reply({
          recommendations: [card()],
          criteria: { kind: 'dish', query: 'milanesa' },
        }),
        false,
      );
      assert.equal(
        reply({
          recommendations: [card()],
          criteria: { kind: 'dish', sort: 'relevance' },
        }),
        false,
      );
    });

    it('rechaza criterios con un día, una hora o un servicio inválidos', () => {
      assert.equal(
        reply({
          recommendations: [card()],
          criteria: { kind: 'merchant', at: { day: 9, time: '21:00' } },
        }),
        false,
      );
      assert.equal(
        reply({
          recommendations: [card()],
          criteria: { kind: 'merchant', at: { day: 0, time: '25:00' } },
        }),
        false,
      );
      assert.equal(
        reply({ recommendations: [card()], criteria: { kind: 'merchant', services: ['jacuzzi'] } }),
        false,
      );
    });

    it('los motivos y los criterios son opcionales: una respuesta sin ellos sigue siendo válida', () => {
      assert.equal(reply({ recommendations: [card()] }), true);
    });

    it('la respuesta lleva entre una y tres recomendaciones', () => {
      assert.equal(reply({ recommendations: [] }), false);
      assert.equal(reply({ recommendations: [card(), card(), card(), card()] }), false);
      assert.equal(reply({ recommendations: [card(), card(), card()] }), true);
    });

    it('rn30 la abstención solo acepta los mensajes fijos y motivos conocidos', () => {
      const abstention = (data: Record<string, unknown>) =>
        assistantStreamEventSchema.safeParse({
          id: eventId,
          event: 'abstention',
          data,
        }).success;

      assert.equal(abstention({ message: 'No encontré eso en Cartio' }), true);
      assert.equal(
        abstention({
          message: 'Necesito tu ubicación para buscar cerca tuyo',
          reason: 'location_required',
        }),
        true,
      );
      assert.equal(
        abstention({
          message: 'Necesito tu ubicación para buscar cerca tuyo',
          reason: 'location_required',
          remainingToday: 5,
        }),
        true,
      );
      assert.equal(
        abstention({
          message: 'Todavía no tenés comercios favoritos ni sellos en Cartio',
          reason: 'no_personal_data',
        }),
        true,
      );
      assert.equal(
        abstention({ message: 'No encontré eso en Cartio', reason: 'otra_razon' }),
        false,
      );
      assert.equal(abstention({ message: 'Otro texto del modelo' }), false);
      assert.equal(
        abstention({
          message: 'Necesito tu ubicación para buscar cerca tuyo',
          reason: 'otro_motivo',
        }),
        false,
      );
    });
  });

  it('valida errores SSE y límites de Retry-After sin aceptar estados HTTP arbitrarios', () => {
    assert.equal(
      assistantStreamEventSchema.safeParse({
        id: eventId,
        event: 'error',
        data: {
          code: 'assistant_provider_rate_limited',
          message: 'El asistente está saturado. Probá de nuevo más tarde.',
          status: 503,
          retryAfterSeconds: 45,
        },
      }).success,
      true,
    );
    assert.equal(
      assistantStreamEventSchema.safeParse({
        id: eventId,
        event: 'error',
        data: {
          code: 'assistant_server_busy',
          message: 'El asistente llegó a su límite de hoy. Volvé a probar mañana',
          status: 503,
          retryAfterSeconds: 120,
        },
      }).success,
      true,
    );
    assert.equal(
      assistantStreamEventSchema.safeParse({
        id: eventId,
        event: 'error',
        data: {
          code: 'assistant_shutting_down',
          message: 'El asistente se está reiniciando. Probá de nuevo más tarde',
          status: 503,
          retryAfterSeconds: 30,
        },
      }).success,
      true,
    );
    assert.equal(
      assistantStreamEventSchema.safeParse({
        id: eventId,
        event: 'error',
        data: {
          code: 'internal_error',
          message: 'No pudimos completar la consulta.',
          status: 418,
        },
      }).success,
      false,
    );
  });
});

describe('conversación del asistente (#278)', () => {
  const merchantId = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
  const eventId = 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4';
  const turn = (extra: Record<string, unknown> = {}) => ({
    question: '¿Dónde hay milanesas?',
    outcome: 'reply',
    merchantIds: [merchantId],
    ...extra,
  });
  const request = (extra: Record<string, unknown>) =>
    assistantQueryRequestSchema.safeParse({ question: 'Algo más barato', ...extra });
  const location = { longitude: -58.38, latitude: -34.6 };

  describe('pedido con contexto', () => {
    it('acepta hasta tres vueltas con ids, criterios y dimensión', () => {
      assert.equal(
        request({
          history: [
            turn({ criteria: { kind: 'dish', maxPriceCents: 1_000_000 } }),
            turn({ outcome: 'clarification', dimension: 'sort', merchantIds: undefined }),
            turn({ outcome: 'abstention', merchantIds: undefined }),
          ],
        }).success,
        true,
      );
    });

    it('rechaza más de tres vueltas, ids inválidos y campos de más', () => {
      assert.equal(request({ history: [turn(), turn(), turn(), turn()] }).success, false);
      assert.equal(request({ history: [turn({ merchantIds: ['no-es-uuid'] })] }).success, false);
      assert.equal(
        request({
          history: [turn({ merchantIds: [merchantId, merchantId, merchantId, merchantId] })],
        }).success,
        false,
      );
      assert.equal(
        request({ history: [turn({ answer: 'texto libre del modelo' })] }).success,
        false,
      );
      assert.equal(request({ history: [turn({ outcome: 'inventado' })] }).success, false);
    });

    it('rn30 el historial no acepta texto libre en los criterios ni preguntas con NUL', () => {
      assert.equal(
        request({ history: [turn({ criteria: { kind: 'dish', query: 'milanesa' } })] }).success,
        false,
      );
      assert.equal(request({ history: [turn({ question: 'a\0b' })] }).success, false);
    });
  });

  describe('refinar y responder una repregunta', () => {
    it('acepta refine con la conversación anterior', () => {
      assert.equal(request({ history: [turn()], refine: 'cheaper' }).success, true);
      assert.equal(request({ history: [turn()], refine: 'open_now' }).success, true);
    });

    it('refine sin conversación anterior no es válido', () => {
      assert.equal(request({ refine: 'cheaper' }).success, false);
      assert.equal(request({ history: [], refine: 'cheaper' }).success, false);
    });

    it('rn31 refine=near exige la ubicación', () => {
      assert.equal(request({ history: [turn()], refine: 'near' }).success, false);
      assert.equal(request({ history: [turn()], refine: 'near', location }).success, true);
    });

    it('rechaza un refinamiento desconocido', () => {
      assert.equal(request({ history: [turn()], refine: 'mas_rico' }).success, false);
    });

    it('acepta la opción elegida de una repregunta, con dimensión y valor coherentes', () => {
      const clarification = [turn({ outcome: 'clarification', dimension: 'sort' })];
      assert.equal(
        request({
          history: clarification,
          clarificationAnswer: { dimension: 'sort', value: 'price_asc' },
        }).success,
        true,
      );
      assert.equal(
        request({
          history: clarification,
          clarificationAnswer: { dimension: 'price_range', value: 2 },
        }).success,
        true,
      );
    });

    it('rechaza valores cruzados entre dimensiones y respuestas sin conversación', () => {
      const history = [turn({ outcome: 'clarification' })];
      assert.equal(
        request({ history, clarificationAnswer: { dimension: 'sort', value: 'takeaway' } }).success,
        false,
      );
      assert.equal(
        request({ history, clarificationAnswer: { dimension: 'price_range', value: 9 } }).success,
        false,
      );
      assert.equal(
        request({ clarificationAnswer: { dimension: 'sort', value: 'score' } }).success,
        false,
      );
    });

    it('no acepta refine y clarificationAnswer juntos', () => {
      assert.equal(
        request({
          history: [turn()],
          refine: 'cheaper',
          clarificationAnswer: { dimension: 'sort', value: 'score' },
        }).success,
        false,
      );
    });
  });

  describe('evento clarification', () => {
    const clarification = (data: unknown) =>
      assistantStreamEventSchema.safeParse({ id: eventId, event: 'clarification', data }).success;

    it('acepta entre dos y cuatro opciones válidas de la dimensión', () => {
      assert.equal(clarification({ dimension: 'sort', options: ['price_asc', 'score'] }), true);
      assert.equal(
        clarification({
          dimension: 'service',
          options: ['dine_in', 'takeaway', 'delivery'],
          remainingToday: 4,
        }),
        true,
      );
      assert.equal(clarification({ dimension: 'type', options: ['cafe', 'bakery'] }), true);
      assert.equal(clarification({ dimension: 'price_range', options: [1, 2, 3, 4] }), true);
    });

    it('rn30 rechaza una opción, cinco opciones, repetidas o de otra dimensión', () => {
      assert.equal(clarification({ dimension: 'sort', options: ['score'] }), false);
      assert.equal(clarification({ dimension: 'price_range', options: [1, 2, 3, 4, 4] }), false);
      assert.equal(clarification({ dimension: 'sort', options: ['score', 'score'] }), false);
      assert.equal(clarification({ dimension: 'sort', options: ['takeaway', 'delivery'] }), false);
      assert.equal(clarification({ dimension: 'inventada', options: ['a', 'b'] }), false);
    });

    it('no acepta campos de más', () => {
      assert.equal(
        clarification({ dimension: 'sort', options: ['price_asc', 'score'], texto: 'hola' }),
        false,
      );
    });

    it('rn30 acepta la pregunta libre de hasta 160 caracteres, opcional', () => {
      const options = ['price_asc', 'score'];
      assert.equal(
        clarification({ dimension: 'sort', options, question: '¿Priorizo precio o puntaje?' }),
        true,
      );
      assert.equal(clarification({ dimension: 'sort', options, question: 'a'.repeat(160) }), true);
      assert.equal(clarification({ dimension: 'sort', options, question: 'a'.repeat(161) }), false);
      assert.equal(clarification({ dimension: 'sort', options, question: '   ' }), false);
    });

    it('rn30 acepta entity y place con nombre y valor, y rechaza valores inválidos o repetidos', () => {
      const first = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
      const other = '7d6a3b2e-1c4f-4e8a-9b0d-2f5a6c7e8d91';
      const entity = (options: unknown) =>
        clarification({ dimension: 'entity', question: '¿Cuál Tostado decís?', options });
      assert.equal(
        entity([
          { value: first, label: 'Tostado Café' },
          { value: other, label: 'Tostado Bar' },
        ]),
        true,
      );
      assert.equal(
        entity([
          { value: first, label: 'Tostado Café' },
          { value: first, label: 'Tostado Bar' },
        ]),
        false,
      );
      assert.equal(
        entity([
          { value: 'no-es-uuid', label: 'Tostado Café' },
          { value: other, label: 'Tostado Bar' },
        ]),
        false,
      );
      const place = (options: unknown) => clarification({ dimension: 'place', options });
      assert.equal(
        place([
          { value: 'costanera', label: 'Costanera' },
          { value: 'peatonal-junin', label: 'Peatonal Junín' },
        ]),
        true,
      );
      assert.equal(
        place([
          { value: 'Costanera!', label: 'Costanera' },
          { value: 'peatonal-junin', label: 'Peatonal Junín' },
        ]),
        false,
      );
    });

    it('rn30 acepta price_amount con el campo afectado y montos válidos', () => {
      assert.equal(
        clarification({
          dimension: 'price_amount',
          field: 'maxPriceCents',
          options: [1_000, 1_000_000],
        }),
        true,
      );
      assert.equal(
        clarification({ dimension: 'price_amount', options: [1_000, 1_000_000] }),
        false,
      );
      assert.equal(
        clarification({ dimension: 'price_amount', field: 'maxPriceCents', options: [0, 1_000] }),
        false,
      );
    });
  });

  describe('respuesta a las repreguntas nuevas (#333)', () => {
    const history = [
      { question: 'algo en Tostado', outcome: 'clarification', dimension: 'entity' },
    ];
    const request = (clarificationAnswer: unknown) =>
      assistantQueryRequestSchema.safeParse({
        question: 'algo en Tostado',
        history,
        clarificationAnswer,
      }).success;

    it('acepta entity, place y price_amount con su tipo de valor', () => {
      assert.equal(
        request({ dimension: 'entity', value: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1' }),
        true,
      );
      assert.equal(request({ dimension: 'place', value: 'costanera' }), true);
      assert.equal(request({ dimension: 'price_amount', value: 1_000_000 }), true);
    });

    it('rn30 rechaza valores que no son de la dimensión', () => {
      assert.equal(request({ dimension: 'entity', value: 'Tostado' }), false);
      assert.equal(request({ dimension: 'place', value: 12 }), false);
      assert.equal(request({ dimension: 'price_amount', value: -5 }), false);
      assert.equal(request({ dimension: 'price_amount', value: 'barato' }), false);
    });
  });

  describe('consultas que quedan', () => {
    it('reply y abstention aceptan remainingToday entre 0 y 20 y rechazan lo demás', () => {
      const abstention = (remainingToday: number) =>
        assistantStreamEventSchema.safeParse({
          id: eventId,
          event: 'abstention',
          data: { message: 'No encontré eso en Cartio', remainingToday },
        }).success;
      assert.equal(abstention(0), true);
      assert.equal(abstention(20), true);
      assert.equal(abstention(21), false);
      assert.equal(abstention(-1), false);
      assert.equal(abstention(2.5), false);
    });
  });
});

describe('stampProgress de la tarjeta (#334, RN-06)', () => {
  const signals = (stampProgress: unknown) =>
    assistantRecommendationSignalsSchema.safeParse({ stampProgress });

  it('rn06 acepta el progreso del cartón y rechaza valores fuera de rango o campos de más', () => {
    const progress = { balance: 3, rewardName: 'Café gratis', stampsNeeded: 2, expiringSoon: 1 };
    assert.equal(signals(progress).success, true);
    assert.equal(signals({ ...progress, stampsNeeded: 0 }).success, true);
    assert.equal(signals({ ...progress, balance: -1 }).success, false);
    assert.equal(signals({ ...progress, stampsNeeded: 51 }).success, false);
    assert.equal(signals({ ...progress, rewardName: '' }).success, false);
    // Nunca viaja el id del cliente ni de otra persona.
    assert.equal(signals({ ...progress, customerId: 'x' }).success, false);
  });
});
