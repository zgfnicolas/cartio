import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { merchantTypes, type merchants, reviews } from '../../src/db/schema/index.ts';
import { createMerchantAssistantRepository } from '../../src/modules/merchants/merchants-assistant.repository.ts';
import { createMerchantAssistantService } from '../../src/modules/merchants/merchants-assistant.service.ts';
import { createReviewsAssistantRepository } from '../../src/modules/reviews/reviews-assistant.repository.ts';
import { createReviewsAssistantService } from '../../src/modules/reviews/reviews-assistant.service.ts';
import { createMerchant, createUser, createVisit } from '../support/fixtures.ts';
import { redactedReview } from './redacted-columns.ts';

// Búsqueda de comercios y reseñas del asistente (#275): palabras y trigramas además del
// significado. El embedding de la consulta es siempre el mismo vector; cada reseña tiene el suyo.

const db = createDb(inject('databaseUrl'));
const unit = (index: number) => Array.from({ length: 384 }, (_, position) => +(position === index));
const queryVector = unit(0);
const unrelatedVector = unit(1);

const merchantService = createMerchantAssistantService({
  repository: createMerchantAssistantRepository(db),
  now: () => new Date('2026-12-03T15:00:00.000Z'),
});
const reviewService = createReviewsAssistantService({
  repository: createReviewsAssistantRepository(db),
  embedQuery: () => Promise.resolve(queryVector),
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values([
    { slug: 'restaurant', name: 'Restaurante' },
    { slug: 'cafe', name: 'Cafetería' },
  ]);
});

afterAll(async () => db.$client.end());

const createShop = (name: string, overrides: Partial<typeof merchants.$inferInsert> = {}) =>
  createMerchant(db, { typeSlug: 'restaurant', name, ...overrides });

const shopNames = async (query: string, extra: { type?: 'cafe' | 'restaurant' } = {}) =>
  (
    await merchantService.search({ query, openNow: false, near: false, limit: 10, ...extra })
  ).results.map((row) => row.name);

describe('búsqueda de comercios del asistente en PostgreSQL', () => {
  it.each(['fogon', 'Fogón', 'parrilla', 'parrila fogon', 'dónde está la parrilla El Fogón?'])(
    'encuentra el comercio con tildes, mayúsculas y palabras sueltas: %s',
    async (query) => {
      await createShop('Parrilla El Fogón');
      await createShop('Sushi Paraná');

      expect(await shopNames(query)).toEqual(['Parrilla El Fogón']);
    },
  );

  it('encuentra el comercio con una falta de ortografía en el nombre', async () => {
    await createShop('Pizzería Horno de Barro');
    await createShop('Sushi Paraná');

    expect(await shopNames('pizeria')).toEqual(['Pizzería Horno de Barro']);
  });

  it('una frase natural encuentra el comercio por cualquiera de sus palabras', async () => {
    await createShop('Heladería Costanera', { description: 'Helados artesanales frente al río' });
    await createShop('Sushi Paraná');

    expect(await shopNames('una heladería para ir con los chicos')).toEqual([
      'Heladería Costanera',
    ]);
  });

  it('rn15 la relevancia manda sobre el puntaje: el nombre exacto gana al de mejor puntaje', async () => {
    await createShop('Parrilla El Fogón', { scoreSum: 9, reviewCount: 3 });
    await createShop('Bodegón del Puerto', {
      description: 'Una parrilla más',
      scoreSum: 50,
      reviewCount: 10,
    });

    expect((await shopNames('fogon parrilla'))[0]).toBe('Parrilla El Fogón');
  });

  it('rn26 no devuelve comercios desactivados y respeta el filtro de tipo', async () => {
    await createShop('Café Aurora', { typeSlug: 'cafe' });
    await createShop('Café Bruma', { typeSlug: 'restaurant' });
    await createShop('Café Cierre', { typeSlug: 'cafe', active: false });

    expect(await shopNames('café', { type: 'cafe' })).toEqual(['Café Aurora']);
  });

  it('sin relación con ningún comercio no devuelve nada', async () => {
    await createShop('Parrilla El Fogón');

    expect(await shopNames('restaurante coreano')).toEqual([]);
  });

  it('sin texto sigue ordenando por puntaje ajustado', async () => {
    await createShop('Comercio común', { scoreSum: 12, reviewCount: 3 });
    await createShop('Comercio mejor', { scoreSum: 14, reviewCount: 3 });

    expect((await shopNames('¿?'))[0]).toBe('Comercio mejor');
  });
});

async function createReview(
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
      body: 'La atención fue muy buena y volvería sin dudas a este lugar. '.repeat(2),
      embedding: unrelatedVector,
      ...overrides,
      ...redactedReview({
        body: 'La atención fue muy buena y volvería sin dudas a este lugar. '.repeat(2),
        ...overrides,
      }),
    })
    .returning();
  if (!review) throw new Error('No se pudo crear la reseña de prueba');
  return review;
}

const reviewIds = async (query: string) =>
  (await reviewService.search({ query, limit: 8 })).results.map((row) => row.reviewId);

describe('búsqueda de reseñas del asistente en PostgreSQL', () => {
  it('encuentra por palabras una reseña que no se parece por significado', async () => {
    const shop = await createShop('Parrilla El Fogón');
    const provoleta = await createReview(shop.id, {
      body: 'La provoleta a la parrilla estaba increíble, crocante por fuera y fundida adentro.',
    });
    await createReview(shop.id);

    expect(await reviewIds('provoletas')).toEqual([provoleta.id]);
  });

  it('suma las reseñas parecidas por significado aunque no compartan palabras', async () => {
    const shop = await createShop('Café Aurora');
    const parecida = await createReview(shop.id, { embedding: queryVector });
    await createReview(shop.id);

    expect(await reviewIds('algo sin ninguna palabra en común')).toEqual([parecida.id]);
  });

  it('rn30 no devuelve nada sin relación con ninguna reseña', async () => {
    const shop = await createShop('Café Aurora');
    await createReview(shop.id);

    expect(await reviewIds('tacos al pastor')).toEqual([]);
  });

  it('rn30 solo devuelve reseñas publicadas, vigentes y de comercios activos', async () => {
    const shop = await createShop('Visible');
    const inactive = await createShop('Dado de baja', { active: false });
    const admin = await createUser(db, { role: 'admin' });
    const body =
      'La milanesa napolitana estaba enorme y muy bien hecha, con mucho queso y salsa casera. Volvería mañana mismo.';
    const visible = await createReview(shop.id, { body });
    await createReview(shop.id, {
      body,
      status: 'hidden',
      hiddenAt: new Date(),
      hiddenBy: admin.id,
    });
    await createReview(shop.id, { body, deletedAt: new Date() });
    await createReview(inactive.id, { body });

    expect(await reviewIds('milanesa')).toEqual([visible.id]);
  });
});
