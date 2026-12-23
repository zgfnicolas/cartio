import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import {
  favorites,
  menuCategories,
  menuItems,
  merchantTypes,
  type merchants,
  openingHours,
  reviews,
  rewards,
} from '../../src/db/schema/index.ts';
import { createAssistantCatalogRepository } from '../../src/modules/assistant/assistant-catalog.repository.ts';
import { createAssistantCatalogService } from '../../src/modules/assistant/assistant-catalog.service.ts';
import { createAssistantSearchService } from '../../src/modules/assistant/assistant-search.service.ts';
import {
  createAssistantTools,
  type AssistantToolName,
} from '../../src/modules/assistant/assistant-tools.ts';
import { createMenuAssistantRepository } from '../../src/modules/menu/menu-assistant.repository.ts';
import { createMenuAssistantService } from '../../src/modules/menu/menu-assistant.service.ts';
import { createMerchantAssistantRepository } from '../../src/modules/merchants/merchants-assistant.repository.ts';
import { createMerchantAssistantService } from '../../src/modules/merchants/merchants-assistant.service.ts';
import { createRedemptionsAssistantRepository } from '../../src/modules/redemptions/redemptions-assistant.repository.ts';
import { createMerchantFavoritesRepository } from '../../src/modules/merchants/merchants-favorites.repository.ts';
import { createMerchantFavoritesService } from '../../src/modules/merchants/merchants-favorites.service.ts';
import { createRedemptionsAssistantService } from '../../src/modules/redemptions/redemptions-assistant.service.ts';
import { createReviewsAssistantRepository } from '../../src/modules/reviews/reviews-assistant.repository.ts';
import { createReviewsAssistantService } from '../../src/modules/reviews/reviews-assistant.service.ts';
import { createMerchant, createStamp, createUser, createVisit } from '../support/fixtures.ts';
import { redactedReview } from './redacted-columns.ts';

const db = createDb(inject('databaseUrl'));
const queryVector = [1, ...Array<number>(383).fill(0)];
const lessSimilarVector = [0.8, 0.6, ...Array<number>(382).fill(0)];
const now = () => new Date('2026-12-03T15:00:00.000Z');
const categories = new Map<string, string>();

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values([
    { slug: 'cafe', name: 'Cafetería' },
    { slug: 'restaurant', name: 'Restaurante' },
  ]);
  categories.clear();
});

afterAll(async () => db.$client.end());

const createTestMerchant = (overrides: Partial<typeof merchants.$inferInsert> = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });

async function createTestMenuItem(
  merchantId: string,
  overrides: Partial<typeof menuItems.$inferInsert> = {},
) {
  let categoryId = categories.get(merchantId);
  if (!categoryId) {
    const [category] = await db
      .insert(menuCategories)
      .values({ merchantId, name: 'Menú del asistente' })
      .returning({ id: menuCategories.id });
    if (!category) throw new Error('No se pudo crear la categoría de prueba');
    categoryId = category.id;
    categories.set(merchantId, categoryId);
  }

  const [item] = await db
    .insert(menuItems)
    .values({
      merchantId,
      categoryId,
      name: 'Producto de prueba',
      priceCents: 2500,
      ...overrides,
    })
    .returning();
  if (!item) throw new Error('No se pudo crear el producto de prueba');
  return item;
}

async function createTestReview(
  merchantId: string,
  overrides: Partial<typeof reviews.$inferInsert> = {},
) {
  const customer = await createUser(db);
  const staff = await createUser(db, { name: 'Empleado de prueba' });
  const visit = await createVisit(db, {
    customerId: customer.id,
    merchantId,
    staffId: staff.id,
    businessDate: '2026-12-03',
  });
  const [review] = await db
    .insert(reviews)
    .values({
      visitId: visit.id,
      customerId: customer.id,
      merchantId,
      overall: 5,
      body: ' '.repeat(90),
      embedding: queryVector,
      ...overrides,
      ...redactedReview({ body: ' '.repeat(90), ...overrides }),
    })
    .returning();
  if (!review) throw new Error('No se pudo crear la reseña de prueba');
  return review;
}

