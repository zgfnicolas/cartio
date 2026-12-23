import type { AssistantQuerySpec, AssistantRecommendationCard } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import { cardHighlights, planCriteria } from './assistant-explanation.rules.ts';

const MERCHANT = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const PLACE_ID = '33333333-3333-4333-8333-333333333333';

const menuItem = {
  menuItemId: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3',
  name: 'Milanesa napolitana',
  description: null,
  priceCents: 850_000,
  averageScore: 4.6,
  reviewCount: 5,
  adjustedScore: 4.4,
};

const card = (extra: Partial<AssistantRecommendationCard> = {}): AssistantRecommendationCard => ({
  merchantId: MERCHANT,
  slug: 'la-esquina',
  name: 'La Esquina',
  href: '/comercios/la-esquina',
  reviews: [],
  ...extra,
});

const spec = (value: Partial<AssistantQuerySpec> = {}): AssistantQuerySpec => ({
  target: 'dish',
  keywords: [],
  entities: [],
  hard: {},
  exclude: {},
  soft: [],
  sort: [],
  ambiguity: [],
  ...value,
});

describe('cardHighlights', () => {
  it('rn30 muestra los motivos del modelo que tienen un dato verificado detrás', () => {
    const full = card({
      menuItem,
      averageScore: 4.6,
      reviewCount: 5,
      isNew: false,
      openNow: true,
      distanceMeters: 600,
      reviews: [{ reviewId: MERCHANT, title: null, excerpt: 'Muy rica', overall: 5 }],
    });

    expect(
      cardHighlights(full, ['match', 'distance', 'price', 'reviews', 'open_now', 'score']),
    ).toEqual(['price', 'score', 'reviews', 'open_now']);
  });

  it('rn30 descarta los motivos sin datos: sin plato no hay precio, sin distancia no hay cercanía', () => {
    expect(cardHighlights(card({ openNow: false }), ['price', 'distance', 'open_now'])).toEqual([]);
  });

  it('rn15 un comercio nuevo no muestra el puntaje como motivo', () => {
    const newcomer = card({ averageScore: 5, reviewCount: 1, isNew: true });
    expect(cardHighlights(newcomer, ['score'])).toEqual([]);
    expect(cardHighlights(card({ averageScore: null, reviewCount: 0 }), ['score'])).toEqual([]);
  });

  it('suma los motivos que la especificación implica aunque el modelo no los nombre', () => {
    const open = card({ menuItem, openNow: true, distanceMeters: 200 });
    expect(
      cardHighlights(
        open,
        [],
        spec({
          sort: [{ by: 'price', direction: 'asc' }],
          hard: { openNow: true, near: true },
        }),
      ),
    ).toEqual(['price', 'open_now', 'distance']);
  });

  it('un precio pedido en los filtros es un motivo, y sin especificación solo cuenta el modelo', () => {
    const withItem = card({ menuItem });
    expect(cardHighlights(withItem, [], spec({ hard: { maxPriceCents: 1_000_000 } }))).toEqual([
      'price',
    ]);
    expect(cardHighlights(withItem, [])).toEqual([]);
  });

  it('respeta un orden fijo, no repite y no pasa de cuatro', () => {
    const full = card({
      menuItem,
      averageScore: 4.6,
      reviewCount: 5,
      isNew: false,
      openNow: true,
      distanceMeters: 600,
      reviews: [{ reviewId: MERCHANT, title: null, excerpt: 'Muy rica', overall: 5 }],
    });

    expect(
      cardHighlights(full, ['match', 'distance', 'open_now', 'reviews', 'score', 'price', 'price']),
    ).toEqual(['price', 'score', 'reviews', 'open_now']);
  });

  it('match siempre tiene respaldo: es la coincidencia con lo que se pidió', () => {
    expect(cardHighlights(card(), ['match'])).toEqual(['match']);
  });

  it('rn30 valida los 11 highlights ampliados solo cuando existe evidencia verificada en la tarjeta', () => {
    const rich = card({
      isNew: true,
      menuItem: { ...menuItem, tags: ['vegan'] },
      signals: {
        dietaryTags: ['vegan', 'gluten_free'],
        ambienceScore: 4.5,
        serviceScore: 4.3,
        valueScore: 4.1,
        typicalWaitTime: 'under_10',
        featuredReward: { name: 'Café gratis', stampCost: 5 },
        recentReviews90d: 12,
        verifiedTags: ['generous_portions', 'family_friendly', 'work_friendly'],
      },
    });

    expect(cardHighlights(rich, ['dietary', 'ambience', 'service', 'speed']).slice(0, 4)).toEqual([
      'dietary',
      'ambience',
      'service',
      'speed',
    ]);
    expect(cardHighlights(rich, ['value', 'portions', 'family', 'work']).slice(0, 4)).toEqual([
      'value',
      'portions',
      'family',
      'work',
    ]);
    expect(cardHighlights(rich, ['reward', 'popular', 'new'])).toEqual([
      'reward',
      'popular',
      'new',
    ]);

    const weak = card({
      isNew: false,
      signals: {
        ambienceScore: 3.9,
        serviceScore: 3.5,
        valueScore: 3.9,
        typicalWaitTime: 'from_20_to_40',
        recentReviews90d: 4,
        verifiedTags: [],
      },
    });
    expect(
      cardHighlights(weak, [
        'dietary',
        'ambience',
        'service',
        'speed',
        'value',
        'portions',
        'family',
        'work',
        'reward',
        'popular',
        'new',
      ]),
    ).toEqual([]);
  });

  it('rn30 suma los highlights ampliados implicados por el plan cuando la tarjeta los respalda', () => {
    const targetCard = card({
      isNew: true,
      distanceMeters: 250,
      menuItem: { ...menuItem, tags: ['gluten_free'] },
      signals: {
        ambienceScore: 4.4,
        serviceScore: 4.2,
        valueScore: 4.3,
        typicalWaitTime: 'from_10_to_20',
        featuredReward: { name: '2x1', stampCost: 4 },
        recentReviews90d: 9,
        verifiedTags: ['generous_portions', 'family_friendly', 'work_friendly'],
      },
    });

    expect(
      cardHighlights(
        targetCard,
        [],
        spec({
          target: 'reward',
          hard: {
            placeSlug: 'costanera',
            dietaryTags: ['gluten_free'],
            occasion: 'family',
            isNew: true,
          },
          sort: [{ by: 'popularity', direction: 'desc' }],
        }),
      ),
    ).toEqual(['distance', 'dietary', 'family', 'reward']);

    // RN-30: un plato sin etiquetas no recibe el highlight dietary por más que otro plato del comercio sea vegano.
    expect(
      cardHighlights(
        card({
          menuItem: { ...menuItem, tags: [] },
          signals: { dietaryTags: ['vegan', 'gluten_free'] },
        }),
        ['dietary'],
      ),
    ).toEqual([]);
  });
});

