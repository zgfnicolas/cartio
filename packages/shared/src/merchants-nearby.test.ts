import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  NEARBY_DEFAULT_RADIUS_METERS,
  nearbyMerchantCardSchema,
  nearbyMerchantsRequestSchema,
  nearbyMerchantsResponseSchema,
  roundLocationTo100m,
} from './merchants-nearby.ts';

const origin = { longitude: -58.834123, latitude: -27.469214 };

test('la búsqueda por cercanía aplica el radio y el límite por defecto', () => {
  assert.deepEqual(nearbyMerchantsRequestSchema.parse({ location: origin }), {
    location: origin,
    radiusMeters: NEARBY_DEFAULT_RADIUS_METERS,
    limit: 20,
  });
});

test('acepta filtros del listado público y los bordes válidos de radio, límite y cursor', () => {
  assert.deepEqual(
    nearbyMerchantsRequestSchema.parse({
      location: origin,
      radiusMeters: 3000,
      q: '  cafe sur  ',
      type: 'cafe',
      openNow: true,
      minScore: 4.5,
      priceRange: [1, 2],
      tags: ['vegan', 'gluten_free'],
      cursor: 'cursor-1',
      limit: 10,
    }),
    {
      location: origin,
      radiusMeters: 3000,
      q: 'cafe sur',
      type: 'cafe',
      openNow: true,
      minScore: 4.5,
      priceRange: [1, 2],
      tags: ['vegan', 'gluten_free'],
      cursor: 'cursor-1',
      limit: 10,
    },
  );

  for (const valid of [
    { location: origin, radiusMeters: 100, limit: 1, cursor: 'a' },
    { location: origin, radiusMeters: 20_000, limit: 50, cursor: 'a'.repeat(512) },
  ]) {
    assert.equal(nearbyMerchantsRequestSchema.safeParse(valid).success, true);
  }
});

test('rnf09 roundLocationTo100m redondea a tres decimales y normaliza -0', () => {
  assert.deepEqual(roundLocationTo100m({ longitude: -58.8344, latitude: -27.4696 }), {
    longitude: -58.834,
    latitude: -27.47,
  });
  assert.deepEqual(roundLocationTo100m({ longitude: -0.0001, latitude: 0.0004 }), {
    longitude: 0,
    latitude: 0,
  });
});

test('rn14 la Puntuación mínima va de 1 a 5 en pasos de media estrella', () => {
  for (const minScore of [1, 3.5, 5]) {
    assert.equal(
      nearbyMerchantsRequestSchema.safeParse({ location: origin, minScore }).success,
      true,
    );
  }
  for (const minScore of [0.5, 4.2, 5.5, Number.NaN]) {
    assert.equal(
      nearbyMerchantsRequestSchema.safeParse({ location: origin, minScore }).success,
      false,
    );
  }
});

test('rechaza coordenadas, filtros, radios, límites y claves inválidas', () => {
  for (const body of [
    {},
    { location: { longitude: -181, latitude: -27.47 } },
    { location: { longitude: -58.83, latitude: 91 } },
    { location: { longitude: -58.83, latitude: -27.47, extra: 1 } },
    { location: origin, radiusMeters: 99 },
    { location: origin, radiusMeters: 20_001 },
    { location: origin, radiusMeters: 1500.5 },
    { location: origin, type: 'bar' },
    { location: origin, openNow: 'true' },
    { location: origin, priceRange: [] },
    { location: origin, priceRange: [0] },
    { location: origin, priceRange: [5] },
    { location: origin, priceRange: [1, 1] },
    { location: origin, tags: [] },
    { location: origin, tags: ['vegan', 'vegan'] },
    {
      location: origin,
      tags: ['vegan', 'vegetarian', 'gluten_free', 'spicy', 'lactose_free', 'vegan'],
    },
    { location: origin, cursor: '' },
    { location: origin, cursor: 'a'.repeat(513) },
    { location: origin, limit: 0 },
    { location: origin, limit: 51 },
    { location: origin, limit: 10.5 },
    { location: origin, q: '' },
    { location: origin, q: '   ' },
    { location: origin, q: 'a'.repeat(81) },
    { location: origin, q: 'cafe\0sur' },
    { location: origin, extra: true },
  ]) {
    assert.equal(nearbyMerchantsRequestSchema.safeParse(body).success, false, JSON.stringify(body));
  }
});

const baseCard = {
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

test('rn14 la tarjeta cercana exige distancia no negativa y Puntuación coherente', () => {
  assert.equal(
    nearbyMerchantCardSchema.safeParse({
      ...baseCard,
      averageScore: null,
      reviewCount: 2,
      isNew: true,
      distanceMeters: 0,
    }).success,
    true,
  );
  assert.equal(
    nearbyMerchantCardSchema.safeParse({
      ...baseCard,
      averageScore: 4.5,
      reviewCount: 3,
      isNew: false,
      distanceMeters: 350,
    }).success,
    true,
  );
  for (const distanceMeters of [-1, 120.5]) {
    assert.equal(
      nearbyMerchantCardSchema.safeParse({
        ...baseCard,
        averageScore: 4.5,
        reviewCount: 3,
        isNew: false,
        distanceMeters,
      }).success,
      false,
    );
  }
  assert.equal(
    nearbyMerchantCardSchema.safeParse({
      ...baseCard,
      averageScore: 4.5,
      reviewCount: 2,
      isNew: true,
      distanceMeters: 150,
    }).success,
    false,
  );
});

test('nearbyMerchantsResponseSchema valida items y nextCursor', () => {
  const validItem = {
    ...baseCard,
    averageScore: 4.5,
    reviewCount: 4,
    isNew: false,
    distanceMeters: 240,
  };

  assert.equal(
    nearbyMerchantsResponseSchema.safeParse({ items: [validItem], nextCursor: 'cursor-2' }).success,
    true,
  );
  assert.equal(
    nearbyMerchantsResponseSchema.safeParse({ items: [], nextCursor: null }).success,
    true,
  );
  assert.equal(
    nearbyMerchantsResponseSchema.safeParse({ items: [], nextCursor: 123 }).success,
    false,
  );
});
