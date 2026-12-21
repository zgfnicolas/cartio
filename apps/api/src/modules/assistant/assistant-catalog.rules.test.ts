import {
  AGENT_CATALOG_MAX_ALIASES,
  AGENT_CATALOG_MAX_CATEGORIES,
  AGENT_CATALOG_MAX_COMMENT_CHARS,
  AGENT_CATALOG_MAX_VOCABULARY_ITEMS,
} from '@cartio/shared';
import { describe, expect, it } from 'vitest';
import {
  buildAgentVocabulary,
  toMenuCategoryVocabulary,
  toMenuItemInsight,
  toMerchantInsight,
  toPlace,
  type MenuItemInsightRow,
  type MerchantInsightRow,
} from './assistant-catalog.rules.ts';

function merchantRow(overrides: Partial<MerchantInsightRow> = {}): MerchantInsightRow {
  return {
    merchantId: '00000000-0000-4000-8000-000000000001',
    publishedReviewCount: 10,
    recentReviews90d: 4,
    foodAvg: 4.6,
    serviceAvg: 4.3,
    ambienceAvg: 4.8,
    cleanlinessAvg: 4.5,
    valueForMoneyAvg: 4.1,
    wouldReturnRate: 0.9,
    reviewTagCounts: { nice_ambience: 5, fast: 2, work_friendly: 3, desconocida: 8 },
    occasionCounts: { couple: 4, friends: 2, rara: 1 },
    mealTimeCounts: { afternoon_snack: 6 },
    serviceModeCounts: { dine_in: 8, takeaway: 2 },
    medianSpendPerPersonCents: 950_000,
    typicalWaitTime: 'from_10_to_20',
    minPriceCents: 300_000,
    medianPriceCents: 600_000,
    maxPriceCents: 1_200_000,
    dietaryTagCounts: { gluten_free: 2, vegan: 1, vegetarian: 3 },
    categories: ['Cafetería', 'Pastelería'],
    activeRewardsCount: 2,
    cheapestRewardMenuItemId: '00000000-0000-4000-8000-000000000101',
    cheapestRewardName: 'Medialuna con café',
    cheapestRewardStampCost: 4,
    ...overrides,
  };
}

function itemRow(overrides: Partial<MenuItemInsightRow> = {}): MenuItemInsightRow {
  return {
    menuItemId: '00000000-0000-4000-8000-000000000101',
    merchantId: '00000000-0000-4000-8000-000000000001',
    tags: ['vegetarian', 'gluten_free', 'inexistente'],
    available: true,
    priceCents: 450_000,
    scoreSum: 23,
    reviewCount: 5,
    adjustedScore: 4.4,
    recommendRate: 0.85,
    recentCommentsRedacted: [
      'Excelente atención de [nombre] y porciones generosas.',
      'Muy rico café.',
      'Tercer comentario que no debe entrar.',
    ],
    ...overrides,
  };
}