describe('planCriteria', () => {
  it('rn30 traduce los filtros de la especificación y no lleva palabras ni categorías libres', () => {
    const criteria = planCriteria(
      spec({
        keywords: ['milanesa'],
        sort: [{ by: 'price', direction: 'asc' }],
        hard: {
          maxPriceCents: 1_000_000,
          openNow: true,
          near: true,
          categories: ['minutas'],
          services: ['wifi'],
          at: { day: 'today', time: '21:00' },
        },
      }),
    );

    expect(criteria).toEqual({
      kind: 'dish',
      maxPriceCents: 1_000_000,
      services: ['wifi'],
      openNow: true,
      at: { day: 'today', time: '21:00' },
      near: true,
      sort: 'price_asc',
    });
    expect(JSON.stringify(criteria)).not.toContain('milanesa');
    expect(JSON.stringify(criteria)).not.toContain('minutas');
  });

  it('rn30 informa el lugar con su nombre del catálogo y las exclusiones que se aplican de verdad (#333)', () => {
    const criteria = planCriteria(
      spec({
        hard: { placeSlug: 'costanera', placeId: PLACE_ID, dietaryTags: ['vegan'] },
        exclude: { dietaryTags: ['spicy'], types: ['fast_food'], terms: ['carne'] },
        entities: [
          { kind: 'place', text: 'la costa', resolvedId: PLACE_ID, resolvedName: 'Costanera' },
        ],
      }),
    );

    expect(criteria).toMatchObject({
      kind: 'dish',
      dietaryTags: ['vegan'],
      excludeDietaryTags: ['spicy'],
      excludeTypes: ['fast_food'],
      place: { slug: 'costanera', name: 'Costanera' },
    });
    // Los términos libres de las exclusiones no viajan.
    expect(criteria).not.toHaveProperty('excludeTerms');
  });

  it('rn30 sin nombre del catálogo no se informa el lugar, y en comercios no se informa la dieta excluida', () => {
    expect(planCriteria(spec({ hard: { placeSlug: 'costanera' } }))).not.toHaveProperty('place');
    expect(
      planCriteria(
        spec({ target: 'merchant', exclude: { dietaryTags: ['spicy'], types: ['bakery'] } }),
      ),
    ).toEqual({ kind: 'merchant', excludeTypes: ['bakery'] });
  });

  it('rn30 con una restricción relajada, los criterios ya no la incluyen', () => {
    const relaxed = spec({ hard: { dietaryTags: ['vegan'] } });

    expect(planCriteria(relaxed)).toEqual({ kind: 'dish', dietaryTags: ['vegan'] });
    expect(planCriteria(relaxed)).not.toHaveProperty('openNow');
  });

  it('omite lo que no se pidió: sin orden por relevancia, sin cercanía y sin abierto ahora', () => {
    expect(planCriteria(spec({ target: 'merchant' }))).toEqual({ kind: 'merchant' });
    expect(planCriteria(spec({ hard: { openNow: false } }))).toEqual({ kind: 'dish' });
  });

  it('solo informa lo que se aplicó: el precio no cuenta para un comercio ni hay filtros en una reseña', () => {
    expect(
      planCriteria(
        spec({
          target: 'merchant',
          sort: [{ by: 'price', direction: 'asc' }],
          hard: { maxPriceCents: 500_000, types: ['cafe'] },
        }),
      ),
    ).toEqual({ kind: 'merchant', type: 'cafe' });
    expect(
      planCriteria(
        spec({
          target: 'review_insight',
          hard: { openNow: true },
          sort: [{ by: 'score', direction: 'desc' }],
        }),
      ),
    ).toEqual({ kind: 'reviews' });
    expect(planCriteria(spec({ target: 'merchant_info', hard: { near: true } }))).toEqual({
      kind: 'merchant_info',
    });
  });

  it('no hay criterios sin especificación o con una pregunta fuera de tema', () => {
    expect(planCriteria(undefined)).toBeUndefined();
    expect(planCriteria(spec({ target: 'out_of_scope' }))).toBeUndefined();
  });

  it('rn30 informa criterios ampliados solo cuando el servidor realmente los aplica', () => {
    expect(
      planCriteria(
        spec({
          target: 'reward',
          hard: { types: ['cafe'], hasReward: true, dietaryTags: ['vegan'] },
          sort: [{ by: 'popularity', direction: 'desc' }],
        }),
      ),
    ).toEqual({
      kind: 'reward',
      type: 'cafe',
    });

    expect(
      planCriteria(
        spec({
          target: 'compare',
          entities: [
            { kind: 'merchant', text: 'Local 1', resolvedId: MERCHANT },
            {
              kind: 'merchant',
              text: 'Local 2',
              resolvedId: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
            },
          ],
          hard: { openNow: true },
        }),
      ),
    ).toEqual({ kind: 'compare' });

    expect(
      planCriteria(
        spec({
          target: 'compare',
          hard: {
            occasion: 'work',
            mealTime: 'afternoon_snack',
            serviceMode: 'dine_in',
            maxWaitTime: 'from_10_to_20',
            maxSpendPerPersonCents: 1_500_000,
            isNew: true,
          },
          sort: [{ by: 'wait_time', direction: 'asc' }],
        }),
      ),
    ).toEqual({
      kind: 'compare',
      maxSpendPerPersonCents: 1_500_000,
      isNew: true,
      occasion: 'work',
      mealTime: 'afternoon_snack',
      serviceMode: 'dine_in',
      maxWaitTime: 'from_10_to_20',
      sort: 'wait_time',
    });
  });
});

describe('motivo reward con el avance de sellos (#334)', () => {
  it('rn30 se muestra con solo stampProgress y no sin ninguna señal de recompensa', () => {
    const withProgress = card({
      signals: {
        stampProgress: { balance: 3, rewardName: 'Café gratis', stampsNeeded: 2, expiringSoon: 0 },
      },
    });

    expect(cardHighlights(withProgress, ['reward'])).toEqual(['reward']);
    expect(cardHighlights(card(), ['reward'])).toEqual([]);
  });
});
