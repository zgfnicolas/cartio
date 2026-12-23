import { STATIC_AGENT_VOCABULARY, type MerchantInsight, type Place } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import { createAssistantSearchService } from './assistant-search.service.ts';

const MERCHANT_A = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const MERCHANT_B = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const PLACE_COSTANERA: Place = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'costanera',
  name: 'Costanera',
  aliases: ['costanera norte'],
  center: { longitude: -58.84, latitude: -27.46 },
  radiusMeters: 900,
};

const insight = (
  merchantId: string,
  overrides: Partial<MerchantInsight> = {},
): MerchantInsight => ({
  merchantId,
  publishedReviewCount: 5,
  recentReviews90d: 4,
  aspectAverages: {
    food: 4.5,
    service: 4.4,
    ambience: 4.6,
    cleanliness: 4.5,
    valueForMoney: 4.2,
  },
  wouldReturnRate: 0.9,
  reviewTagStats: [],
  featuredTraits: ['work_friendly'],
  occasions: [{ value: 'family', count: 3, ratio: 0.6 }],
  mealTimes: [{ value: 'lunch', count: 3, ratio: 0.6 }],
  serviceModes: [{ value: 'dine_in', count: 4, ratio: 0.8 }],
  medianSpendPerPersonCents: 900_000,
  typicalWaitTime: 'under_10',
  menuPrices: { minCents: 500_000, medianCents: 800_000, maxCents: 1_200_000 },
  dietaryTagCounts: {
    gluten_free: 2,
    vegan: 1,
    vegetarian: 2,
    spicy: 0,
    lactose_free: 1,
  },
  categories: ['Minutas'],
  rewards: {
    activeCount: 1,
    cheapest: {
      menuItemId: 'd1d1d1d1-d1d1-4d1d-8d1d-d1d1d1d1d1d1',
      name: 'Café gratis',
      stampCost: 5,
    },
  },
  ...overrides,
});

