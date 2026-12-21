import { AGENT_CATALOG_MAX_VOCABULARY_ITEMS } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import {
  MAX_MENU_ITEM_INSIGHTS_ROWS,
  MAX_MERCHANT_INSIGHTS_ROWS,
  type AssistantCatalogRepository,
} from './assistant-catalog.repository.ts';
import type {
  MenuItemInsightRow,
  MerchantInsightRow,
  PlaceRow,
} from './assistant-catalog.rules.ts';
import { createAssistantCatalogService } from './assistant-catalog.service.ts';

function buildMerchantRow(index: number): MerchantInsightRow {
  return {
    merchantId: `00000000-0000-4000-8000-00000000000${index}`,
    publishedReviewCount: 5,
    recentReviews90d: 2,
    foodAvg: 4.5,
    serviceAvg: 4.2,
    ambienceAvg: 4.0,
    cleanlinessAvg: 4.4,
    valueForMoneyAvg: 4.1,
    wouldReturnRate: 0.8,
    reviewTagCounts: { nice_ambience: 3 },
    occasionCounts: { couple: 2 },
    mealTimeCounts: { dinner: 3 },
    serviceModeCounts: { dine_in: 4 },
    medianSpendPerPersonCents: 1_000_000,
    typicalWaitTime: 'from_10_to_20',
    minPriceCents: 350_000,
    medianPriceCents: 700_000,
    maxPriceCents: 1_100_000,
    dietaryTagCounts: { vegan: 1 },
    categories: ['Parrilla'],
    activeRewardsCount: 1,
    cheapestRewardMenuItemId: '00000000-0000-4000-8000-000000000101',
    cheapestRewardName: 'Provoleta de regalo',
    cheapestRewardStampCost: 6,
  };
}

function buildItemRow(index: number): MenuItemInsightRow {
  return {
    menuItemId: `00000000-0000-4000-8000-00000000010${index}`,
    merchantId: '00000000-0000-4000-8000-000000000001',
    tags: ['gluten_free'],
    available: true,
    priceCents: 850_000,
    scoreSum: 18,
    reviewCount: 4,
    adjustedScore: 4.4,
    recommendRate: 0.9,
    recentCommentsRedacted: ['Muy tierno y sabroso.'],
  };
}

const placeRow: PlaceRow = {
  id: '00000000-0000-4000-8000-000000000201',
  slug: 'peatonal-junin',
  name: 'Peatonal Junín',
  aliases: ['junín', 'la peatonal'],
  center: { x: -58.835, y: -27.4678 },
  radiusMeters: 500,
};

function setup(overrides: Partial<AssistantCatalogRepository> = {}) {
  const findMerchantInsights = vi
    .fn<AssistantCatalogRepository['findMerchantInsights']>()
    .mockResolvedValue([buildMerchantRow(1), buildMerchantRow(2)]);
  const findMenuItemInsights = vi
    .fn<AssistantCatalogRepository['findMenuItemInsights']>()
    .mockResolvedValue([buildItemRow(1), buildItemRow(2)]);
  const listPlaces = vi
    .fn<AssistantCatalogRepository['listPlaces']>()
    .mockResolvedValue([placeRow]);
  const listActiveMenuCategoryNames = vi
    .fn<AssistantCatalogRepository['listActiveMenuCategoryNames']>()
    .mockResolvedValue(['Parrilla', 'Bebidas']);

  const repository: AssistantCatalogRepository = {
    findMerchantInsights,
    findMenuItemInsights,
    listPlaces,
    listActiveMenuCategoryNames,
    ...overrides,
  };
  return {
    mocks: { findMerchantInsights, findMenuItemInsights, listPlaces, listActiveMenuCategoryNames },
    service: createAssistantCatalogService({ repository }),
  };
}

