import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  merchantCardSchema,
  merchantFeaturedRewardSchema,
  merchantListQuerySchema,
} from './index.ts';

test('el listado sin filtros pide 20 comercios', () => {
  assert.deepEqual(merchantListQuerySchema.parse({}), { limit: 20 });
});

test('los filtros de la query se convierten a sus tipos', () => {
  assert.deepEqual(
    merchantListQuerySchema.parse({
      q: '  parrilla  ',
      type: 'cafe',
      openNow: 'true',
      minScore: '4.5',
      priceRange: '1,2',
      tags: 'vegan,gluten_free',
      limit: '10',
    }),
    {
      q: 'parrilla',
      type: 'cafe',
      openNow: true,
      minScore: 4.5,
      priceRange: [1, 2],
      tags: ['vegan', 'gluten_free'],
      limit: 10,
    },
  );
});

test('el parámetro q recorta espacios y rechaza vacío, exceso de 80 caracteres o NUL', () => {
  assert.equal(merchantListQuerySchema.parse({ q: '  Junín  ' }).q, 'Junín');
  assert.equal(merchantListQuerySchema.safeParse({ q: 'a'.repeat(80) }).success, true);
  for (const q of ['', '   ', 'a'.repeat(81), 'cafe\0sur']) {
    assert.equal(merchantListQuerySchema.safeParse({ q }).success, false, JSON.stringify(q));
  }
});

test('rn14 la Puntuación mínima va de 1 a 5 en pasos de media estrella', () => {
  for (const minScore of ['1', '3.5', '5'])
    assert.equal(merchantListQuerySchema.safeParse({ minScore }).success, true, minScore);
  for (const minScore of ['0.5', '4.2', '5.5', 'abc', ''])
    assert.equal(merchantListQuerySchema.safeParse({ minScore }).success, false, minScore);
});

test('rechaza valores fuera de catálogo, repetidos, parámetros desconocidos y límites inválidos', () => {
  for (const query of [
    { type: 'bar_de_tapas' },
    { openNow: 'si' },
    { priceRange: '0' },
    { priceRange: '5' },
    { priceRange: '1,1' },
    { priceRange: '' },
    { tags: 'keto' },
    { tags: 'vegan,vegan' },
    { limit: '0' },
    { limit: '51' },
    { sort: 'name' },
    { priceRange: ['1', '2'] },
  ])
    assert.equal(merchantListQuerySchema.safeParse(query).success, false, JSON.stringify(query));
});

const card = {
  id: '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f',
  slug: 'cafe-central',
  name: 'Café Central',
  typeSlug: 'cafe',
  address: 'Calle 123',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  openNow: true,
};

test('rn14 la tarjeta exige que la Puntuación y "Nuevo" coincidan con la cantidad de reseñas', () => {
  assert.equal(
    merchantCardSchema.safeParse({ ...card, averageScore: null, reviewCount: 2, isNew: true })
      .success,
    true,
  );
  assert.equal(
    merchantCardSchema.safeParse({ ...card, averageScore: 4.5, reviewCount: 3, isNew: false })
      .success,
    true,
  );
  assert.equal(
    merchantCardSchema.safeParse({ ...card, averageScore: 4.5, reviewCount: 2, isNew: true })
      .success,
    false,
  );
});

test('rn26 featuredReward acepta una recompensa válida y rechaza costos fuera de 1 a 50 sellos', () => {
  assert.deepEqual(merchantFeaturedRewardSchema.parse({ name: 'Café con leche', stampCost: 5 }), {
    name: 'Café con leche',
    stampCost: 5,
  });
  assert.equal(
    merchantCardSchema.safeParse({
      ...card,
      averageScore: null,
      reviewCount: 0,
      isNew: true,
      featuredReward: { name: 'Café con leche', stampCost: 5 },
    }).success,
    true,
  );
  assert.equal(
    merchantCardSchema.safeParse({
      ...card,
      averageScore: null,
      reviewCount: 0,
      isNew: true,
      featuredReward: null,
    }).success,
    true,
  );
  assert.equal(
    merchantCardSchema.safeParse({
      ...card,
      averageScore: null,
      reviewCount: 0,
      isNew: true,
    }).success,
    true,
  );
  for (const invalid of [
    { name: '', stampCost: 5 },
    { name: 'Café con leche', stampCost: 0 },
    { name: 'Café con leche', stampCost: 1.5 },
    { name: 'Café con leche', stampCost: 51 },
    { name: 'Café con leche', stampCost: 5, extra: true },
  ]) {
    assert.equal(merchantFeaturedRewardSchema.safeParse(invalid).success, false);
  }
});
