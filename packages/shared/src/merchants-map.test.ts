import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MAP_DEFAULT_LIMIT,
  MAP_MAX_LIMIT,
  MAP_MAX_SPAN_DEGREES,
  merchantMapQuerySchema,
  merchantMapResponseSchema,
} from './merchants-map.ts';

const validBounds = {
  west: '-58.85',
  south: '-27.49',
  east: '-58.80',
  north: '-27.45',
};

describe('esquema de consulta del viewport del mapa', () => {
  it('acepta un rectángulo válido con defaults y filtros combinados', () => {
    const parsed = merchantMapQuerySchema.parse({
      ...validBounds,
      q: '  heladería  ',
      type: 'cafe',
      openNow: 'true',
      minScore: '3.5',
      priceRange: '1,2',
      tags: 'vegan,gluten_free',
    });

    assert.equal(parsed.west, -58.85);
    assert.equal(parsed.south, -27.49);
    assert.equal(parsed.east, -58.8);
    assert.equal(parsed.north, -27.45);
    assert.equal(parsed.q, 'heladería');
    assert.equal(parsed.type, 'cafe');
    assert.equal(parsed.openNow, true);
    assert.equal(parsed.minScore, 3.5);
    assert.deepEqual(parsed.priceRange, [1, 2]);
    assert.deepEqual(parsed.tags, ['vegan', 'gluten_free']);
    assert.equal(parsed.limit, MAP_DEFAULT_LIMIT);

    // Bordes válidos exactos: span de 1° y límites 1 y 200.
    const edgeMin = merchantMapQuerySchema.parse({
      west: '-59.0',
      south: '-28.0',
      east: String(-59.0 + MAP_MAX_SPAN_DEGREES),
      north: String(-28.0 + MAP_MAX_SPAN_DEGREES),
      limit: '1',
    });
    assert.equal(edgeMin.limit, 1);

    const edgeMax = merchantMapQuerySchema.parse({
      ...validBounds,
      limit: String(MAP_MAX_LIMIT),
    });
    assert.equal(edgeMax.limit, MAP_MAX_LIMIT);
  });

  it('rechaza faltantes, vacíos, rectángulos invertidos o nulos, fuera de rango y área excesiva', () => {
    for (const invalid of [
      {},
      { ...validBounds, west: '' },
      { ...validBounds, south: '   ' },
      { ...validBounds, west: '-58.80', east: '-58.85' },
      { ...validBounds, west: '-58.85', east: '-58.85' },
      { ...validBounds, south: '-27.45', north: '-27.49' },
      { ...validBounds, south: '-27.49', north: '-27.49' },
      { ...validBounds, west: '-181', east: '-180' },
      { ...validBounds, west: '179.5', east: '180.5' },
      { ...validBounds, south: '-91', north: '-90' },
      { ...validBounds, north: '91' },
      { ...validBounds, east: 'Infinity' },
      {
        west: '-59.0',
        south: '-27.5',
        east: String(-59.0 + MAP_MAX_SPAN_DEGREES + 0.01),
        north: '-27.4',
      },
      {
        west: '-59.0',
        south: '-28.0',
        east: '-58.5',
        north: String(-28.0 + MAP_MAX_SPAN_DEGREES + 0.01),
      },
      { ...validBounds, limit: '0' },
      { ...validBounds, limit: String(MAP_MAX_LIMIT + 1) },
      { ...validBounds, q: '' },
      { ...validBounds, q: '   ' },
      { ...validBounds, q: 'a'.repeat(81) },
      { ...validBounds, q: 'cafe\0sur' },
      { ...validBounds, extra: 'no' },
    ]) {
      assert.equal(merchantMapQuerySchema.safeParse(invalid).success, false);
    }
  });
});

describe('esquema de respuesta del viewport del mapa', () => {
  it('rn14 valida pines con ubicación, truncated y consistencia de puntuación', () => {
    const baseItem = {
      id: '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b',
      slug: 'cafeteria-anden',
      name: 'Cafetería Andén',
      typeSlug: 'cafe',
      address: 'San Juan 1240',
      priceRange: 2,
      logoUrl: null,
      coverUrl: null,
      averageScore: 4.5,
      reviewCount: 4,
      isNew: false,
      openNow: true,
      location: { longitude: -58.834, latitude: -27.469 },
    };

    const parsed = merchantMapResponseSchema.parse({
      items: [
        baseItem,
        {
          ...baseItem,
          id: '1b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b',
          slug: 'heladeria-nueva',
          averageScore: null,
          reviewCount: 0,
          isNew: true,
        },
      ],
      truncated: false,
    });
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.truncated, false);

    assert.equal(
      merchantMapResponseSchema.safeParse({
        items: [{ ...baseItem, averageScore: 4.5, reviewCount: 2, isNew: false }],
        truncated: false,
      }).success,
      false,
    );
  });
});