function setup(eligible: string[] | undefined = [MERCHANT_A, MERCHANT_B]) {
  const menu = {
    searchItems: vi.fn().mockResolvedValue({
      results: [
        {
          menuItemId: 'item-a',
          merchantId: MERCHANT_A,
          merchantSlug: 'a',
          merchantName: 'Local A',
          name: 'Milanesa',
          description: null,
          priceCents: 900_000,
          tags: ['gluten_free'],
          averageScore: 4.4,
          reviewCount: 4,
          isNew: false,
          adjustedScore: 4.3,
          similarity: 0.9,
        },
        {
          menuItemId: 'item-b',
          merchantId: MERCHANT_B,
          merchantSlug: 'b',
          merchantName: 'Local B',
          name: 'Milanesa Especial',
          description: null,
          priceCents: 750_000,
          tags: ['gluten_free'],
          averageScore: 4.6,
          reviewCount: 5,
          isNew: false,
          adjustedScore: 4.5,
          similarity: 0.9,
        },
      ],
    }),
    getAvailableByMerchant: vi.fn().mockResolvedValue({
      menuItems: [
        {
          menuItemId: 'item-a',
          categoryName: 'Minutas',
          name: 'Milanesa',
          description: null,
          priceCents: 900_000,
          tags: ['gluten_free'],
          averageScore: 4.4,
          reviewCount: 4,
          isNew: false,
          adjustedScore: 4.3,
        },
        {
          menuItemId: 'item-plain',
          categoryName: 'Minutas',
          name: 'Papas',
          description: null,
          priceCents: 400_000,
          tags: [],
          averageScore: null,
          reviewCount: 0,
          isNew: true,
          adjustedScore: 0,
        },
      ],
      menuTruncated: false,
    }),
  };

  const merchants = {
    search: vi.fn().mockResolvedValue({
      results: [
        {
          merchantId: MERCHANT_A,
          slug: 'a',
          name: 'Local A',
          typeSlug: 'restaurant',
          averageScore: 4.4,
          reviewCount: 5,
          isNew: false,
          adjustedScore: 4.3,
          openNow: true,
        },
      ],
    }),
    findEligibleMerchantIds: vi.fn().mockResolvedValue(eligible),
    getSummaries: vi.fn().mockResolvedValue(
      new Map([
        [
          MERCHANT_A,
          {
            typeSlug: 'restaurant',
            priceRange: 2,
            openNow: true,
            averageScore: 4.4,
            reviewCount: 5,
            isNew: false,
          },
        ],
      ]),
    ),
    getPublicSummary: vi.fn().mockResolvedValue({
      merchantId: MERCHANT_A,
      slug: 'a',
      name: 'Local A',
      typeSlug: 'restaurant',
      averageScore: 4.4,
      reviewCount: 5,
      isNew: false,
      adjustedScore: 4.3,
      openNow: true,
      description: null,
      address: 'Junín 100',
      priceRange: 2,
      services: ['wifi'],
      paymentMethods: ['debit'],
      openingHours: [],
    }),
    getPublicSummariesByIds: vi.fn().mockResolvedValue([
      {
        merchantId: MERCHANT_A,
        slug: 'a',
        name: 'Local A',
        typeSlug: 'restaurant',
        averageScore: 4.4,
        reviewCount: 5,
        isNew: false,
        adjustedScore: 4.3,
        openNow: true,
        description: null,
        address: 'Junín 100',
        priceRange: 2,
        services: ['wifi'],
        paymentMethods: ['debit'],
        openingHours: [],
      },
    ]),
  };

  const reviews = {
    search: vi.fn().mockResolvedValue({ results: [] }),
  };

  const redemptions = {
    findActiveRewards: vi.fn().mockResolvedValue({ results: [] }),
    listCustomerStampCards: vi.fn().mockResolvedValue({ cards: [] }),
    listStampMerchantIds: vi.fn().mockResolvedValue([]),
  };
  const favorites = { listActiveMerchantIds: vi.fn().mockResolvedValue([] as string[]) };

  const catalog = {
    getMerchantInsights: vi.fn().mockResolvedValue({
      items: [insight(MERCHANT_A), insight(MERCHANT_B, { typicalWaitTime: 'over_40' })],
      truncated: false,
      bytes: 200,
    }),
    getMenuItemInsights: vi.fn().mockResolvedValue({ items: [], truncated: false, bytes: 2 }),
    listPlaces: vi
      .fn()
      .mockResolvedValue({ items: [PLACE_COSTANERA], truncated: false, bytes: 100 }),
    getVocabulary: vi.fn().mockResolvedValue({
      vocabulary: { ...STATIC_AGENT_VOCABULARY, menuCategories: [], places: [PLACE_COSTANERA] },
      truncated: false,
      bytes: 500,
    }),
  };

  return {
    menu,
    merchants,
    reviews,
    redemptions,
    favorites,
    catalog,
    service: createAssistantSearchService({
      menu,
      merchants,
      reviews,
      redemptions,
      favorites,
      catalog,
    }),
  };
}