describe('reglas del catálogo del agente', () => {
  it('calcula rasgos destacados con mínimo de reseñas y proporción, y descarta claves desconocidas', () => {
    const insight = toMerchantInsight(merchantRow());
    expect(insight.featuredTraits).toEqual(['nice_ambience', 'work_friendly']);
    expect(insight.reviewTagStats.map((stat) => stat.tag)).toEqual([
      'nice_ambience',
      'work_friendly',
      'fast',
    ]);
    expect(insight.aspectAverages).toEqual({
      food: 4.6,
      service: 4.3,
      ambience: 4.8,
      cleanliness: 4.5,
      valueForMoney: 4.1,
    });
    expect(insight.wouldReturnRate).toBe(0.9);
    expect(insight.medianSpendPerPersonCents).toBe(950_000);
    expect(insight.typicalWaitTime).toBe('from_10_to_20');
    expect(insight.menuPrices).toEqual({
      minCents: 300_000,
      medianCents: 600_000,
      maxCents: 1_200_000,
    });
    expect(insight.occasions).toEqual([
      { value: 'couple', count: 4, ratio: 0.6667 },
      { value: 'friends', count: 2, ratio: 0.3333 },
    ]);
    expect(insight.mealTimes).toEqual([{ value: 'afternoon_snack', count: 6, ratio: 1 }]);
    expect(insight.serviceModes).toEqual([
      { value: 'dine_in', count: 8, ratio: 0.8 },
      { value: 'takeaway', count: 2, ratio: 0.2 },
    ]);
    expect(insight.dietaryTagCounts).toEqual({
      gluten_free: 2,
      vegan: 1,
      vegetarian: 3,
      spicy: 0,
      lactose_free: 0,
    });
    expect(insight.rewards.cheapest?.stampCost).toBe(4);

    // Frontera exacta del 30 % (3/10 entra, 2/10 no) y desempate alfabético cuando empatan.
    const exactRatio = toMerchantInsight(
      merchantRow({
        publishedReviewCount: 10,
        reviewTagCounts: { work_friendly: 3, nice_ambience: 3, fast: 2 },
      }),
    );
    expect(exactRatio.featuredTraits).toEqual(['nice_ambience', 'work_friendly']);

    // Menos de 3 reseñas no habilita featuredTraits aunque la proporción sea 100 %.
    const smallSample = toMerchantInsight(
      merchantRow({ publishedReviewCount: 2, reviewTagCounts: { fast: 2 } }),
    );
    expect(smallSample.featuredTraits).toEqual([]);

    // Exactamente 3 reseñas con 1/3 sí entra; espera inválida o recompensa incompleta caen a null.
    const boundary = toMerchantInsight(
      merchantRow({
        publishedReviewCount: 3,
        reviewTagCounts: { fast: 1, friendly_staff: 0 },
        typicalWaitTime: 'invalida',
        cheapestRewardName: null,
        categories: Array.from(
          { length: AGENT_CATALOG_MAX_CATEGORIES + 5 },
          (_, index) => `Cat ${index}`,
        ),
      }),
    );
    expect(boundary.featuredTraits).toEqual(['fast']);
    expect(boundary.typicalWaitTime).toBeNull();
    expect(boundary.rewards.cheapest).toBeNull();
    expect(boundary.categories).toHaveLength(AGENT_CATALOG_MAX_CATEGORIES);

    // 0 reseñas con conteo recibido no divide por cero.
    const zeroReviewsWithCounts = toMerchantInsight(
      merchantRow({ publishedReviewCount: 0, reviewTagCounts: { fast: 1 } }),
    );
    expect(zeroReviewsWithCounts.featuredTraits).toEqual([]);
    expect(zeroReviewsWithCounts.reviewTagStats).toEqual([{ tag: 'fast', count: 1, ratio: 0 }]);
  });

  it('rn15 y rn42 acota puntaje ajustado, filtra etiquetas inválidas y trunca comentarios anonimizados a 2', () => {
    const longComment = 'A'.repeat(AGENT_CATALOG_MAX_COMMENT_CHARS + 20);
    const insight = toMenuItemInsight(
      itemRow({
        available: false,
        tags: ['vegetarian', 'vegetarian', 'gluten_free', 'inexistente'],
        adjustedScore: 5.4,
        recentCommentsRedacted: ['  ', longComment, 'Segundo comentario válido.', 'Tercero'],
      }),
    );

    expect(insight.available).toBe(false);
    expect(insight.tags).toEqual(['vegetarian', 'gluten_free']);
    expect(insight.adjustedScore).toBe(5);
    expect(insight.recentCommentsRedacted).toHaveLength(2);
    expect([...(insight.recentCommentsRedacted[0] ?? '')]).toHaveLength(
      AGENT_CATALOG_MAX_COMMENT_CHARS,
    );
    expect(insight.recentCommentsRedacted[1]).toBe('Segundo comentario válido.');

    const lowerClamped = toMenuItemInsight(itemRow({ adjustedScore: -0.2 }));
    expect(lowerClamped.adjustedScore).toBe(0);
  });

  it('mapea lugares y construye vocabulario único deduplicando categorías por slug y respetando cotas', () => {
    const place = toPlace({
      id: '00000000-0000-4000-8000-000000000201',
      slug: 'costanera-sur',
      name: 'Costanera Sur',
      aliases: ['playa arazaty'],
      center: { x: -58.8535, y: -27.4795 },
      radiusMeters: 1000,
    });
    expect(place.center).toEqual({ longitude: -58.8535, latitude: -27.4795 });

    const categoryEntries = toMenuCategoryVocabulary([
      'Cafetería',
      'cafeteria',
      'Sin TACC',
      '   ',
      '***',
    ]);
    expect(categoryEntries).toHaveLength(3);
    expect(categoryEntries[0]).toEqual({
      key: 'cafeteria',
      label: 'Cafetería',
      aliases: ['cafetería', 'cafeteria'],
    });
    expect(categoryEntries[2]?.key).toBe('category');

    // Tope de alias por entrada y tope de categorías en vocabulario.
    const manyNames = Array.from(
      { length: AGENT_CATALOG_MAX_VOCABULARY_ITEMS + 15 },
      (_, index) => `Categoría ${index}`,
    );
    expect(toMenuCategoryVocabulary(manyNames)).toHaveLength(AGENT_CATALOG_MAX_VOCABULARY_ITEMS);

    const aliasCollision = Array.from(
      { length: AGENT_CATALOG_MAX_ALIASES + 5 },
      (_, index) => `${'a'.repeat(1)}_${index} café`,
    );
    const mergedAliases = toMenuCategoryVocabulary(
      aliasCollision.map((_, index) => `Café ${'!'.repeat(index + 1)}`),
    );
    expect(mergedAliases[0]?.aliases.length).toBeLessThanOrEqual(AGENT_CATALOG_MAX_ALIASES);

    const vocabulary = buildAgentVocabulary(['Cafetería'], [place]);
    expect(vocabulary.menuCategories).toHaveLength(1);
    expect(vocabulary.places).toHaveLength(1);
  });
});
