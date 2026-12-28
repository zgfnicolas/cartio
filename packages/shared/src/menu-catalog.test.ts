import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { menuItemCatalogQuerySchema, publicMenuItemCatalogResponseSchema } from './menu-catalog.ts';

describe('menu-catalog (catálogo público de platos)', () => {
  it('valida la query con valores por defecto y coerción de limit/maxPriceCents/openNow', () => {
    const parsed = menuItemCatalogQuerySchema.parse({
      q: '  empanadas  ',
      merchantType: 'restaurant',
      tag: 'gluten_free',
      maxPriceCents: '1200000',
      openNow: 'true',
      sort: 'price_asc',
      limit: '8',
    });
    assert.deepEqual(parsed, {
      q: 'empanadas',
      merchantType: 'restaurant',
      tag: 'gluten_free',
      maxPriceCents: 1_200_000,
      openNow: true,
      sort: 'price_asc',
      limit: 8,
    });
  });

  it('rechaza parámetros desconocidos, sort inválido, limit fuera de rango y NUL', () => {
    assert.equal(menuItemCatalogQuerySchema.safeParse({ extra: 'x' }).success, false);
    assert.equal(menuItemCatalogQuerySchema.safeParse({ sort: 'random' }).success, false);
    assert.equal(menuItemCatalogQuerySchema.safeParse({ limit: '31' }).success, false);
    assert.equal(menuItemCatalogQuerySchema.safeParse({ q: 'pizza\0' }).success, false);
  });

  it('rn14 valida la coherencia entre reviewCount, averageScore e isNew en la respuesta', () => {
    const baseItem = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Empanada de carne cortada a cuchillo',
      description: 'Horneada al barro',
      priceCents: 180000,
      photoUrl: null,
      tags: ['spicy'],
      categoryName: 'Empanadas',
      merchant: {
        id: '22222222-2222-4222-8222-222222222222',
        slug: 'la-esquina',
        name: 'La Esquina',
        typeSlug: 'restaurant',
        address: 'Junín 1234',
        priceRange: 2,
        logoUrl: null,
        openNow: true,
        featuredReward: { name: 'Empanada gratis', stampCost: 5 },
      },
    };

    const validNew = publicMenuItemCatalogResponseSchema.safeParse({
      items: [{ ...baseItem, averageScore: null, reviewCount: 2, isNew: true }],
      nextCursor: null,
    });
    assert.equal(validNew.success, true);

    const invalidNewWithScore = publicMenuItemCatalogResponseSchema.safeParse({
      items: [{ ...baseItem, averageScore: 4.5, reviewCount: 2, isNew: true }],
      nextCursor: null,
    });
    assert.equal(invalidNewWithScore.success, false);
  });
});
