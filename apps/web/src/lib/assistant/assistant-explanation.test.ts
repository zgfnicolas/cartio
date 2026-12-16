import type { AssistantRecommendationCard } from '@cartio/shared';
import { describe, expect, it } from 'vitest';

import { formatCriteria, formatHighlights } from './assistant-explanation';

const card = (extra: Partial<AssistantRecommendationCard> = {}): AssistantRecommendationCard => ({
  merchantId: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  slug: 'la-esquina',
  name: 'La Esquina',
  href: '/comercios/la-esquina',
  reviews: [],
  ...extra,
});

describe('formatCriteria', () => {
  it('arma el resumen con los filtros aplicados', () => {
    expect(formatCriteria({ kind: 'dish', maxPriceCents: 1_000_000, openNow: true })).toBe(
      'Busqué platos de menos de $ 10.000 abiertos ahora',
    );
  });

  it('un comercio con tipo, servicios y medios de pago', () => {
    expect(
      formatCriteria({
        kind: 'merchant',
        type: 'ice_cream_shop',
        services: ['wifi', 'takeaway'],
        paymentMethods: ['debit'],
        near: true,
        sort: 'distance',
      }),
    ).toBe(
      'Busqué heladerías con wi-fi y para llevar que aceptan débito cerca tuyo ordenados por cercanía',
    );
  });

  it('un plato dentro de un tipo de comercio, con rango de precio y puntaje', () => {
    expect(
      formatCriteria({
        kind: 'dish',
        type: 'cafe',
        priceRanges: [1, 2],
        minScore: 4,
        minPriceCents: 200_000,
        maxPriceCents: 900_000,
      }),
    ).toBe(
      'Busqué platos en cafeterías de entre $ 2.000 y $ 9.000 de rango $ o $$ con puntaje de 4,0 o más',
    );
  });

  it('el momento pedido reemplaza a "abiertos ahora"', () => {
    expect(
      formatCriteria({
        kind: 'merchant',
        openNow: true,
        at: { day: 0, time: '21:00' },
      }),
    ).toBe('Busqué comercios abiertos el domingo a las 21:00');
    expect(formatCriteria({ kind: 'merchant', at: { day: 'tomorrow', time: '09:30' } })).toBe(
      'Busqué comercios abiertos mañana a las 09:30',
    );
    expect(formatCriteria({ kind: 'merchant', at: { day: 'today', time: '20:00' } })).toBe(
      'Busqué comercios abiertos hoy a las 20:00',
    );
  });

  it('el orden por precio y los kinds sin filtros', () => {
    expect(formatCriteria({ kind: 'dish', sort: 'price_asc' })).toBe(
      'Busqué platos ordenados del más barato al más caro',
    );
    expect(formatCriteria({ kind: 'reviews' })).toBe('Busqué reseñas');
    expect(formatCriteria({ kind: 'merchant_info' })).toBe('Busqué un comercio');
  });

  it('sin criterios no hay resumen', () => {
    expect(formatCriteria(undefined)).toBeUndefined();
  });
});

describe('formatHighlights', () => {
  const full = card({
    highlights: ['price', 'score', 'reviews', 'open_now', 'distance', 'match'],
    menuItem: {
      menuItemId: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3',
      name: 'Milanesa napolitana',
      description: null,
      priceCents: 850_000,
      averageScore: 4.6,
      reviewCount: 5,
      adjustedScore: 4.4,
    },
    averageScore: 4.6,
    reviewCount: 5,
    isNew: false,
    openNow: true,
    distanceMeters: 600,
    reviews: [
      {
        reviewId: 'd4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4',
        title: null,
        excerpt: 'Rica',
        overall: 5,
      },
    ],
  });

  it('formatea cada motivo con los datos de la tarjeta, en el orden del servidor', () => {
    expect(formatHighlights(full).map(({ text }) => text)).toEqual([
      '$ 8.500',
      '4,6 en 5 reseñas',
      'Reseñas que lo respaldan',
      'Abierto ahora',
      'A 600 m',
      'Coincide con lo que pediste',
    ]);
  });

  it('la distancia lleva su etiqueta accesible', () => {
    expect(formatHighlights(full).find(({ key }) => key === 'distance')?.ariaLabel).toBe(
      'A 600 metros',
    );
  });

  it('una sola reseña va en singular', () => {
    expect(
      formatHighlights(card({ highlights: ['score'], averageScore: 4, reviewCount: 1 }))[0]?.text,
    ).toBe('4,0 en 1 reseña');
  });

  it('rn30 no muestra un motivo si la tarjeta no tiene el dato que lo respalda', () => {
    expect(
      formatHighlights(
        card({ highlights: ['price', 'score', 'reviews', 'open_now', 'distance'], isNew: true }),
      ),
    ).toEqual([]);
    expect(formatHighlights(card({ highlights: ['open_now'], openNow: false }))).toEqual([]);
  });

  it('sin motivos no hay nada que mostrar', () => {
    expect(formatHighlights(card())).toEqual([]);
  });
});
