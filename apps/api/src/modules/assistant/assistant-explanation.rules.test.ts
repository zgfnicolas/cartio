import type { AssistantQuerySpec, AssistantRecommendationCard } from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import { cardHighlights, planCriteria } from './assistant-explanation.rules.ts';

const MERCHANT = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';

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
});