describe('servicio del catálogo del agente', () => {
  it('valida insights de comercios, pasa el filtro de IDs y recorta si supera maxBytes', async () => {
    const { service, mocks } = setup();
    const merchantIds = ['00000000-0000-4000-8000-000000000001'];
    const full = await service.getMerchantInsights({ merchantIds });
    expect(mocks.findMerchantInsights).toHaveBeenCalledWith(merchantIds);
    expect(full.truncated).toBe(false);
    expect(full.items).toHaveLength(2);
    expect(full.items[0]?.featuredTraits).toEqual(['nice_ambience']);

    const merchantMaxBytes = Math.max(100, full.bytes - 10);
    const oneOnly = await service.getMerchantInsights({
      maxBytes: merchantMaxBytes,
    });
    expect(oneOnly.truncated).toBe(true);
    expect(oneOnly.items).toHaveLength(1);
    expect(oneOnly.bytes).toBeLessThanOrEqual(merchantMaxBytes);
  });

  it('valida insights de platos con filtro y respeta maxBytes', async () => {
    const { service, mocks } = setup();
    const result = await service.getMenuItemInsights({
      merchantId: '00000000-0000-4000-8000-000000000001',
    });

    expect(mocks.findMenuItemInsights).toHaveBeenCalledWith({
      merchantId: '00000000-0000-4000-8000-000000000001',
      menuItemIds: undefined,
    });
    expect(result.items).toHaveLength(2);
    expect(result.truncated).toBe(false);

    const itemMaxBytes = result.bytes - 5;
    const single = await service.getMenuItemInsights({ maxBytes: itemMaxBytes });
    expect(single.truncated).toBe(true);
    expect(single.items).toHaveLength(1);
    expect(single.bytes).toBeLessThanOrEqual(itemMaxBytes);
  });

  it('marca truncated=true y recorta cuando el repositorio supera el tope de filas aunque entre en maxBytes', async () => {
    const uuid = (prefix: string, index: number) =>
      `${prefix}-0000-4000-8000-${String(index).padStart(12, '0')}`;

    const overMerchants = setup({
      findMerchantInsights: vi.fn().mockResolvedValue(
        Array.from({ length: MAX_MERCHANT_INSIGHTS_ROWS + 1 }, (_, index) => ({
          ...buildMerchantRow(1),
          merchantId: uuid('10000000', index + 1),
        })),
      ),
      findMenuItemInsights: vi.fn().mockResolvedValue(
        Array.from({ length: MAX_MENU_ITEM_INSIGHTS_ROWS + 1 }, (_, index) => ({
          ...buildItemRow(1),
          menuItemId: uuid('20000000', index + 1),
        })),
      ),
      listPlaces: vi.fn().mockResolvedValue(
        Array.from({ length: AGENT_CATALOG_MAX_VOCABULARY_ITEMS + 1 }, (_, index) => ({
          ...placeRow,
          id: uuid('30000000', index + 1),
          slug: `zona-${index + 1}`,
          name: `Zona ${index + 1}`,
        })),
      ),
    });

    const merchantsRes = await overMerchants.service.getMerchantInsights({ maxBytes: 1_000_000 });
    expect(merchantsRes.truncated).toBe(true);
    expect(merchantsRes.items).toHaveLength(MAX_MERCHANT_INSIGHTS_ROWS);
    expect(merchantsRes.bytes).toBeLessThanOrEqual(1_000_000);

    const itemsRes = await overMerchants.service.getMenuItemInsights({ maxBytes: 1_000_000 });
    expect(itemsRes.truncated).toBe(true);
    expect(itemsRes.items).toHaveLength(MAX_MENU_ITEM_INSIGHTS_ROWS);
    expect(itemsRes.bytes).toBeLessThanOrEqual(1_000_000);

    const placesRes = await overMerchants.service.listPlaces({ maxBytes: 1_000_000 });
    expect(placesRes.truncated).toBe(true);
    expect(placesRes.items).toHaveLength(AGENT_CATALOG_MAX_VOCABULARY_ITEMS);
    expect(placesRes.bytes).toBeLessThanOrEqual(1_000_000);
  });

  it('lista lugares mapeados y respeta maxBytes', async () => {
    const { service } = setup();
    const all = await service.listPlaces();
    expect(all.truncated).toBe(false);
    expect(all.items).toEqual([
      {
        id: placeRow.id,
        slug: 'peatonal-junin',
        name: 'Peatonal Junín',
        aliases: ['junín', 'la peatonal'],
        center: { longitude: -58.835, latitude: -27.4678 },
        radiusMeters: 500,
      },
    ]);

    const tooTight = await service.listPlaces({ maxBytes: 10 });
    expect(tooTight.truncated).toBe(true);
    expect(tooTight.items).toEqual([]);
  });

  it('arma el vocabulario único combinando enums cerrados, categorías activas y lugares dentro de maxBytes', async () => {
    const { service } = setup();
    const { vocabulary, truncated, bytes } = await service.getVocabulary();

    expect(truncated).toBe(false);
    expect(bytes).toBeGreaterThan(0);
    expect(vocabulary.places).toEqual([
      {
        id: placeRow.id,
        slug: 'peatonal-junin',
        name: 'Peatonal Junín',
        aliases: ['junín', 'la peatonal'],
        center: { longitude: -58.835, latitude: -27.4678 },
        radiusMeters: 500,
      },
    ]);
    expect(vocabulary.menuCategories.map((entry) => entry.label)).toEqual(['Parrilla', 'Bebidas']);
    expect(vocabulary.menuItemTags.some((entry) => entry.key === 'gluten_free')).toBe(true);

    const tightlyBounded = await service.getVocabulary({ maxBytes: bytes - 5 });
    expect(tightlyBounded.truncated).toBe(true);
    expect(tightlyBounded.vocabulary.places).toEqual([]);
    expect(tightlyBounded.bytes).toBeLessThan(bytes);

    // Recorte parcial cuando hay varios lugares y presupuesto ajustado.
    const secondPlace: PlaceRow = {
      ...placeRow,
      id: '00000000-0000-4000-8000-000000000202',
      slug: 'centro',
      name: 'Centro',
      aliases: ['microcentro'],
    };
    const multiPlace = setup({
      listPlaces: vi.fn().mockResolvedValue([placeRow, secondPlace]),
    });
    const twoPlaces = await multiPlace.service.getVocabulary();
    const onePlaceTight = await multiPlace.service.getVocabulary({
      maxBytes: twoPlaces.bytes - 10,
    });
    expect(onePlaceTight.truncated).toBe(true);
    expect(onePlaceTight.vocabulary.places).toHaveLength(1);
    expect(onePlaceTight.bytes).toBeLessThanOrEqual(twoPlaces.bytes - 10);

    // Con places vacío y maxBytes por debajo del baseBytes, recorta categorías y marca truncated.
    const noPlaces = setup({ listPlaces: vi.fn().mockResolvedValue([]) });
    const noPlacesFull = await noPlaces.service.getVocabulary();
    const trimmedCategories = await noPlaces.service.getVocabulary({
      maxBytes: noPlacesFull.bytes - 5,
    });
    expect(trimmedCategories.truncated).toBe(true);
    expect(trimmedCategories.vocabulary.places).toEqual([]);
    expect(trimmedCategories.vocabulary.menuCategories.length).toBeLessThan(2);
    expect(trimmedCategories.bytes).toBeLessThanOrEqual(noPlacesFull.bytes - 5);

    // Si el límite es menor al vocabulario estático mínimo, devuelve arreglos vacíos y truncated = true.
    const tinyBudget = await noPlaces.service.getVocabulary({ maxBytes: 100 });
    expect(tinyBudget.truncated).toBe(true);
    expect(tinyBudget.vocabulary.menuCategories).toEqual([]);
    expect(tinyBudget.vocabulary.places).toEqual([]);

    // Si el repositorio supera AGENT_CATALOG_MAX_VOCABULARY_ITEMS, acota antes de validar.
    const tooMany = setup({
      listActiveMenuCategoryNames: vi
        .fn()
        .mockResolvedValue(
          Array.from(
            { length: AGENT_CATALOG_MAX_VOCABULARY_ITEMS + 5 },
            (_, index) => `Categoría ${index}`,
          ),
        ),
    });
    const capped = await tooMany.service.getVocabulary({ maxBytes: 256_000 });
    expect(capped.truncated).toBe(true);
    expect(capped.vocabulary.menuCategories).toHaveLength(AGENT_CATALOG_MAX_VOCABULARY_ITEMS);
  });
});