describe('createAssistantSearchService (#332)', () => {
  it('searchDishes cruza filtros duros, expande sinónimos, resuelve placeSlug y ordena con ranking', async () => {
    const { menu, merchants, service } = setup([MERCHANT_A, MERCHANT_B]);

    const { results } = await service.searchDishes(
      {
        query: 'milanga',
        near: false,
        openNow: true,
        dietaryTags: ['gluten_free'],
        excludeTerms: ['frita'],
        placeSlug: 'costanera',
        sort: [{ by: 'price', direction: 'asc' }],
        limit: 5,
      },
      undefined,
    );

    expect(merchants.findEligibleMerchantIds).toHaveBeenCalledWith(
      expect.objectContaining({
        openNow: true,
        near: true,
        maxDistanceMeters: 900,
      }),
      PLACE_COSTANERA.center,
    );
    expect(menu.searchItems).toHaveBeenCalledWith(
      expect.objectContaining({
        query: 'milanga',
        lexicalQuery: 'milanga milanesa',
        dietaryTags: ['gluten_free'],
        excludeTerms: ['frita'],
        merchantIds: [MERCHANT_A, MERCHANT_B],
      }),
      PLACE_COSTANERA.center,
    );
    expect(results.map((r) => r.menuItemId)).toEqual(['item-b', 'item-a']);
    expect(results[0]?.signals).toMatchObject({
      dietaryTags: ['gluten_free'],
      ambienceScore: 4.6,
      featuredReward: { name: 'Café gratis', stampCost: 5 },
    });
  });

  it('rn40 searchDishes y searchMerchants llevan la próxima apertura en las señales, no dentro del comercio (#333)', async () => {
    const { merchants, service } = setup();
    merchants.getSummaries.mockResolvedValueOnce(
      new Map([
        [
          MERCHANT_A,
          {
            typeSlug: 'restaurant',
            priceRange: 2,
            openNow: false,
            opensAt: { day: 'today', time: '20:00' },
            averageScore: 4.4,
            reviewCount: 5,
            isNew: false,
          },
        ],
      ]),
    );

    const dishes = await service.searchDishes(
      { query: 'milanga', near: false, openNow: false, limit: 5 },
      undefined,
    );

    const dish = dishes.results.find((item) => item.merchantId === MERCHANT_A);
    expect(dish?.signals).toMatchObject({ opensAt: { day: 'today', time: '20:00' } });
    expect(dish?.merchant).toMatchObject({ openNow: false });
    expect(dish?.merchant).not.toHaveProperty('opensAt');

    merchants.search.mockResolvedValueOnce({
      results: [
        {
          merchantId: MERCHANT_A,
          slug: 'a',
          name: 'Local A',
          typeSlug: 'restaurant',
          averageScore: 4.4,
          reviewCount: 5,
          isNew: false,
          adjustedScore: 4.3,
          openNow: false,
          opensAt: { day: 'tomorrow', time: '09:00' },
        },
      ],
    });
    const found = await service.searchMerchants(
      { near: false, openNow: false, limit: 5 },
      undefined,
    );

    expect(found.results[0]?.signals).toMatchObject({
      opensAt: { day: 'tomorrow', time: '09:00' },
    });
    expect(found.results[0]).not.toHaveProperty('opensAt');
  });

  it('searchMerchants filtra usando merchant_insights (ocasión, espera, recompensa)', async () => {
    const { merchants, catalog, service } = setup();
    catalog.getMerchantInsights.mockResolvedValueOnce({
      items: [
        insight(MERCHANT_A, { occasions: [{ value: 'family', count: 4, ratio: 0.8 }] }),
        insight(MERCHANT_B, {
          occasions: [{ value: 'work', count: 4, ratio: 0.8 }],
          rewards: { activeCount: 0, cheapest: null },
        }),
      ],
      truncated: false,
      bytes: 200,
    });

    const { results } = await service.searchMerchants(
      {
        openNow: false,
        near: false,
        occasion: 'family',
        hasReward: true,
        limit: 5,
      },
      undefined,
    );

    expect(merchants.search).toHaveBeenCalledWith(
      expect.objectContaining({
        eligibleMerchantIds: [MERCHANT_A],
      }),
      undefined,
    );
    expect(results[0]?.signals?.verifiedTags).toEqual(['work_friendly']);
  });

  it('implementa searchReviewInsights, getMerchantDetails, getMenu, compareMerchants, findRewards, resolvePlace y listVocabulary', async () => {
    const { menu, service, redemptions } = setup();

    const rev = await service.searchReviewInsights({ merchantId: MERCHANT_A, limit: 3 });
    expect(rev.merchantInsight?.merchantId).toBe(MERCHANT_A);

    const details = await service.getMerchantDetails(MERCHANT_A);
    expect(details?.insight?.merchantId).toBe(MERCHANT_A);
    expect(details?.menuItems).toHaveLength(2);

    const filteredMenu = await service.getMenu({
      merchantId: MERCHANT_A,
      dietaryTags: ['gluten_free'],
    });
    expect(menu.getAvailableByMerchant).toHaveBeenCalledWith(MERCHANT_A, undefined, [
      'gluten_free',
    ]);
    expect(filteredMenu?.menuItems.map((i) => i.menuItemId)).toEqual(['item-a']);

    const compared = await service.compareMerchants({ merchantIds: [MERCHANT_A, MERCHANT_B] });
    expect(compared.merchants).toHaveLength(1);

    await service.findRewards({ maxStampCost: 6, limit: 5 });
    expect(redemptions.findActiveRewards).toHaveBeenCalledWith({ maxStampCost: 6, limit: 5 });

    const places = await service.resolvePlace('costanera norte');
    expect(places.matches[0]?.slug).toBe('costanera');

    const vocab = await service.listVocabulary();
    expect(vocab.vocabulary.places[0]?.slug).toBe('costanera');
  });

  it('rn30 y rnf09 falla cerrado si placeSlug no existe y no atribuye dieta del comercio a un plato sin tags', async () => {
    const { menu, merchants, catalog, service } = setup();
    const location = { longitude: -58.83, latitude: -27.47 };

    const missingPlaceDish = await service.searchDishes(
      { placeSlug: 'barrio-inexistente', near: true, openNow: false, limit: 5 },
      location,
    );
    const missingPlaceMerchant = await service.searchMerchants(
      { placeSlug: 'barrio-inexistente', near: false, openNow: false, limit: 5 },
      location,
    );
    expect(missingPlaceDish.results).toEqual([]);
    expect(missingPlaceMerchant.results).toEqual([]);
    expect(menu.searchItems).not.toHaveBeenCalled();
    expect(merchants.search).not.toHaveBeenCalled();

    // Sin insights requeridos, searchMerchants consulta insights recién después solo para candidatos.
    await service.searchMerchants({ openNow: false, near: false, limit: 5 }, undefined);
    expect(catalog.getMerchantInsights).toHaveBeenCalledWith({
      merchantIds: [MERCHANT_A],
      maxBytes: Number.MAX_SAFE_INTEGER,
    });

    // Un plato sin tags (tags: []) no debe heredar dietaryTagCounts de otros platos del comercio.
    menu.searchItems.mockResolvedValueOnce({
      results: [
        {
          menuItemId: 'item-plain',
          merchantId: MERCHANT_A,
          merchantSlug: 'a',
          merchantName: 'Local A',
          name: 'Asado',
          description: null,
          priceCents: 900_000,
          tags: [],
          averageScore: 4.4,
          reviewCount: 4,
          isNew: false,
          adjustedScore: 4.3,
          similarity: 0.9,
        },
      ],
    });
    const plainDish = await service.searchDishes(
      { near: false, openNow: false, limit: 5 },
      undefined,
    );
    expect(plainDish.results[0]?.signals?.dietaryTags).toBeUndefined();
    expect(plainDish.results[0]?.signals?.ambienceScore).toBe(4.6);
  });

  it('rn31 acota las respuestas de getMerchantDetails dentro de MAX_TOOL_RESULT_BYTES', async () => {
    const { menu, service } = setup();
    menu.getAvailableByMerchant.mockResolvedValueOnce({
      menuItems: Array.from({ length: 50 }, (_, index) => ({
        menuItemId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        categoryName: 'Minutas',
        name: `Plato largo número ${index} con descripción extendida`,
        description: 'x'.repeat(120),
        priceCents: 500_000,
        tags: [],
        averageScore: 4.5,
        reviewCount: 5,
        isNew: false,
        adjustedScore: 4.4,
      })),
      menuTruncated: false,
    });

    const details = await service.getMerchantDetails(MERCHANT_A);
    expect(details?.menuTruncated).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(details), 'utf8')).toBeLessThanOrEqual(6_144);
  });
});

