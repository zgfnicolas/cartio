import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { assistantQuerySpecSchema, QUERY_SPEC_SCOPES } from './index.ts';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('assistantQuerySpecSchema (#331)', () => {
  it('aplica defaults limpios con un target mínimo', () => {
    const parsed = assistantQuerySpecSchema.parse({ target: 'dish' });

    assert.deepEqual(parsed, {
      target: 'dish',
      keywords: [],
      entities: [],
      hard: {},
      exclude: {},
      soft: [],
      sort: [],
      ambiguity: [],
    });
  });

  it('valida una especificación completa con filtros duros, exclusiones, preferencias, orden, grupo y ambigüedad', () => {
    const parsed = assistantQuerySpecSchema.parse({
      target: 'dish',
      keywords: ['milanesa', 'napolitana'],
      semantic: 'milanesa para compartir en lugar tranquilo',
      entities: [
        {
          kind: 'place',
          text: 'Costanera',
          resolvedId: UUID_1,
          resolvedName: 'Costanera Sur',
          confidence: 0.94,
        },
      ],
      hard: {
        types: ['restaurant'],
        categories: ['Minutas'],
        dietaryTags: ['gluten_free'],
        minPriceCents: 500_000,
        maxPriceCents: 1_500_000,
        maxSpendPerPersonCents: 1_500_000,
        priceRanges: [1, 2],
        services: ['outdoor_seating'],
        paymentMethods: ['transfer'],
        openNow: false,
        at: { day: 5, time: '21:30' },
        near: false,
        placeId: UUID_1,
        placeSlug: 'costanera-sur',
        maxDistanceMeters: 1_200,
        minScore: 4,
        minAspectScore: { aspect: 'ambience', min: 4.2 },
        occasion: 'friends',
        mealTime: 'dinner',
        serviceMode: 'dine_in',
        maxWaitTime: 'from_10_to_20',
        hasReward: true,
        isNew: false,
      },
      exclude: {
        dietaryTags: ['spicy'],
        types: ['fast_food'],
        categories: ['Pizzas'],
        terms: ['picante'],
        merchantIds: [UUID_2],
        merchantNames: ['Otro Bar'],
      },
      soft: [{ preference: 'quiet', weight: 0.8 }, { preference: 'cheap' }],
      sort: [
        { by: 'score', direction: 'desc' },
        { by: 'price', direction: 'asc' },
      ],
      groupSize: 4,
      ambiguity: [
        {
          type: 'entity_multiple',
          field: 'entities',
          rawValue: 'Tostado',
          options: [
            { label: 'Tostado Café', value: UUID_1, entityId: UUID_1 },
            { label: 'Tostado Bar', value: UUID_2, entityId: UUID_2 },
          ],
        },
      ],
      clarification: {
        dimension: 'sort',
        options: ['price_asc', 'score'],
      },
    });

    assert.equal(parsed.soft[1]?.weight, 0.5);
    assert.equal(parsed.groupSize, 4);
    assert.equal(parsed.sort.length, 2);
    assert.equal(parsed.ambiguity[0]?.options.length, 2);
  });

  it('rechaza campos desconocidos, valores fuera de enums y límites inválidos', () => {
    assert.equal(
      assistantQuerySpecSchema.safeParse({ target: 'dish', extraField: true }).success,
      false,
    );
    assert.equal(assistantQuerySpecSchema.safeParse({ target: 'unknown' }).success, false);
    assert.equal(
      assistantQuerySpecSchema.safeParse({ target: 'dish', groupSize: 0 }).success,
      false,
    );
    assert.equal(
      assistantQuerySpecSchema.safeParse({ target: 'dish', groupSize: 31 }).success,
      false,
    );
    assert.equal(
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        hard: { minPriceCents: -100 },
      }).success,
      false,
    );
    assert.equal(
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        hard: { at: { day: 'today', time: '25:00' } },
      }).success,
      false,
    );
    assert.equal(
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        keywords: Array.from({ length: 13 }, (_, index) => `k${index}`),
      }).success,
      false,
    );
    assert.equal(
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        sort: [{ by: 'score' }, { by: 'price' }, { by: 'distance' }, { by: 'novelty' }],
      }).success,
      false,
    );
  });

  it('rechaza repregunta con opciones duplicadas o incompatibles con su dimensión', () => {
    assert.equal(
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        clarification: { dimension: 'sort', options: ['price_asc', 'price_asc'] },
      }).success,
      false,
    );
    assert.equal(
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        clarification: { dimension: 'sort', options: ['takeaway', 'score'] },
      }).success,
      false,
    );
  });

  it('rn30 acepta la pregunta libre del modelo y rechaza las dimensiones que arma el servidor', () => {
    assert.equal(
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        clarification: {
          dimension: 'type',
          question: '¿Qué tipo de lugar buscás?',
          options: ['cafe', 'bakery'],
        },
      }).success,
      true,
    );
    assert.equal(
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        clarification: {
          dimension: 'type',
          question: 'a'.repeat(161),
          options: ['cafe', 'bakery'],
        },
      }).success,
      false,
    );
    for (const dimension of ['entity', 'price_amount', 'place']) {
      assert.equal(
        assistantQuerySpecSchema.safeParse({
          target: 'dish',
          clarification: { dimension, options: ['costanera', 'centro'] },
        }).success,
        false,
        dimension,
      );
    }
  });

  it('rn42 la pregunta de una ambigüedad tiene el mismo tope de 160 caracteres', () => {
    const ambiguity = (question: string) =>
      assistantQuerySpecSchema.safeParse({
        target: 'dish',
        ambiguity: [{ type: 'vague_request', question }],
      }).success;

    assert.equal(ambiguity('¿Qué tipo de lugar buscás?'), true);
    assert.equal(ambiguity('a'.repeat(161)), false);
  });
});

describe('scope de la búsqueda (#334)', () => {
  it('rn30 acepta scope all o mine dentro de hard y no trae ids de comercios', () => {
    assert.deepEqual([...QUERY_SPEC_SCOPES], ['all', 'mine']);
    const mine = assistantQuerySpecSchema.parse({ target: 'dish', hard: { scope: 'mine' } });
    assert.equal(mine.hard.scope, 'mine');
    assert.equal(assistantQuerySpecSchema.parse({ target: 'dish' }).hard.scope, undefined);
  });

  it('rn30 rechaza un scope desconocido y un scope fuera de hard', () => {
    assert.equal(
      assistantQuerySpecSchema.safeParse({ target: 'dish', hard: { scope: 'everyone' } }).success,
      false,
    );
    assert.equal(
      assistantQuerySpecSchema.safeParse({ target: 'dish', scope: 'mine' }).success,
      false,
    );
  });
});
