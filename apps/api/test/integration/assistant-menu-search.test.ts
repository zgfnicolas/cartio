import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { menuCategories, menuItems, type merchants } from '../../src/db/schema/index.ts';
import { createMenuAssistantRepository } from '../../src/modules/menu/menu-assistant.repository.ts';
import { createMenuAssistantService } from '../../src/modules/menu/menu-assistant.service.ts';
import { createMerchant } from '../support/fixtures.ts';

// Búsqueda de platos del asistente (#275): significado + palabras + trigramas, con la relevancia
// antes que el puntaje. El embedding de la consulta es siempre el mismo vector; cada plato tiene el
// suyo, así se controla qué se parece por significado y qué solo se encuentra por palabras.

const db = createDb(inject('databaseUrl'));
const unit = (index: number) => Array.from({ length: 384 }, (_, position) => +(position === index));
const queryVector = unit(0);
const unrelatedVector = unit(1);

const service = createMenuAssistantService({
  repository: createMenuAssistantRepository(db),
  embedQuery: () => Promise.resolve(queryVector),
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});

afterAll(async () => db.$client.end());

async function createDish(
  merchant: typeof merchants.$inferSelect,
  name: string,
  overrides: Partial<typeof menuItems.$inferInsert> = {},
  categoryName = `Categoría ${randomUUID()}`,
) {
  const [category] = await db
    .insert(menuCategories)
    .values({ merchantId: merchant.id, name: categoryName })
    .returning({ id: menuCategories.id });
  if (!category) throw new Error('No se pudo crear la categoría de prueba');
  const [item] = await db
    .insert(menuItems)
    .values({
      merchantId: merchant.id,
      categoryId: category.id,
      name,
      priceCents: 9000,
      embedding: unrelatedVector,
      ...overrides,
    })
    .returning();
  if (!item) throw new Error('No se pudo crear el plato de prueba');
  return item;
}

const names = async (query: string, limit = 10) =>
  (await service.searchItems({ query, near: false, limit })).results.map((row) => row.name);

describe('búsqueda de platos del asistente en PostgreSQL', () => {
  it('rn15 la relevancia manda: la milanesa gana aunque la medialuna tenga mejor puntaje', async () => {
    const merchant = await createMerchant(db);
    // Los dos son relevantes: la milanesa por palabras y por significado; la medialuna, solo por
    // significado. El orden lo decide la relevancia, no el puntaje.
    await createDish(merchant, 'Milanesa napolitana', {
      scoreSum: 9,
      reviewCount: 3,
      embedding: queryVector,
    });
    await createDish(merchant, 'Medialuna de manteca', {
      scoreSum: 50,
      reviewCount: 10,
      embedding: queryVector,
    });

    expect(await names('milanesa')).toEqual(['Milanesa napolitana', 'Medialuna de manteca']);
  });

  it('encuentra un plato por el nombre de su categoría, con falta de ortografía ("hamburgesa")', async () => {
    const merchant = await createMerchant(db);
    await createDish(merchant, 'Smash clásica', {}, 'Hamburguesas');
    await createDish(merchant, 'Pizza muzzarella', {}, 'Pizzas');

    expect(await names('hamburgesa')).toEqual(['Smash clásica']);
    expect(await names('hamburguesas')).toEqual(['Smash clásica']);
  });

  it('un plato cuyo nombre coincide pesa más que uno que solo coincide por la categoría', async () => {
    const merchant = await createMerchant(db);
    await createDish(merchant, 'Smash clásica', {}, 'Hamburguesas');
    await createDish(merchant, 'Hamburguesa completa', {}, 'Platos');

    expect(await names('hamburguesa')).toEqual(['Hamburguesa completa', 'Smash clásica']);
  });

  it('encuentra "Café" escribiendo "cafe" sin tilde', async () => {
    const merchant = await createMerchant(db);
    await createDish(merchant, 'Café con medialunas');
    await createDish(merchant, 'Pizza muzzarella');

    expect(await names('cafe')).toEqual(['Café con medialunas']);
  });

  it('rn30 una consulta solo con símbolos no devuelve platos de relleno', async () => {
    const merchant = await createMerchant(db);
    await createDish(merchant, 'Milanesa napolitana');

    expect(await names('¿?')).toEqual([]);
  });

  it.each(['milanesas', 'Milanésa', 'MILANESA napolitana', '¿Dónde hay milanesa?'])(
    'encuentra la milanesa con plurales, tildes y mayúsculas: %s',
    async (query) => {
      const merchant = await createMerchant(db);
      await createDish(merchant, 'Milanesa napolitana');
      await createDish(merchant, 'Café con leche');

      expect(await names(query)).toEqual(['Milanesa napolitana']);
    },
  );

  it.each(['milaneza', 'probolleta', 'milanesa napolitna'])(
    'encuentra el plato con una falta de ortografía: %s',
    async (query) => {
      const merchant = await createMerchant(db);
      await createDish(merchant, 'Milanesa napolitana');
      await createDish(merchant, 'Provoleta a la parrilla');
      await createDish(merchant, 'Café con leche');

      const found = await names(query);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatch(/Milanesa napolitana|Provoleta a la parrilla/);
    },
  );

  it('encuentra por palabras un plato sin embedding todavía', async () => {
    const merchant = await createMerchant(db);
    await createDish(merchant, 'Milanesa a caballo', { embedding: null });

    expect(await names('milanesa')).toEqual(['Milanesa a caballo']);
  });

  it('rn30 no devuelve nada sin relación: ni por palabras ni por significado', async () => {
    const merchant = await createMerchant(db);
    await createDish(merchant, 'Medialuna de manteca', { scoreSum: 50, reviewCount: 10 });
    await createDish(merchant, 'Café con leche');

    expect(await names('tacos al pastor')).toEqual([]);
  });

  it('suma los platos parecidos por significado aunque no compartan palabras', async () => {
    const merchant = await createMerchant(db);
    await createDish(merchant, 'Helado de dulce de leche', { embedding: queryVector });
    await createDish(merchant, 'Café con leche');

    expect(await names('algo frío para el calor')).toEqual(['Helado de dulce de leche']);
  });

  it('rn26 no devuelve platos archivados, agotados ni de comercios desactivados', async () => {
    const merchant = await createMerchant(db);
    const inactive = await createMerchant(db, { active: false });
    await createDish(merchant, 'Milanesa visible');
    await createDish(merchant, 'Milanesa archivada', { archivedAt: new Date() });
    await createDish(merchant, 'Milanesa agotada', { available: false });
    await createDish(inactive, 'Milanesa de comercio desactivado');

    expect(await names('milanesa')).toEqual(['Milanesa visible']);
  });

  it('rn15 entre platos igual de relevantes gana el de mejor puntaje ajustado', async () => {
    const merchant = await createMerchant(db);
    await createDish(merchant, 'Milanesa simple', { scoreSum: 6, reviewCount: 3 });
    await createDish(merchant, 'Milanesa simple', { scoreSum: 15, reviewCount: 3 });

    const { results } = await service.searchItems({ query: 'milanesa', near: false, limit: 5 });

    expect(results.map((row) => row.reviewCount)).toEqual([3, 3]);
    expect(results[0]?.adjustedScore).toBeGreaterThan(results[1]?.adjustedScore ?? Infinity);
  });
});
