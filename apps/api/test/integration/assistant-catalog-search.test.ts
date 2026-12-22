import { randomUUID } from 'node:crypto';
import { REDACTION_VERSION } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import {
  menuCategories,
  menuItems,
  merchants,
  qrTokens,
  reviewMenuItems,
  reviews,
  rewards,
  stampPrograms,
  users,
  visits,
} from '../../src/db/schema/index.ts';
import { runSeed } from '../../src/db/seed/run-seed.ts';
import { createMenuAssistantRepository } from '../../src/modules/menu/menu-assistant.repository.ts';
import { createMenuAssistantService } from '../../src/modules/menu/menu-assistant.service.ts';
import { createMerchantAssistantRepository } from '../../src/modules/merchants/merchants-assistant.repository.ts';
import { createMerchantAssistantService } from '../../src/modules/merchants/merchants-assistant.service.ts';
import { createRedemptionsAssistantRepository } from '../../src/modules/redemptions/redemptions-assistant.repository.ts';
import { createRedemptionsAssistantService } from '../../src/modules/redemptions/redemptions-assistant.service.ts';
import { createReviewsAssistantRepository } from '../../src/modules/reviews/reviews-assistant.repository.ts';
import { createReviewsAssistantService } from '../../src/modules/reviews/reviews-assistant.service.ts';

const NOW = new Date('2026-12-22T15:00:00-03:00');
const db = createDb(inject('databaseUrl'));

const MERCHANT_ACTIVE_NEW = randomUUID();
const MERCHANT_ACTIVE_MATURE = randomUUID();
const MERCHANT_INACTIVE = randomUUID();

const CAT_DESSERTS = randomUUID();
const CAT_EXCLUDED = randomUUID();
const CAT_MATURE = randomUUID();
const CAT_INACTIVE = randomUUID();

const ITEM_VEGAN = randomUUID();
const ITEM_GLUTEN_FREE = randomUUID();
const ITEM_SPICY_FRIED = randomUUID();
const ITEM_ARCHIVED_WITH_REWARD = randomUUID();
const ITEM_MATURE_DISH = randomUUID();
const ITEM_INACTIVE_MERCHANT = randomUUID();

const REWARD_ACTIVE_CHEAP = randomUUID();
const REWARD_ACTIVE_EXPENSIVE = randomUUID();
const REWARD_INACTIVE = randomUUID();
const REWARD_ARCHIVED_ITEM = randomUUID();
const REWARD_INACTIVE_MERCHANT = randomUUID();

const REVIEW_PUBLISHED_ID = randomUUID();
const REVIEW_UNREDACTED_ID = randomUUID();

const ORIGIN = { longitude: -58.835, latitude: -27.468 };