function setupTools(onToolError: (tool: AssistantToolName, error: unknown) => void = () => {}) {
  const menuService = createMenuAssistantService({
    repository: createMenuAssistantRepository(db),
    embedQuery: () => Promise.resolve(queryVector),
  });
  const merchantService = createMerchantAssistantService({
    repository: createMerchantAssistantRepository(db),
    now,
  });
  const reviewService = createReviewsAssistantService({
    repository: createReviewsAssistantRepository(db),
    embedQuery: () => Promise.resolve(queryVector),
  });
  const redemptionService = createRedemptionsAssistantService({
    repository: createRedemptionsAssistantRepository(db),
  });
  const catalogService = createAssistantCatalogService({
    repository: createAssistantCatalogRepository(db),
  });
  // Solo se leen los ids de favoritos del cliente de la sesión (#334); sin sesión no se consulta.
  const favorites = createMerchantFavoritesService({
    repository: createMerchantFavoritesRepository(db),
    storage: { publicUrl: (path: string) => path },
  });
  const searchService = createAssistantSearchService({
    menu: menuService,
    merchants: merchantService,
    reviews: reviewService,
    redemptions: redemptionService,
    favorites,
    catalog: catalogService,
  });
  return createAssistantTools(searchService, { onToolError });
}

describe('herramientas del asistente en PostgreSQL con pgvector y PostGIS', () => {
  it('busca productos visibles dentro del precio y ordena por relevancia, con RN-15 como desempate', async () => {
    const merchant = await createTestMerchant({
      name: 'Parrilla del Centro',
      scoreSum: 500,
      reviewCount: 100,
    });
    const mostRelevant = await createTestMenuItem(merchant.id, {
      name: 'Asado muy parecido',
      priceCents: 4000,
      scoreSum: 18,
      reviewCount: 5,
      embedding: queryVector,
    });
    await createTestMenuItem(merchant.id, {
      name: 'Asado mejor puntuado',
      priceCents: 5000,
      scoreSum: 25,
      reviewCount: 5,
      embedding: lessSimilarVector,
    });
    await createTestMenuItem(merchant.id, {
      name: 'Muy caro',
      priceCents: 9000,
      embedding: queryVector,
    });
    await createTestMenuItem(merchant.id, {
      name: 'Agotado',
      available: false,
      embedding: queryVector,
    });
    await createTestMenuItem(merchant.id, {
      name: 'Archivado',
      archivedAt: now(),
      embedding: queryVector,
    });
    const inactiveMerchant = await createTestMerchant({
      name: 'Comercio inactivo',
      active: false,
    });
    await createTestMenuItem(inactiveMerchant.id, {
      name: 'No visible',
      embedding: queryVector,
    });

    const tools = setupTools();
    const response = await tools.execute('search_dishes', {
      query: 'asado',
      maxPriceCents: 6000,
      limit: 1,
    });

    expect(response).toMatchObject({
      ok: true,
      tool: 'search_dishes',
      result: {
        results: [
          {
            // Parecido por significado y por palabras: gana aunque el otro tenga mejor puntaje.
            menuItemId: mostRelevant.id,
            name: 'Asado muy parecido',
            priceCents: 4000,
            adjustedScore: 3.95,
          },
        ],
      },
    });
  });

  it('busca comercios activos por filtros estructurados y cercanía sin exponer coordenadas', async () => {
    const openMerchant = await createTestMerchant({
      name: 'Café del Centro',
      description: 'Cafetería con pastelería',
      location: { x: -58.834, y: -27.467 },
      scoreSum: 36,
      reviewCount: 8,
    });
    await db.insert(openingHours).values({
      merchantId: openMerchant.id,
      dayOfWeek: 4,
      opensAt: '11:00',
      closesAt: '18:00',
    });
    await createTestMerchant({
      name: 'Café inactivo',
      active: false,
      location: { x: -58.834, y: -27.467 },
    });
    await createTestMerchant({
      name: 'Café lejano',
      location: { x: -58.6, y: -27.467 },
    });

    const toolErrors: unknown[] = [];
    const response = await setupTools((_tool, error) => toolErrors.push(error)).execute(
      'search_merchants',
      {
        query: 'café',
        types: ['cafe'],
        openNow: true,
        near: true,
        limit: 5,
      },
      { location: { longitude: -58.834, latitude: -27.467 } },
    );
    const toolError = toolErrors[0];
    if (toolError instanceof Error) throw toolError;
    expect(toolErrors).toEqual([]);

    expect(response).toMatchObject({
      ok: true,
      tool: 'search_merchants',
      result: {
        results: [
          {
            merchantId: openMerchant.id,
            name: 'Café del Centro',
            openNow: true,
          },
        ],
      },
    });
    if (response.ok && response.tool === 'search_merchants') {
      expect(response.result.results[0]).toHaveProperty('distanceMeters');
      expect(response.result.results[0]).not.toHaveProperty('location');
    }
  });

  it('rnf09 con near=false y ubicación calcula distanceMeters en PostGIS sin filtrar por radio (#279)', async () => {
    const far = await createTestMerchant({
      name: 'Café Lejano',
      typeSlug: 'cafe',
      location: { x: -58.6, y: -27.467 },
    });

    const response = await setupTools().execute(
      'search_merchants',
      { query: 'café', types: ['cafe'], near: false, limit: 5 },
      { location: { longitude: -58.834, latitude: -27.467 } },
    );

    expect(response).toMatchObject({ ok: true, tool: 'search_merchants' });
    if (response.ok && response.tool === 'search_merchants') {
      expect(response.result.results.map((row) => row.merchantId)).toEqual([far.id]);
      expect(response.result.results[0]?.distanceMeters).toBeGreaterThan(10_000);
    }
  });

  it('cruza platos con los filtros del comercio: servicios, medios de pago, precio y horario del domingo a la noche', async () => {
    const matching = await createTestMerchant({
      name: 'Parrilla abierta de noche',
      typeSlug: 'restaurant',
      priceRange: 2,
      services: ['wifi', 'delivery'],
      paymentMethods: ['debit', 'cash'],
    });
    await db.insert(openingHours).values({
      merchantId: matching.id,
      dayOfWeek: 0,
      opensAt: '19:00',
      closesAt: '23:30',
    });
    const closedAtNight = await createTestMerchant({
      name: 'Parrilla de mediodía',
      typeSlug: 'restaurant',
      priceRange: 2,
      services: ['wifi', 'delivery'],
      paymentMethods: ['debit', 'cash'],
    });
    await db.insert(openingHours).values({
      merchantId: closedAtNight.id,
      dayOfWeek: 0,
      opensAt: '11:00',
      closesAt: '16:00',
    });
    const noWifi = await createTestMerchant({
      name: 'Parrilla sin wifi',
      typeSlug: 'restaurant',
      priceRange: 2,
      services: ['delivery'],
      paymentMethods: ['debit'],
    });
    await db.insert(openingHours).values({
      merchantId: noWifi.id,
      dayOfWeek: 0,
      opensAt: '19:00',
      closesAt: '23:30',
    });
    for (const merchant of [matching, closedAtNight, noWifi]) {
      await createTestMenuItem(merchant.id, { name: 'Asado de tira', embedding: queryVector });
    }
    const tools = setupTools();
    const search = async (filters: Record<string, unknown>) => {
      const response = await tools.execute('search_dishes', {
        query: 'asado',
        limit: 10,
        ...filters,
      });
      if (!response.ok || response.tool !== 'search_dishes') throw new Error('falló la búsqueda');
      return response.result.results;
    };

    const sundayNight = await search({
      at: { day: 0, time: '21:00' },
      services: ['wifi'],
      paymentMethods: ['debit'],
      priceRanges: [1, 2],
      types: ['restaurant'],
    });
    expect(sundayNight.map((row) => row.merchantName)).toEqual(['Parrilla abierta de noche']);
    expect(sundayNight[0]?.merchant).toMatchObject({
      typeSlug: 'restaurant',
      priceRange: 2,
      openNow: false, // jueves a mediodía en el reloj del test
    });

    // Sin el horario aparecen los dos que tienen wifi; con un rango de precio distinto, ninguno.
    expect((await search({ services: ['wifi'] })).length).toBe(2);
    expect(await search({ priceRanges: [4] })).toEqual([]);
  });

  it('filtra comercios por puntaje mínimo, con el borde exacto y sin contar los "Nuevo"', async () => {
    await createTestMerchant({ name: 'Justo en el borde', scoreSum: 12, reviewCount: 3 }); // 4,0
    await createTestMerchant({ name: 'Por debajo', scoreSum: 11, reviewCount: 3 }); // 3,7
    await createTestMerchant({ name: 'Nuevo con buen puntaje', scoreSum: 10, reviewCount: 2 });

    const response = await setupTools().execute('search_merchants', { minScore: 4, limit: 10 });

    expect(response).toMatchObject({ ok: true, tool: 'search_merchants' });
    if (response.ok && response.tool === 'search_merchants') {
      expect(response.result.results.map((row) => row.name)).toEqual(['Justo en el borde']);
    }
  });

  it('los platos cercanos solo salen de comercios dentro del radio, con los filtros del comercio', async () => {
    const nearby = await createTestMerchant({
      name: 'Cerca',
      services: ['wifi'],
      location: { x: -58.834, y: -27.467 },
    });
    const far = await createTestMerchant({
      name: 'Lejos',
      services: ['wifi'],
      location: { x: -58.6, y: -27.467 },
    });
    for (const merchant of [nearby, far]) {
      await createTestMenuItem(merchant.id, { name: 'Asado de tira', embedding: queryVector });
    }

    const response = await setupTools().execute(
      'search_dishes',
      { query: 'asado', near: true, services: ['wifi'] },
      { location: { longitude: -58.834, latitude: -27.467 } },
    );

    expect(response).toMatchObject({ ok: true, tool: 'search_dishes' });
    if (response.ok && response.tool === 'search_dishes') {
      expect(response.result.results.map((row) => row.merchantName)).toEqual(['Cerca']);
    }
  });

  it('rnf09 los platos con near=false y ubicación incluyen comercios fuera del radio con distanceMeters (#279)', async () => {
    const far = await createTestMerchant({
      name: 'Lejos',
      services: ['wifi'],
      location: { x: -58.6, y: -27.467 },
    });
    await createTestMenuItem(far.id, { name: 'Asado de tira', embedding: queryVector });

    const response = await setupTools().execute(
      'search_dishes',
      { query: 'asado', near: false, services: ['wifi'] },
      { location: { longitude: -58.834, latitude: -27.467 } },
    );

    expect(response).toMatchObject({ ok: true, tool: 'search_dishes' });
    if (response.ok && response.tool === 'search_dishes') {
      expect(response.result.results.map((row) => row.merchantName)).toEqual(['Lejos']);
      expect(response.result.results[0]?.distanceMeters).toBeGreaterThan(10_000);
    }
  });

  it('los resúmenes del comercio no incluyen comercios desactivados y traen sus horarios', async () => {
    const active = await createTestMerchant({ name: 'Activo' });
    const inactive = await createTestMerchant({ name: 'Inactivo', active: false });
    await db.insert(openingHours).values({
      merchantId: active.id,
      dayOfWeek: 4,
      opensAt: '11:00',
      closesAt: '18:00',
    });
    const repository = createMerchantAssistantRepository(db);

    const rows = await repository.findPublicSummariesByIds([active.id, inactive.id]);

    expect(rows.map((row) => row.name)).toEqual(['Activo']);
    expect(rows[0]?.openingHours).toHaveLength(1);
    expect(await repository.findPublicSummariesByIds([])).toEqual([]);
  });

  it('con más comercios elegibles que el tope, los ids salen en un orden determinista', async () => {
    const ids: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      ids.push((await createTestMerchant({ name: `Comercio ${index}` })).id);
    }
    const repository = createMerchantAssistantRepository(db);

    const limited = await repository.findEligibleIds({ radiusMeters: 1000 }, 2);

    expect(limited).toEqual(ids.toSorted().slice(0, 2));
  });

  it('un filtro del comercio sin ningún comercio elegible no devuelve platos', async () => {
    const merchant = await createTestMerchant({ services: ['wifi'] });
    await createTestMenuItem(merchant.id, { name: 'Asado de tira', embedding: queryVector });

    const response = await setupTools().execute('search_dishes', {
      query: 'asado',
      services: ['parking'],
    });

    expect(response).toMatchObject({ ok: true, result: { results: [] } });
  });

  it('rechaza un día u hora inválidos del momento pedido', async () => {
    const tools = setupTools();

    expect(
      await tools.execute('search_dishes', {
        query: 'asado',
        at: { day: 9, time: '21:00' },
      }),
    ).toEqual({ ok: false, error: 'invalid_arguments' });
    expect(
      await tools.execute('search_merchants', { at: { day: 'today', time: '25:61' } }),
    ).toEqual({ ok: false, error: 'invalid_arguments' });
  });

  it('rn42 defensa en profundidad: search_review_insights no entrega datos personales de una reseña', async () => {
    const merchant = await createTestMerchant({ name: 'Comercio visible' });
    const personal = ['juan.perez@gmail.com', '11-5555-1234', '35.123.456'];
    await createTestReview(merchant.id, {
      title: 'Asado, llamame al 11-5555-1234',
      body: `Muy buen asado. Escribime a ${personal[0]}, mi cel es ${personal[1]} y mi DNI ${personal[2]}. `.repeat(
        2,
      ),
    });

    const response = await setupTools().execute('search_review_insights', {
      query: 'asado',
      limit: 5,
    });

    if (!response.ok || response.tool !== 'search_review_insights') {
      throw new Error('Falta la respuesta');
    }
    expect(response.result.results).toHaveLength(1);
    const text = JSON.stringify(response);
    for (const value of personal) expect(text).not.toContain(value);
    expect(text).toContain('[teléfono]');
  });

  it('solo busca reseñas publicadas y vigentes y no devuelve datos de autor', async () => {
    const merchant = await createTestMerchant({ name: 'Comercio visible' });
    const hiddenBy = await createUser(db, { role: 'admin' });
    const visible = await createTestReview(merchant.id, {
      title: 'Muy rico',
      body: 'Asado y guarnición. '.repeat(20),
    });
    await createTestReview(merchant.id, {
      status: 'hidden',
      hiddenAt: now(),
      hiddenBy: hiddenBy.id,
    });
    await createTestReview(merchant.id, { deletedAt: now() });
    const inactiveMerchant = await createTestMerchant({
      name: 'Comercio dado de baja',
      active: false,
    });
    await createTestReview(inactiveMerchant.id);

    const response = await setupTools().execute('search_review_insights', {
      query: 'asado',
      limit: 5,
    });

    expect(response).toMatchObject({
      ok: true,
      tool: 'search_review_insights',
      result: {
        results: [
          {
            reviewId: visible.id,
            merchantId: merchant.id,
            merchantName: 'Comercio visible',
            title: 'Muy rico',
          },
        ],
      },
    });
    if (response.ok && response.tool === 'search_review_insights') {
      expect(response.result.results[0]?.excerpt).toHaveLength(300);
      expect(response.result.results[0]).not.toHaveProperty('customerId');
      expect(response.result.results[0]).not.toHaveProperty('visitId');
      expect(response.result.results[0]).not.toHaveProperty('authorName');
    }
  });

  it('obtiene la ficha de un comercio activo con solo productos disponibles', async () => {
    const merchant = await createTestMerchant({
      name: 'Ficha pública',
      description: 'Comercio de prueba',
      scoreSum: 16,
      reviewCount: 4,
    });
    await createTestMenuItem(merchant.id, { name: 'Disponible', available: true });
    await createTestMenuItem(merchant.id, { name: 'Agotado', available: false });
    await createTestMenuItem(merchant.id, { name: 'Archivado', archivedAt: now() });

    const response = await setupTools().execute('get_merchant_details', {
      merchantId: merchant.id,
    });

    expect(response).toMatchObject({
      ok: true,
      tool: 'get_merchant_details',
      result: {
        result: {
          merchantId: merchant.id,
          name: 'Ficha pública',
          averageScore: 4,
          menuItems: [{ name: 'Disponible' }],
          menuTruncated: false,
        },
      },
    });
    if (response.ok && response.tool === 'get_merchant_details') {
      expect(response.result.result).not.toHaveProperty('location');
      expect(response.result.result).not.toHaveProperty('phone');
    }

    const inactiveMerchant = await createTestMerchant({ active: false });
    await expect(
      setupTools().execute('get_merchant_details', { merchantId: inactiveMerchant.id }),
    ).resolves.toEqual({ ok: true, tool: 'get_merchant_details', result: { result: null } });
  });

  it('lista la carta filtrada con get_menu y compara comercios activos con compare_merchants', async () => {
    const first = await createTestMerchant({ name: 'Bodegón Uno', scoreSum: 18, reviewCount: 4 });
    const second = await createTestMerchant({ name: 'Bodegón Dos', scoreSum: 15, reviewCount: 4 });
    const inactive = await createTestMerchant({ name: 'Bodegón Inactivo', active: false });
    await createTestMenuItem(first.id, {
      name: 'Fainá vegana',
      tags: ['vegan'],
      available: true,
    });
    await createTestMenuItem(first.id, {
      name: 'Milanesa clásica',
      tags: [],
      available: true,
    });
    const tools = setupTools();

    const menuResponse = await tools.execute('get_menu', {
      merchantId: first.id,
      dietaryTags: ['vegan'],
    });
    expect(menuResponse).toMatchObject({
      ok: true,
      tool: 'get_menu',
      result: {
        result: {
          merchantId: first.id,
          menuItems: [{ name: 'Fainá vegana', tags: ['vegan'] }],
        },
      },
    });

    const compareResponse = await tools.execute('compare_merchants', {
      merchantIds: [first.id, second.id, inactive.id],
    });
    expect(compareResponse).toMatchObject({
      ok: true,
      tool: 'compare_merchants',
      result: {
        truncated: false,
      },
    });
    if (compareResponse.ok && compareResponse.tool === 'compare_merchants') {
      expect(compareResponse.result.merchants.map((entry) => entry.profile.merchantId)).toEqual([
        first.id,
        second.id,
      ]);
    }
  });
});

