import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  AGENT_CATALOG_MAX_COMMENT_CHARS,
  AGENT_CATALOG_MAX_RESULT_BYTES,
  STATIC_AGENT_VOCABULARY,
  agentVocabularySchema,
  fitItemsWithinByteBudget,
  mealTimeSchema,
  menuItemInsightSchema,
  menuItemTagSchema,
  merchantInsightSchema,
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantTypeSchema,
  occasionSchema,
  placeSchema,
  reviewTagSchema,
  serviceModeSchema,
  truncateRedactedComment,
  utf8ByteLength,
  waitTimeSchema,
  type VocabularyEntry,
} from './index.ts';

function assertCoversEnum(keys: readonly string[], entries: readonly VocabularyEntry[]) {
  assert.deepEqual(
    entries.map((entry) => entry.key),
    [...keys],
  );
  for (const entry of entries) {
    assert.ok(entry.label.trim().length > 0);
    assert.ok(entry.aliases.length > 0);
  }
}

describe('catálogo del agente y vocabulario compartido', () => {
  it('cubre de forma exhaustiva todos los enums cerrados del dominio en el vocabulario estático', () => {
    assertCoversEnum(merchantTypeSchema.options, STATIC_AGENT_VOCABULARY.merchantTypes);
    assertCoversEnum(menuItemTagSchema.options, STATIC_AGENT_VOCABULARY.menuItemTags);
    assertCoversEnum(reviewTagSchema.options, STATIC_AGENT_VOCABULARY.reviewTags);
    assertCoversEnum(merchantServiceSchema.options, STATIC_AGENT_VOCABULARY.services);
    assertCoversEnum(merchantPaymentMethodSchema.options, STATIC_AGENT_VOCABULARY.paymentMethods);
    assertCoversEnum(occasionSchema.options, STATIC_AGENT_VOCABULARY.occasions);
    assertCoversEnum(mealTimeSchema.options, STATIC_AGENT_VOCABULARY.mealTimes);
    assertCoversEnum(serviceModeSchema.options, STATIC_AGENT_VOCABULARY.serviceModes);
    assertCoversEnum(waitTimeSchema.options, STATIC_AGENT_VOCABULARY.waitTimes);

    const parsedVocabulary = agentVocabularySchema.parse({
      ...STATIC_AGENT_VOCABULARY,
      menuCategories: [{ key: 'cafeteria', label: 'Cafetería', aliases: ['cafeteria'] }],
      places: [
        {
          id: '00000000-0000-4000-8000-000000000101',
          slug: 'costanera-sur',
          name: 'Costanera Sur',
          aliases: ['costanera sur', 'av costanera'],
          center: { longitude: -58.842, latitude: -27.479 },
          radiusMeters: 900,
        },
      ],
    });
    assert.equal(parsedVocabulary.places[0]?.slug, 'costanera-sur');
  });

  it('valida placeSchema de forma estricta con slug, coordenadas y radio acotado', () => {
    const valid = placeSchema.parse({
      id: '00000000-0000-4000-8000-000000000102',
      slug: 'peatonal-junin',
      name: 'Peatonal Junín',
      aliases: ['junín', 'peatonal'],
      center: { longitude: -58.834, latitude: -27.468 },
      radiusMeters: 600,
    });
    assert.equal(valid.radiusMeters, 600);

    assert.throws(() =>
      placeSchema.parse({
        id: '00000000-0000-4000-8000-000000000102',
        slug: 'Peatonal Junin',
        name: 'Peatonal Junín',
        aliases: [],
        center: { longitude: -58.834, latitude: -27.468 },
        radiusMeters: 600,
      }),
    );
    assert.throws(() =>
      placeSchema.parse({
        id: '00000000-0000-4000-8000-000000000102',
        slug: 'peatonal-junin',
        name: 'Peatonal Junín',
        aliases: [],
        center: { longitude: -58.834, latitude: -27.468 },
        radiusMeters: 50,
      }),
    );
    assert.throws(() =>
      placeSchema.parse({
        id: '00000000-0000-4000-8000-000000000102',
        slug: 'peatonal-junin',
        name: 'Peatonal Junín',
        aliases: [],
        center: { longitude: -58.834, latitude: -27.468 },
        radiusMeters: 600,
        extra: true,
      }),
    );
  });

  it('rn26 valida merchantInsightSchema y rechaza datos fuera de rango o campos extra', () => {
    const insight = merchantInsightSchema.parse({
      merchantId: '00000000-0000-4000-8000-000000000201',
      publishedReviewCount: 8,
      recentReviews90d: 4,
      aspectAverages: {
        food: 4.5,
        service: 4.2,
        ambience: 4.7,
        cleanliness: null,
        valueForMoney: 4.0,
      },
      wouldReturnRate: 0.88,
      reviewTagStats: [{ tag: 'nice_ambience', count: 5, ratio: 0.625 }],
      featuredTraits: ['nice_ambience'],
      occasions: [{ value: 'couple', count: 3, ratio: 0.5 }],
      mealTimes: [{ value: 'afternoon_snack', count: 4, ratio: 0.8 }],
      serviceModes: [{ value: 'dine_in', count: 6, ratio: 0.75 }],
      medianSpendPerPersonCents: 850_000,
      typicalWaitTime: 'from_10_to_20',
      menuPrices: { minCents: 250_000, medianCents: 520_000, maxCents: 980_000 },
      dietaryTagCounts: { gluten_free: 2, vegan: 1, vegetarian: 3, spicy: 0, lactose_free: 1 },
      categories: ['Cafetería', 'Pastelería'],
      rewards: {
        activeCount: 2,
        cheapest: {
          menuItemId: '00000000-0000-4000-8000-000000000301',
          name: 'Café con leche',
          stampCost: 5,
        },
      },
    });
    assert.equal(insight.rewards.cheapest?.stampCost, 5);

    assert.throws(() =>
      merchantInsightSchema.parse({
        ...insight,
        wouldReturnRate: 1.5,
      }),
    );
    assert.throws(() =>
      merchantInsightSchema.parse({
        ...insight,
        aspectAverages: { ...insight.aspectAverages, food: 0.9 },
      }),
    );
    assert.throws(() =>
      merchantInsightSchema.parse({
        ...insight,
        aspectAverages: { ...insight.aspectAverages, service: 5.1 },
      }),
    );
    assert.throws(() =>
      merchantInsightSchema.parse({
        ...insight,
        occasions: [{ value: 'couple', count: 0, ratio: 0 }],
      }),
    );
    assert.throws(() =>
      merchantInsightSchema.parse({
        ...insight,
        rewards: {
          activeCount: 1,
          cheapest: { ...insight.rewards.cheapest!, stampCost: 0 },
        },
      }),
    );
    assert.throws(() =>
      merchantInsightSchema.parse({
        ...insight,
        rewards: {
          activeCount: 1,
          cheapest: { ...insight.rewards.cheapest!, stampCost: 51 },
        },
      }),
    );
    assert.throws(() =>
      merchantInsightSchema.parse({
        ...insight,
        extra: 'no-permitido',
      }),
    );
  });

  it('rn15 y rn42 valida menuItemInsightSchema con puntaje ajustado y hasta 2 comentarios anonimizados acotados', () => {
    const valid = menuItemInsightSchema.parse({
      menuItemId: '00000000-0000-4000-8000-000000000301',
      merchantId: '00000000-0000-4000-8000-000000000201',
      tags: ['vegetarian', 'gluten_free'],
      available: true,
      priceCents: 450_000,
      scoreSum: 24,
      reviewCount: 5,
      adjustedScore: 4.5,
      recommendRate: 0.8,
      recentCommentsRedacted: ['Muy buena atención de [nombre] y excelente café.'],
    });
    assert.equal(valid.recentCommentsRedacted.length, 1);

    assert.throws(() =>
      menuItemInsightSchema.parse({
        ...valid,
        recentCommentsRedacted: ['uno', 'dos', 'tres'],
      }),
    );
    assert.throws(() =>
      menuItemInsightSchema.parse({
        ...valid,
        recentCommentsRedacted: ['a'.repeat(AGENT_CATALOG_MAX_COMMENT_CHARS + 1)],
      }),
    );
    assert.throws(() =>
      menuItemInsightSchema.parse({
        ...valid,
        recentCommentsRedacted: [''],
      }),
    );
    assert.throws(() =>
      menuItemInsightSchema.parse({
        ...valid,
        adjustedScore: 5.1,
      }),
    );
    assert.throws(() =>
      menuItemInsightSchema.parse({
        ...valid,
        adjustedScore: -0.1,
      }),
    );
    assert.throws(() =>
      menuItemInsightSchema.parse({
        ...valid,
        recommendRate: -0.01,
      }),
    );
    assert.throws(() =>
      menuItemInsightSchema.parse({
        ...valid,
        recommendRate: 1.01,
      }),
    );
    assert.throws(() =>
      menuItemInsightSchema.parse({
        ...valid,
        extra: true,
      }),
    );
  });

  it('recorta resultados dentro del presupuesto de bytes UTF-8 y normaliza comentarios truncados', () => {
    assert.deepEqual(fitItemsWithinByteBudget([], AGENT_CATALOG_MAX_RESULT_BYTES), {
      items: [],
      truncated: false,
      bytes: 2,
    });
    assert.deepEqual(fitItemsWithinByteBudget([], 1), {
      items: [],
      truncated: false,
      bytes: 0,
    });
    assert.deepEqual(fitItemsWithinByteBudget([{ a: 1 }], 1), {
      items: [],
      truncated: true,
      bytes: 0,
    });
    assert.throws(() => fitItemsWithinByteBudget([], Number.NaN), RangeError);
    assert.throws(() => fitItemsWithinByteBudget([], Number.POSITIVE_INFINITY), RangeError);

    assert.equal(utf8ByteLength('€'), 3);
    assert.equal(utf8ByteLength('🍕'), 4);

    const items = [
      { id: 1, text: 'Milanesa ñandú' },
      { id: 2, text: 'Café € y 🍕' },
      { id: 3, text: 'Empanadas salteñas de carne cortada a cuchillo' },
    ];
    const allItemsJsonBytes = utf8ByteLength(JSON.stringify(items));
    const exactAllFit = fitItemsWithinByteBudget(items, allItemsJsonBytes);
    assert.equal(exactAllFit.truncated, false);
    assert.equal(exactAllFit.items.length, 3);
    assert.equal(exactAllFit.bytes, allItemsJsonBytes);

    const twoItemsJsonBytes = utf8ByteLength(JSON.stringify(items.slice(0, 2)));
    const exactFit = fitItemsWithinByteBudget(items, twoItemsJsonBytes);
    assert.equal(exactFit.truncated, true);
    assert.equal(exactFit.items.length, 2);
    assert.equal(exactFit.bytes, twoItemsJsonBytes);

    const tinyFit = fitItemsWithinByteBudget(items, 5);
    assert.equal(tinyFit.truncated, true);
    assert.equal(tinyFit.items.length, 0);
    assert.equal(tinyFit.bytes, 2);

    assert.equal(truncateRedactedComment('  Hola   mundo  ', 20), 'Hola mundo');
    assert.equal(truncateRedactedComment('Hola mundo', 10), 'Hola mundo');
    assert.equal(truncateRedactedComment('Hola mundo', 5), 'Hola…');
    assert.equal(truncateRedactedComment('   ', 20), '');
    assert.equal(truncateRedactedComment('Texto', 0), '');
    assert.equal(truncateRedactedComment('Texto', -3), '');
    assert.equal(truncateRedactedComment('Texto', 2.5), '');
    assert.equal(truncateRedactedComment('Texto', Number.NaN), '');
    assert.equal(truncateRedactedComment('Texto', 1), '…');
    const clipped = truncateRedactedComment('Cafetería ñandú con chipá', 10);
    assert.equal([...clipped].length, 10);
    assert.ok(clipped.endsWith('…'));
  });
});