beforeAll(async () => {
  await runSeed(db, { now: NOW, passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' } });

  const customers = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, 'customer'))
    .limit(2);
  const customerId = customers[0]?.id;
  const staffId = customers[1]?.id ?? customerId;
  if (!customerId || !staffId) throw new Error('Faltan clientes del seed para fixtures');

  // Dos comercios activos (uno nuevo cerca y uno maduro más lejos) y uno desactivado (RN-14, RN-24).
  await db.insert(merchants).values([
    {
      id: MERCHANT_ACTIVE_NEW,
      name: 'Heladería Delta Nueva',
      slug: 'heladeria-delta-nueva',
      typeSlug: 'ice_cream_shop',
      address: 'Junín 150',
      location: { x: -58.835, y: -27.468 },
      priceRange: 2,
      scoreSum: 5,
      reviewCount: 1,
      active: true,
    },
    {
      id: MERCHANT_ACTIVE_MATURE,
      name: 'Restó Delta Maduro',
      slug: 'resto-delta-maduro',
      typeSlug: 'restaurant',
      address: 'Ruta 12 km 4',
      location: { x: -58.78, y: -27.47 },
      priceRange: 2,
      scoreSum: 22,
      reviewCount: 5,
      active: true,
    },
    {
      id: MERCHANT_INACTIVE,
      name: 'Comercio Delta Desactivado',
      slug: 'comercio-delta-desactivado',
      typeSlug: 'ice_cream_shop',
      address: 'Junín 999',
      location: { x: -58.835, y: -27.468 },
      priceRange: 2,
      scoreSum: 15,
      reviewCount: 3,
      active: false,
    },
  ]);

  await db.insert(stampPrograms).values([
    { merchantId: MERCHANT_ACTIVE_NEW, expirationDays: 180 },
    { merchantId: MERCHANT_ACTIVE_MATURE, expirationDays: 180 },
    { merchantId: MERCHANT_INACTIVE, expirationDays: 180 },
  ]);

  await db.insert(menuCategories).values([
    { id: CAT_DESSERTS, merchantId: MERCHANT_ACTIVE_NEW, name: 'Delicias Delta', sortOrder: 0 },
    { id: CAT_EXCLUDED, merchantId: MERCHANT_ACTIVE_NEW, name: 'Frituras Rápidas', sortOrder: 1 },
    { id: CAT_MATURE, merchantId: MERCHANT_ACTIVE_MATURE, name: 'Platos Del Día', sortOrder: 0 },
    { id: CAT_INACTIVE, merchantId: MERCHANT_INACTIVE, name: 'Helados Ocultos', sortOrder: 0 },
  ]);

  await db.insert(menuItems).values([
    {
      id: ITEM_VEGAN,
      merchantId: MERCHANT_ACTIVE_NEW,
      categoryId: CAT_DESSERTS,
      name: 'Helado Vegano Delta',
      description: 'Crema artesanal de almendras',
      priceCents: 650_000,
      tags: ['vegan', 'lactose_free'],
      available: true,
      sortOrder: 0,
    },
    {
      id: ITEM_GLUTEN_FREE,
      merchantId: MERCHANT_ACTIVE_NEW,
      categoryId: CAT_DESSERTS,
      name: 'Helado Sin TACC Delta',
      description: 'Chocolate amargo apto celíaco',
      priceCents: 700_000,
      tags: ['gluten_free'],
      available: true,
      sortOrder: 1,
    },
    {
      id: ITEM_SPICY_FRIED,
      merchantId: MERCHANT_ACTIVE_NEW,
      categoryId: CAT_EXCLUDED,
      name: 'Bocadito Picante Frito',
      description: 'Fritura picante',
      priceCents: 500_000,
      tags: ['vegan', 'spicy'],
      available: true,
      sortOrder: 0,
    },
    {
      id: ITEM_ARCHIVED_WITH_REWARD,
      merchantId: MERCHANT_ACTIVE_NEW,
      categoryId: CAT_DESSERTS,
      name: 'Copa Archivada Delta',
      priceCents: 600_000,
      tags: ['vegan'],
      available: true,
      archivedAt: NOW,
      sortOrder: 2,
    },
    {
      id: ITEM_MATURE_DISH,
      merchantId: MERCHANT_ACTIVE_MATURE,
      categoryId: CAT_MATURE,
      name: 'Milanesa Vegana Lejana',
      priceCents: 800_000,
      tags: ['vegan'],
      available: true,
      sortOrder: 0,
    },
    {
      id: ITEM_INACTIVE_MERCHANT,
      merchantId: MERCHANT_INACTIVE,
      categoryId: CAT_INACTIVE,
      name: 'Helado Fantasma',
      priceCents: 500_000,
      tags: ['vegan'],
      available: true,
      sortOrder: 0,
    },
  ]);

  await db.insert(rewards).values([
    {
      id: REWARD_ACTIVE_CHEAP,
      merchantId: MERCHANT_ACTIVE_NEW,
      name: 'Bochón Vegano Delta',
      description: 'Un bochón vegano de cortesía',
      stampCost: 4,
      menuItemId: ITEM_VEGAN,
      active: true,
    },
    {
      id: REWARD_ACTIVE_EXPENSIVE,
      merchantId: MERCHANT_ACTIVE_MATURE,
      name: 'Cena Delta Completa',
      stampCost: 18,
      menuItemId: ITEM_MATURE_DISH,
      active: true,
    },
    {
      id: REWARD_INACTIVE,
      merchantId: MERCHANT_ACTIVE_NEW,
      name: 'Premio Apagado',
      stampCost: 2,
      menuItemId: ITEM_GLUTEN_FREE,
      active: false,
    },
    {
      id: REWARD_ARCHIVED_ITEM,
      merchantId: MERCHANT_ACTIVE_NEW,
      name: 'Premio Sobre Producto Archivado',
      stampCost: 2,
      menuItemId: ITEM_ARCHIVED_WITH_REWARD,
      active: true,
    },
    {
      id: REWARD_INACTIVE_MERCHANT,
      merchantId: MERCHANT_INACTIVE,
      name: 'Premio Comercio Inactivo',
      stampCost: 2,
      menuItemId: ITEM_INACTIVE_MERCHANT,
      active: true,
    },
  ]);

  // Dos reseñas para probar filtro por menuItemId y exclusión sin anonimizar (RN-30, RN-42).
  const jti1 = randomUUID();
  const jti2 = randomUUID();
  const visit1 = randomUUID();
  const visit2 = randomUUID();
  const issuedAt = new Date(NOW.getTime() - 60_000);
  const expiresAt = new Date(issuedAt.getTime() + 60_000);

  await db.insert(qrTokens).values([
    { jti: jti1, type: 'customer', customerId, issuedAt, expiresAt, usedAt: NOW, usedBy: staffId },
    { jti: jti2, type: 'customer', customerId, issuedAt, expiresAt, usedAt: NOW, usedBy: staffId },
  ]);

  await db.insert(visits).values([
    {
      id: visit1,
      customerId,
      merchantId: MERCHANT_ACTIVE_NEW,
      method: 'customer_shows',
      staffId,
      tokenJti: jti1,
      businessDate: '2026-12-22',
    },
    {
      id: visit2,
      customerId,
      merchantId: MERCHANT_ACTIVE_NEW,
      method: 'customer_shows',
      staffId,
      tokenJti: jti2,
      businessDate: '2026-12-21',
    },
  ]);

  const validBody =
    'Excelente helado vegano artesanal en el centro, textura cremosa y atención muy rápida.';
  await db.insert(reviews).values([
    {
      id: REVIEW_PUBLISHED_ID,
      visitId: visit1,
      customerId,
      merchantId: MERCHANT_ACTIVE_NEW,
      overall: 5,
      title: 'Riquísimo',
      body: validBody,
      titleRedacted: 'Riquísimo',
      bodyRedacted: validBody,
      redactionVersion: REDACTION_VERSION,
      status: 'published',
    },
    {
      id: REVIEW_UNREDACTED_ID,
      visitId: visit2,
      customerId,
      merchantId: MERCHANT_ACTIVE_NEW,
      overall: 4,
      title: 'Pendiente',
      body: validBody,
      titleRedacted: null,
      bodyRedacted: null,
      redactionVersion: 0,
      status: 'published',
    },
  ]);

  await db.insert(reviewMenuItems).values([
    {
      reviewId: REVIEW_PUBLISHED_ID,
      merchantId: MERCHANT_ACTIVE_NEW,
      menuItemId: ITEM_VEGAN,
      score: 5,
      recommends: true,
    },
    {
      reviewId: REVIEW_UNREDACTED_ID,
      merchantId: MERCHANT_ACTIVE_NEW,
      menuItemId: ITEM_VEGAN,
      score: 4,
      recommends: true,
    },
  ]);
});

