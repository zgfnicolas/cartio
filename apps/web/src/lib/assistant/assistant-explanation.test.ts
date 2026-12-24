import type { AssistantRecommendationCard } from '@cartio/shared';
import { describe, expect, it } from 'vitest';

import {
  formatCriteria,
  formatHighlights,
  formatOpensAt,
  formatRelaxed,
} from './assistant-explanation';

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

  it('el orden por precio, los nuevos criterios y los kinds sin filtros', () => {
    expect(formatCriteria({ kind: 'dish', sort: 'price_asc' })).toBe(
      'Busqué platos ordenados del más barato al más caro',
    );
    expect(formatCriteria({ kind: 'reviews' })).toBe('Busqué reseñas');
    expect(formatCriteria({ kind: 'merchant_info' })).toBe('Busqué un comercio');
    expect(
      formatCriteria({
        kind: 'reward',
        dietaryTags: ['vegan', 'gluten_free'],
        maxSpendPerPersonCents: 1_500_000,
        hasReward: true,
        isNew: true,
        occasion: 'family',
        mealTime: 'afternoon_snack',
        serviceMode: 'dine_in',
        maxWaitTime: 'under_10',
        sort: 'popularity',
      }),
    ).toBe(
      'Busqué recompensas con opciones vegano y sin TACC de hasta $ 15.000 por persona con recompensas activas nuevos en Cartio para ir en familia para merienda con modalidad en el comercio con espera de menos de 10 min ordenados por popularidad',
    );
    expect(formatCriteria({ kind: 'compare', sort: 'wait_time' })).toBe(
      'Busqué comercios para comparar ordenados por menor espera',
    );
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

  it('rn30 formatea los 11 motivos ampliados solo cuando tienen respaldo en la tarjeta', () => {
    const rich = card({
      isNew: true,
      highlights: [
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
      ],
      menuItem: {
        menuItemId: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3',
        name: 'Tostón de palta',
        description: null,
        priceCents: 450_000,
        tags: ['vegan', 'gluten_free'],
        averageScore: 4.5,
        reviewCount: 6,
        adjustedScore: 4.3,
      },
      signals: {
        ambienceScore: 4.5,
        serviceScore: 4.2,
        valueScore: 4.1,
        typicalWaitTime: 'under_10',
        featuredReward: { name: 'Cortado gratis', stampCost: 1 },
        recentReviews90d: 8,
        verifiedTags: ['generous_portions', 'family_friendly', 'work_friendly'],
      },
    });

    expect(formatHighlights(rich).map(({ text }) => text)).toEqual([
      'Vegano · Sin TACC',
      'Ambiente 4,5',
      'Atención 4,2',
      'Espera: Menos de 10 min',
      'Precio-calidad 4,1',
      'Porciones abundantes',
      'Ideal para ir en familia',
      'Apto para trabajar',
      'Recompensa: Cortado gratis (1 sello)',
      'Muy elegido recientemente',
      'Nuevo en Cartio',
    ]);

    expect(
      formatHighlights(
        card({
          highlights: ['dietary'],
          menuItem: {
            menuItemId: 'c3c3c3c3-c3c3-4c3c-8c3c-c3c3c3c3c3c3',
            name: 'Bife de chorizo',
            description: null,
            priceCents: 950_000,
            tags: [],
            averageScore: 4.6,
            reviewCount: 5,
            adjustedScore: 4.4,
          },
          signals: { dietaryTags: ['vegan', 'gluten_free'] },
        }),
      ),
    ).toEqual([]);

    const unverified = card({
      isNew: false,
      highlights: [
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
      ],
      signals: {
        ambienceScore: 3.9,
        serviceScore: 3.8,
        valueScore: 3.5,
        typicalWaitTime: 'from_20_to_40',
        recentReviews90d: 4,
        verifiedTags: [],
      },
    });
    expect(formatHighlights(unverified)).toEqual([]);
  });
});

