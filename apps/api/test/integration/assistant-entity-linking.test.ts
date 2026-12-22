import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import {
  menuCategories,
  menuItems,
  merchants,
  searchSynonyms,
  stampPrograms,
} from '../../src/db/schema/index.ts';
import { runSeed } from '../../src/db/seed/run-seed.ts';
import { createAssistantEntityLinkingRepository } from '../../src/modules/assistant/assistant-entity-linking.repository.ts';

const NOW = new Date('2026-12-22T12:00:00-03:00');
const db = createDb(inject('databaseUrl'));
const repository = createAssistantEntityLinkingRepository(db);

const MERCHANT_CLOSE_1 = randomUUID();
const MERCHANT_CLOSE_2 = randomUUID();
const MERCHANT_INACTIVE = randomUUID();
const CATEGORY_CLOSE_1 = randomUUID();
const CATEGORY_CLOSE_2 = randomUUID();
const CATEGORY_INACTIVE_ONLY = randomUUID();
const CATEGORY_NO_VISIBLE_ITEMS = randomUUID();

beforeAll(async () => {
  await runSeed(db, { now: NOW, passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' } });

  // Dos comercios activos cercanos en nombre para probar desambiguación, y uno desactivado (RN-24).
  await db.insert(merchants).values([
    {
      id: MERCHANT_CLOSE_1,
      name: 'Bodegón del Paraná Centro',
      slug: 'bodegon-del-parana-centro',
      typeSlug: 'restaurant',
      address: 'Junín 100',
      location: { x: -58.835, y: -27.468 },
      priceRange: 2,
      active: true,
    },
    {
      id: MERCHANT_CLOSE_2,
      name: 'Bodegón del Paraná Sur',
      slug: 'bodegon-del-parana-sur',
      typeSlug: 'restaurant',
      address: 'Costanera 200',
      location: { x: -58.849, y: -27.479 },
      priceRange: 2,
      active: true,
    },
    {
      id: MERCHANT_INACTIVE,
      name: 'Restó Desactivado Fantasma',
      slug: 'resto-desactivado-fantasma',
      typeSlug: 'restaurant',
      address: 'Falsa 123',
      location: { x: -58.83, y: -27.46 },
      priceRange: 2,
      active: false,
    },
  ]);

  await db.insert(stampPrograms).values([
    { merchantId: MERCHANT_CLOSE_1, expirationDays: 180 },
    { merchantId: MERCHANT_CLOSE_2, expirationDays: 180 },
    { merchantId: MERCHANT_INACTIVE, expirationDays: 180 },
  ]);

  await db.insert(menuCategories).values([
    {
      id: CATEGORY_CLOSE_1,
      merchantId: MERCHANT_CLOSE_1,
      name: 'Hamburguesas Artesanales',
      sortOrder: 0,
    },
    {
      id: CATEGORY_CLOSE_2,
      merchantId: MERCHANT_CLOSE_2,
      name: 'Hamburguesas Artesanales',
      sortOrder: 0,
    },
    {
      id: CATEGORY_INACTIVE_ONLY,
      merchantId: MERCHANT_INACTIVE,
      name: 'Especiales Desactivados',
      sortOrder: 0,
    },
    {
      id: CATEGORY_NO_VISIBLE_ITEMS,
      merchantId: MERCHANT_CLOSE_1,
      name: 'Sin Platos Visibles',
      sortOrder: 1,
    },
  ]);

  // Un plato disponible y dos ocultos por visibilidad (no disponible / archivado) (RN-26, RN-30).
  await db.insert(menuItems).values([
    {
      id: randomUUID(),
      merchantId: MERCHANT_CLOSE_1,
      categoryId: CATEGORY_CLOSE_1,
      name: 'Milanesa Especial de la Casa',
      priceCents: 950_000,
      available: true,
      sortOrder: 0,
    },
    {
      id: randomUUID(),
      merchantId: MERCHANT_CLOSE_2,
      categoryId: CATEGORY_CLOSE_2,
      name: 'Burger Especial Sur',
      priceCents: 890_000,
      available: true,
      sortOrder: 0,
    },
    {
      id: randomUUID(),
      merchantId: MERCHANT_CLOSE_1,
      categoryId: CATEGORY_NO_VISIBLE_ITEMS,
      name: 'Oculto en Categoría Sin Stock',
      priceCents: 950_000,
      available: false,
      sortOrder: 0,
    },
    {
      id: randomUUID(),
      merchantId: MERCHANT_CLOSE_1,
      categoryId: CATEGORY_CLOSE_1,
      name: 'Milanesa Agotada Temporal',
      priceCents: 950_000,
      available: false,
      sortOrder: 1,
    },
    {
      id: randomUUID(),
      merchantId: MERCHANT_CLOSE_1,
      categoryId: CATEGORY_CLOSE_1,
      name: 'Milanesa Archivada Vieja',
      priceCents: 950_000,
      available: true,
      archivedAt: NOW,
      sortOrder: 2,
    },
  ]);
});

afterAll(async () => db.$client.end());

describe('vinculación de entidades y sinónimos con pg_trgm (RN-24, RN-26, RN-30)', () => {
  it('lee sinónimos curados desde search_synonyms', async () => {
    const synonyms = await repository.listSynonyms();
    expect(synonyms.length).toBeGreaterThanOrEqual(30);
    expect(synonyms).toContainEqual({
      term: 'milanga',
      targetKind: 'canonical_term',
      targetValue: 'milanesa',
    });
  });

  it('resuelve errores de tipeo en comercios, platos, categorías y lugares incluyendo alias', async () => {
    const merchantMatches = await repository.findCandidates('merchant', 'Bodegon del Parana');
    expect(merchantMatches.map((item) => item.id)).toEqual(
      expect.arrayContaining([MERCHANT_CLOSE_1, MERCHANT_CLOSE_2]),
    );

    const dishMatches = await repository.findCandidates('dish', 'Milaneza Especial');
    expect(dishMatches[0]?.name).toBe('Milanesa Especial de la Casa');

    const categoryMatches = await repository.findCandidates('category', 'Hamburgesas Artesanales');
    expect(categoryMatches.filter((item) => item.name === 'Hamburguesas Artesanales')).toHaveLength(
      1,
    );
    expect(categoryMatches[0]?.name).toBe('Hamburguesas Artesanales');
    for (let i = 1; i < categoryMatches.length; i += 1) {
      expect(categoryMatches[i - 1]!.score).toBeGreaterThanOrEqual(categoryMatches[i]!.score);
    }

    const emptyMatches = await repository.findCandidates('dish', 'zzzxxyyqwerty');
    expect(emptyMatches).toEqual([]);

    const placeByAlias = await repository.findCandidates('place', 'junin');
    expect(placeByAlias[0]?.slug).toBe('peatonal-junin');

    const placeByTypo = await repository.findCandidates('place', 'Costanra Norte');
    expect(placeByTypo[0]?.slug).toBe('costanera-norte');
  });

  it('rn24, rn26 y rn30 excluye comercios desactivados, platos ocultos y categorías sin platos visibles', async () => {
    const inactiveMerchant = await repository.findCandidates(
      'merchant',
      'Resto Desactivado Fantasma',
    );
    expect(inactiveMerchant.some((item) => item.id === MERCHANT_INACTIVE)).toBe(false);

    const hiddenDish = await repository.findCandidates('dish', 'Milanesa Agotada Temporal');
    expect(hiddenDish.some((item) => item.name.includes('Agotada'))).toBe(false);

    const archivedDish = await repository.findCandidates('dish', 'Milanesa Archivada Vieja');
    expect(archivedDish.some((item) => item.name.includes('Archivada'))).toBe(false);

    const inactiveCategory = await repository.findCandidates('category', 'Especiales Desactivados');
    expect(inactiveCategory.some((item) => item.name === 'Especiales Desactivados')).toBe(false);

    const hiddenItemsCategory = await repository.findCandidates('category', 'Sin Platos Visibles');
    expect(hiddenItemsCategory.some((item) => item.name === 'Sin Platos Visibles')).toBe(false);
  });

  it('aplica restricciones UNIQUE y CHECK reales de search_synonyms en PostgreSQL', async () => {
    await expect(
      db.insert(searchSynonyms).values({
        term: 'milanga',
        targetKind: 'canonical_term',
        targetValue: 'duplicado',
      }),
    ).rejects.toThrow();

    await expect(
      db.insert(searchSynonyms).values({
        term: 'nuevo-termino-check',
        targetKind: 'inventado' as 'canonical_term',
        targetValue: 'x',
      }),
    ).rejects.toThrow();
  });
});
