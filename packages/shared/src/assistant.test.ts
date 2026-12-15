import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assistantQueryRequestSchema, assistantStreamEventSchema } from './assistant.ts';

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

  it('rn30 acepta la herramienta solo mientras se busca y solo si el servidor la conoce', () => {
    const status = (data: unknown) =>
      assistantStreamEventSchema.safeParse({ id: eventId, event: 'status', data }).success;

    assert.equal(status({ phase: 'searching', tool: 'search_reviews' }), true);
    assert.equal(status({ phase: 'searching', tool: 'get_merchant' }), true);
    assert.equal(status({ phase: 'searching' }), true);
    assert.equal(status({ phase: 'searching', tool: 'delete_everything' }), false);
    assert.equal(status({ phase: 'generating', tool: 'search_reviews' }), false);
    assert.equal(status({ phase: 'validating', tool: 'search_merchants' }), false);
    assert.equal(status({ phase: 'searching', tool: 'search_reviews', extra: 1 }), false);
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
