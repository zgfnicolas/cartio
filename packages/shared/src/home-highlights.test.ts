import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  HOME_HIGHLIGHTS_LIMIT,
  homeHighlightsQuerySchema,
  homeHighlightsResponseSchema,
} from './home-highlights.ts';

const card = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  address: 'Av. Corrientes 1234',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  averageScore: 4.5,
  reviewCount: 12,
  isNew: false,
  openNow: true,
  featuredReward: null,
};

describe('homeHighlightsResponseSchema', () => {
  it('rn47 admite hasta 10 comercios', () => {
    const list = (length: number) => ({
      merchants: Array.from({ length }, () => card),
      menuItems: [],
    });
    assert.equal(homeHighlightsResponseSchema.safeParse(list(HOME_HIGHLIGHTS_LIMIT)).success, true);
    assert.equal(
      homeHighlightsResponseSchema.safeParse(list(HOME_HIGHLIGHTS_LIMIT + 1)).success,
      false,
    );
  });

  it('no admite parámetros de consulta', () => {
    assert.equal(homeHighlightsQuerySchema.safeParse({ limit: '50' }).success, false);
  });
});