describe('datos del propio cliente en la búsqueda (#334, RN-30)', () => {
  const CUSTOMER = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
  const FAVORITE = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
  const STAMPED = 'e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2';

  it('rn30 listMyMerchantIds une favoritos y sellos sin repetir, favoritos primero', async () => {
    const { favorites, redemptions, service } = setup();
    favorites.listActiveMerchantIds.mockResolvedValue([FAVORITE, STAMPED]);
    redemptions.listStampMerchantIds.mockResolvedValue([STAMPED, MERCHANT_A]);

    await expect(service.listMyMerchantIds(CUSTOMER)).resolves.toEqual([
      FAVORITE,
      STAMPED,
      MERCHANT_A,
    ]);
    expect(favorites.listActiveMerchantIds).toHaveBeenCalledWith(CUSTOMER);
    expect(redemptions.listStampMerchantIds).toHaveBeenCalledWith(CUSTOMER);
  });

  it('rn30 searchDishes con restrictToMerchantIds los pasa como comercios elegibles', async () => {
    const { merchants, service } = setup();

    await service.searchDishes(
      { query: 'vegano', near: false, openNow: false, limit: 5 },
      undefined,
      [FAVORITE],
    );
    expect(merchants.findEligibleMerchantIds).toHaveBeenCalledWith(
      expect.objectContaining({ eligibleMerchantIds: [FAVORITE] }),
      undefined,
    );

    await service.searchDishes(
      { query: 'vegano', near: false, openNow: false, limit: 5 },
      undefined,
    );
    const lastFilters = merchants.findEligibleMerchantIds.mock.lastCall?.[0] as object;
    expect(lastFilters).not.toHaveProperty('eligibleMerchantIds');
  });

  it('rn30 searchMerchants con restrictToMerchantIds lo cruza con los insights, nunca los pisa', async () => {
    const { merchants, service } = setup();

    await service.searchMerchants({ near: false, openNow: false, limit: 5 }, undefined, [FAVORITE]);
    expect(merchants.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ eligibleMerchantIds: [FAVORITE] }),
      undefined,
    );

    await service.searchMerchants({ near: false, openNow: false, limit: 5 }, undefined, []);
    expect(merchants.search).toHaveBeenLastCalledWith(
      expect.objectContaining({ eligibleMerchantIds: [] }),
      undefined,
    );
  });

  it('rn30 listMyFavorites no busca si el cliente no tiene favoritos', async () => {
    const { favorites, merchants, service } = setup();
    favorites.listActiveMerchantIds.mockResolvedValue([]);
    merchants.search.mockClear();

    await expect(
      service.listMyFavorites(CUSTOMER, { openNow: false, limit: 5 }, undefined),
    ).resolves.toEqual({ results: [] });
    expect(merchants.search).not.toHaveBeenCalled();
  });

  it('rn30 listMyFavorites busca solo entre los favoritos del cliente', async () => {
    const { favorites, merchants, service } = setup();
    favorites.listActiveMerchantIds.mockResolvedValue([MERCHANT_A]);

    const { results } = await service.listMyFavorites(
      CUSTOMER,
      { openNow: true, types: ['restaurant'], limit: 3 },
      undefined,
    );

    expect(favorites.listActiveMerchantIds).toHaveBeenCalledWith(CUSTOMER);
    expect(merchants.search).toHaveBeenLastCalledWith(
      expect.objectContaining({
        eligibleMerchantIds: [MERCHANT_A],
        openNow: true,
        types: ['restaurant'],
      }),
      undefined,
    );
    expect(results.map((result) => result.merchantId)).toEqual([MERCHANT_A]);
  });

  it('rn06 listMyStamps pasa el cliente de la sesión y el plazo al servicio de cartones', async () => {
    const { redemptions, service } = setup();
    const card = {
      merchantId: STAMPED,
      merchantSlug: 'cafe',
      merchantName: 'Café',
      merchantTypeSlug: 'cafe',
      balance: 4,
      expiringSoon: 1,
      nextExpirationAt: '2027-01-10T15:00:00.000Z',
      rewards: [],
    };
    redemptions.listCustomerStampCards.mockResolvedValue({ cards: [card] });

    await expect(
      service.listMyStamps(CUSTOMER, { merchantId: STAMPED, expiringWithinDays: 15, limit: 4 }),
    ).resolves.toEqual({ results: [card] });
    expect(redemptions.listCustomerStampCards).toHaveBeenCalledWith({
      customerId: CUSTOMER,
      merchantId: STAMPED,
      withinDays: 15,
      limit: 4,
    });
  });
});