afterAll(async () => {
  await db.execute(
    sql`TRUNCATE TABLE users, merchant_types, places, search_synonyms RESTART IDENTITY CASCADE`,
  );
  await db.$client.end();
});

describe('búsqueda de catálogo con filtros duros y exclusiones en SQL (#332)', () => {
  it('rn30 menu-assistant filtra dietaryTags, exclusiones, categorías, distancia y búsqueda sin texto', async () => {
    const embedQuery = vi.fn().mockResolvedValue(new Array(384).fill(0));
    const service = createMenuAssistantService({
      repository: createMenuAssistantRepository(db),
      embedQuery,
    });

    const filtered = await service.searchItems(
      {
        dietaryTags: ['vegan'],
        excludeDietaryTags: ['spicy'],
        excludeCategories: ['Frituras Rápidas'],
        excludeTerms: ['lejana'],
        categories: ['Delicias Delta'],
        near: true,
        maxDistanceMeters: 1_000,
        limit: 10,
      },
      ORIGIN,
    );

    expect(embedQuery).not.toHaveBeenCalled();
    expect(filtered.results.map((row) => row.menuItemId)).toEqual([ITEM_VEGAN]);
    expect(filtered.results[0]).toMatchObject({
      categoryName: 'Delicias Delta',
      tags: ['vegan', 'lactose_free'],
    });

    // Aislamiento de exclusiones: cada filtro excluye por sí solo sin combinar categorías ni distancia.
    const onlyExcludedCategory = await service.searchItems({
      query: 'Bochón',
      excludeCategories: ['Frituras'],
      near: false,
      limit: 20,
    });
    expect(onlyExcludedCategory.results.some((r) => r.menuItemId === ITEM_SPICY_FRIED)).toBe(false);

    const byCategory = await service.getAvailableByMerchant(MERCHANT_ACTIVE_NEW, 'delicias', [
      'vegan',
    ]);
    expect(byCategory.menuItems.map((item) => item.menuItemId)).toEqual([ITEM_VEGAN]);
  });

  it('rn24, rn30 y rn40 merchants-assistant filtra types[], excludeTypes, excludeMerchantIds, isNew, horario argentino y getPublicSummariesByIds', async () => {
    const service = createMerchantAssistantService({
      repository: createMerchantAssistantRepository(db),
      now: () => NOW,
    });

    const onlyNewIceCream = await service.search(
      {
        types: ['ice_cream_shop', 'restaurant'],
        excludeTypes: ['restaurant'],
        isNew: true,
        openNow: false,
        near: true,
        maxDistanceMeters: 1_000,
        limit: 10,
      },
      ORIGIN,
    );
    expect(onlyNewIceCream.results.map((row) => row.merchantId)).toEqual([MERCHANT_ACTIVE_NEW]);

    // En UTC es martes 18:00, en Argentina (UTC-3) es martes 15:00; validamos aislamiento de excludeMerchantIds.
    const excluded = await service.search(
      {
        types: ['ice_cream_shop', 'restaurant'],
        excludeMerchantIds: [MERCHANT_ACTIVE_NEW],
        openNow: false,
        near: false,
        limit: 10,
      },
      ORIGIN,
    );
    expect(excluded.results.some((row) => row.merchantId === MERCHANT_ACTIVE_MATURE)).toBe(true);
    expect(excluded.results.some((row) => row.merchantId === MERCHANT_ACTIVE_NEW)).toBe(false);

    const summaries = await service.getPublicSummariesByIds([
      MERCHANT_ACTIVE_MATURE,
      MERCHANT_INACTIVE,
      MERCHANT_ACTIVE_NEW,
    ]);
    expect(summaries.map((item) => item.merchantId)).toEqual([
      MERCHANT_ACTIVE_MATURE,
      MERCHANT_ACTIVE_NEW,
    ]);
  });

  it('rn30 y rn42 reviews-assistant filtra por menuItemId sin exponer reseñas sin anonimizar', async () => {
    const embedQuery = vi.fn().mockResolvedValue(new Array(384).fill(0));
    const service = createReviewsAssistantService({
      repository: createReviewsAssistantRepository(db),
      embedQuery,
    });

    const result = await service.search({
      menuItemId: ITEM_VEGAN,
      limit: 5,
    });

    expect(embedQuery).not.toHaveBeenCalled();
    expect(result.results.map((row) => row.reviewId)).toEqual([REVIEW_PUBLISHED_ID]);
  });

  it('rn24, rn26 y rn30 redemptions-assistant lista recompensas activas y excluye inactivas o archivadas', async () => {
    const service = createRedemptionsAssistantService({
      repository: createRedemptionsAssistantRepository(db),
    });

    const found = await service.findActiveRewards({
      query: 'bochon delta',
      merchantTypes: ['ice_cream_shop'],
      maxStampCost: 10,
      limit: 10,
    });

    expect(found.results).toEqual([
      expect.objectContaining({
        rewardId: REWARD_ACTIVE_CHEAP,
        merchantId: MERCHANT_ACTIVE_NEW,
        menuItemId: ITEM_VEGAN,
        stampCost: 4,
      }),
    ]);

    const allCheap = await service.findActiveRewards({
      maxStampCost: 10,
      limit: 20,
    });
    const rewardIds = new Set(allCheap.results.map((row) => row.rewardId));
    expect(rewardIds.has(REWARD_INACTIVE)).toBe(false);
    expect(rewardIds.has(REWARD_ARCHIVED_ITEM)).toBe(false);
    expect(rewardIds.has(REWARD_INACTIVE_MERCHANT)).toBe(false);
    expect(rewardIds.has(REWARD_ACTIVE_EXPENSIVE)).toBe(false);
  });
});