describe('lo que entendí, con lugar y exclusiones (#333)', () => {
  it('suma el lugar del catálogo y lo que se excluyó', () => {
    expect(
      formatCriteria({
        kind: 'dish',
        dietaryTags: ['vegan'],
        excludeDietaryTags: ['spicy'],
        excludeTypes: ['fast_food'],
        place: { slug: 'costanera', name: 'Costanera' },
        openNow: true,
      }),
    ).toBe(
      'Busqué platos con opciones vegano sin picante que no sean locales de comida rápida en Costanera abiertos ahora',
    );
  });
});

describe('formatRelaxed (#333)', () => {
  it('rn30 dice qué no se cumple, con el texto de la web para cada código cerrado', () => {
    expect(formatRelaxed(['open_now'])).toBe('No se cumple: abierto ahora.');
    expect(formatRelaxed(['open_now', 'price', 'distance'])).toBe(
      'No se cumple: abierto ahora, el precio pedido y la cercanía.',
    );
  });

  it('sin nada relajado no hay aviso', () => {
    expect(formatRelaxed(undefined)).toBeUndefined();
    expect(formatRelaxed([])).toBeUndefined();
  });
});

describe('formatOpensAt (#333)', () => {
  it('rn40 informa la próxima apertura de un comercio cerrado, hoy o mañana', () => {
    expect(
      formatOpensAt(
        card({ openNow: false, signals: { opensAt: { day: 'today', time: '20:00' } } }),
      ),
    ).toBe('Abre hoy a las 20:00');
    expect(
      formatOpensAt(
        card({ openNow: false, signals: { opensAt: { day: 'tomorrow', time: '09:30' } } }),
      ),
    ).toBe('Abre mañana a las 09:30');
  });

  it('no la informa si el comercio está abierto o el servidor no la mandó', () => {
    expect(
      formatOpensAt(card({ openNow: true, signals: { opensAt: { day: 'today', time: '20:00' } } })),
    ).toBeUndefined();
    expect(formatOpensAt(card({ openNow: false }))).toBeUndefined();
  });
});

describe('motivo reward con el avance de sellos (#334)', () => {
  const progress = (
    extra: Partial<{ balance: number; stampsNeeded: number; expiringSoon: number }>,
  ) =>
    card({
      highlights: ['reward'],
      signals: {
        featuredReward: { name: 'Café gratis', stampCost: 5 },
        stampProgress: {
          balance: 3,
          rewardName: 'Café gratis',
          stampsNeeded: 2,
          expiringSoon: 0,
          ...extra,
        },
      },
    });

  it('rn06 dice cuántos sellos tiene y cuántos le faltan', () => {
    expect(formatHighlights(progress({}))).toEqual([
      { key: 'reward', text: 'Tenés 3 sellos: te faltan 2 sellos para Café gratis' },
    ]);
    expect(formatHighlights(progress({ balance: 4, stampsNeeded: 1 }))[0]?.text).toBe(
      'Tenés 4 sellos: te falta 1 sello para Café gratis',
    );
    expect(formatHighlights(progress({ balance: 1 }))[0]?.text).toBe(
      'Tenés 1 sello: te faltan 2 sellos para Café gratis',
    );
  });

  it('rn06 avisa cuando ya puede canjear y cuántos sellos están por vencer', () => {
    expect(formatHighlights(progress({ balance: 5, stampsNeeded: 0, expiringSoon: 2 }))).toEqual([
      { key: 'reward', text: 'Tenés 5 sellos: ya podés canjear Café gratis · 2 por vencer' },
    ]);
  });

  it('sin avance de sellos conserva el texto de la recompensa del catálogo', () => {
    expect(
      formatHighlights(
        card({
          highlights: ['reward'],
          signals: { featuredReward: { name: 'Café gratis', stampCost: 5 } },
        }),
      ),
    ).toEqual([{ key: 'reward', text: 'Recompensa: Café gratis (5 sellos)' }]);
  });
});