describe('herramientas personales y scope mine en PostgreSQL (#334, RN-30)', () => {
  async function personalWorld() {
    const customer = await createUser(db);
    const other = await createUser(db);
    const staff = await createUser(db, { name: 'Empleado de prueba' });
    const favorite = await createTestMerchant({ name: 'Café Favorito' });
    const stamped = await createTestMerchant({ name: 'Café Con Sellos' });
    const stranger = await createTestMerchant({ name: 'Café Ajeno' });
    const inactive = await createTestMerchant({ name: 'Café Cerrado', active: false });
    const dishes = new Map<string, string>();
    for (const merchant of [favorite, stamped, stranger, inactive]) {
      await createTestMenuItem(merchant.id, { name: `Tostado vegano ${merchant.name}` });
      dishes.set(merchant.id, merchant.name);
    }
    const [item] = await db
      .select({ id: menuItems.id })
      .from(menuItems)
      .where(sql`${menuItems.merchantId} = ${stamped.id}`);
    if (!item) throw new Error('No se creó el plato de prueba');
    await db.insert(rewards).values({
      merchantId: stamped.id,
      menuItemId: item.id,
      stampCost: 5,
      name: 'Tostado gratis',
    });
    let day = 0;
    async function stamp(owner: string, merchantId: string) {
      day += 1;
      const visit = await createVisit(db, {
        customerId: owner,
        merchantId,
        staffId: staff.id,
        businessDate: `2026-11-${String(day).padStart(2, '0')}`,
      });
      await createStamp(db, visit);
    }
    await db.insert(favorites).values([
      { customerId: customer.id, merchantId: favorite.id },
      { customerId: customer.id, merchantId: inactive.id },
      { customerId: other.id, merchantId: stranger.id },
    ]);
    await stamp(customer.id, stamped.id);
    await stamp(customer.id, stamped.id);
    await stamp(other.id, stranger.id);
    return { customer, other, favorite, stamped, stranger, inactive };
  }

  it('rn30 scope mine en search_merchants solo devuelve favoritos y comercios con sellos del cliente de la sesión', async () => {
    const world = await personalWorld();
    const tools = setupTools();

    const mine = await tools.execute(
      'search_merchants',
      { scope: 'mine', limit: 10 },
      { customerId: world.customer.id },
    );
    const theirs = await tools.execute(
      'search_merchants',
      { scope: 'mine', limit: 10 },
      { customerId: world.other.id },
    );

    expect(mine).toMatchObject({ ok: true, tool: 'search_merchants' });
    const ids = (execution: typeof mine) =>
      execution.ok && execution.tool === 'search_merchants'
        ? execution.result.results.map((row) => row.merchantId).toSorted()
        : [];
    expect(ids(mine)).toEqual([world.favorite.id, world.stamped.id].toSorted());
    expect(ids(theirs)).toEqual([world.stranger.id]);
  });

  it('rn30 scope mine en search_dishes solo trae platos de los comercios del cliente y respeta los demás filtros', async () => {
    const world = await personalWorld();
    const tools = setupTools();

    const result = await tools.execute(
      'search_dishes',
      { query: 'tostado vegano', scope: 'mine', limit: 10 },
      { customerId: world.customer.id },
    );

    expect(result.ok && result.tool === 'search_dishes').toBe(true);
    const merchantIds =
      result.ok && result.tool === 'search_dishes'
        ? result.result.results.map((row) => row.merchantId).toSorted()
        : [];
    expect(merchantIds).toEqual([world.favorite.id, world.stamped.id].toSorted());
    expect(merchantIds).not.toContain(world.stranger.id);
    expect(merchantIds).not.toContain(world.inactive.id);
  });

  it('rn30 scope mine sin favoritos ni sellos responde no_personal_data, y sin sesión no consulta', async () => {
    await personalWorld();
    const loner = await createUser(db);
    const tools = setupTools();

    await expect(
      tools.execute('search_merchants', { scope: 'mine' }, { customerId: loner.id }),
    ).resolves.toEqual({ ok: false, error: 'no_personal_data' });
    await expect(tools.execute('search_merchants', { scope: 'mine' }, {})).resolves.toEqual({
      ok: false,
      error: 'personal_data_unavailable',
    });
  });

  it('rn24 my_favorites trae solo los favoritos activos del cliente y no mira el customerId de los argumentos', async () => {
    const world = await personalWorld();
    const tools = setupTools();
    const context = { customerId: world.customer.id };

    const response = await tools.execute('my_favorites', { limit: 10 }, context);
    expect(response).toMatchObject({ ok: true, tool: 'my_favorites' });
    expect(
      response.ok && response.tool === 'my_favorites'
        ? response.result.results.map((row) => row.merchantId)
        : [],
    ).toEqual([world.favorite.id]);

    await expect(
      tools.execute('my_favorites', { customerId: world.other.id }, context),
    ).resolves.toEqual({ ok: false, error: 'invalid_arguments' });
  });

  it('rn06 my_stamps devuelve el saldo y lo que falta para la recompensa, solo del cliente de la sesión', async () => {
    const world = await personalWorld();
    const tools = setupTools();

    const mine = await tools.execute('my_stamps', {}, { customerId: world.customer.id });
    const theirs = await tools.execute('my_stamps', {}, { customerId: world.other.id });

    expect(mine).toMatchObject({
      ok: true,
      tool: 'my_stamps',
      result: {
        results: [
          {
            merchantId: world.stamped.id,
            balance: 2,
            expiringSoon: 0,
            rewards: [{ name: 'Tostado gratis', stampCost: 5, stampsNeeded: 3 }],
          },
        ],
      },
    });
    expect(JSON.stringify(mine)).not.toContain(world.other.id);
    expect(theirs).toMatchObject({
      ok: true,
      result: { results: [{ merchantId: world.stranger.id, balance: 1 }] },
    });
  });
});
