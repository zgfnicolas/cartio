import { describe, expect, it } from 'vitest';
import {
  decodeMenuCatalogCursor,
  encodeMenuCatalogCursor,
  InvalidMenuCatalogCursorError,
} from './menu-catalog.rules.ts';

describe('menu-catalog.rules', () => {
  const sampleId = '11111111-1111-4111-8111-111111111111';

  it('codifica y decodifica el cursor preservando el orden solicitado', () => {
    const encoded = encodeMenuCatalogCursor({
      sort: 'price_asc',
      adjustedScore: 4.25,
      priceCents: 350000,
      id: sampleId,
    });
    expect(decodeMenuCatalogCursor(encoded, 'price_asc')).toEqual({
      sort: 'price_asc',
      adjustedScore: 4.25,
      priceCents: 350000,
      id: sampleId,
    });
  });

  it('rechaza cursor corrupto o de otro orden', () => {
    const encoded = encodeMenuCatalogCursor({
      sort: 'score',
      adjustedScore: 4.2,
      priceCents: 100000,
      id: sampleId,
    });
    expect(() => decodeMenuCatalogCursor(encoded, 'price_desc')).toThrow(
      InvalidMenuCatalogCursorError,
    );
    expect(() => decodeMenuCatalogCursor('no-es-un-cursor', 'score')).toThrow(
      InvalidMenuCatalogCursorError,
    );
  });

  it.each([
    [
      'priceCents supera INT4',
      { sort: 'price_asc', adjustedScore: 4, priceCents: 2_147_483_648, id: sampleId },
    ],
    ['priceCents negativo', { sort: 'price_asc', adjustedScore: 4, priceCents: -1, id: sampleId }],
    ['adjustedScore > 5', { sort: 'score', adjustedScore: 5.1, priceCents: 100, id: sampleId }],
    ['id inválido', { sort: 'score', adjustedScore: 4, priceCents: 100, id: 'no-uuid' }],
    [
      'campo extra',
      { sort: 'score', adjustedScore: 4, priceCents: 100, id: sampleId, extra: true },
    ],
  ])('rechaza cursor base64url malformado: %s', (_label, payload) => {
    const raw = Buffer.from(JSON.stringify(payload)).toString('base64url');
    expect(() => decodeMenuCatalogCursor(raw, payload.sort as 'score' | 'price_asc')).toThrow(
      InvalidMenuCatalogCursorError,
    );
  });
});
