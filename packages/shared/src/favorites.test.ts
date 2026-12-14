import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  favoriteListResponseSchema,
  favoriteMerchantParamsSchema,
  favoriteMerchantSchema,
} from './favorites.ts';

const baseFavorite = {
  id: '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
  slug: 'cafe-del-barrio',
  name: 'Café del barrio',
  typeSlug: 'cafe',
  address: 'Junín 1234',
  priceRange: 2,
  logoUrl: null,
  coverUrl: 'https://storage.example.test/merchants/id/cover.webp',
  averageScore: null,
  reviewCount: 2,
  isNew: true,
  openNow: true,
  favoritedAt: '2026-12-06T14:00:00.000Z',
};

test('el parámetro de favorito acepta un UUID y rechaza valores inválidos o campos extra', () => {
  assert.ok(
    favoriteMerchantParamsSchema.safeParse({
      merchantId: '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
    }).success,
  );
  assert.equal(favoriteMerchantParamsSchema.safeParse({ merchantId: 'no-es-uuid' }).success, false);
  assert.equal(
    favoriteMerchantParamsSchema.safeParse({
      merchantId: '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
      extra: true,
    }).success,
    false,
  );
});

test('rn14 el comercio favorito acepta Nuevo con menos de 3 reseñas y puntuación desde 3', () => {
  assert.ok(favoriteMerchantSchema.safeParse(baseFavorite).success);
  assert.ok(
    favoriteMerchantSchema.safeParse({
      ...baseFavorite,
      reviewCount: 3,
      averageScore: 4.7,
      isNew: false,
    }).success,
  );
  // Inconsistencias con RN-14: Nuevo con puntuación o >= 3 reseñas sin puntuación.
  assert.equal(
    favoriteMerchantSchema.safeParse({ ...baseFavorite, averageScore: 4.5, isNew: true }).success,
    false,
  );
  assert.equal(
    favoriteMerchantSchema.safeParse({
      ...baseFavorite,
      reviewCount: 3,
      averageScore: null,
      isNew: false,
    }).success,
    false,
  );
  assert.equal(
    favoriteMerchantSchema.safeParse({
      ...baseFavorite,
      reviewCount: 4,
      averageScore: null,
      isNew: true,
    }).success,
    false,
  );
  assert.equal(
    favoriteMerchantSchema.safeParse({
      ...baseFavorite,
      reviewCount: 2,
      averageScore: 4.5,
      isNew: false,
    }).success,
    false,
  );
});

test('el listado de favoritos acepta items válidos y rechaza campos extra', () => {
  assert.ok(favoriteListResponseSchema.safeParse({ items: [] }).success);
  assert.ok(favoriteListResponseSchema.safeParse({ items: [baseFavorite] }).success);
  assert.equal(
    favoriteListResponseSchema.safeParse({ items: [baseFavorite], nextCursor: null }).success,
    false,
  );
});
