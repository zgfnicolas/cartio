import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  merchantCategoryLeaderSchema,
  merchantCategoryLeadersResponseSchema,
  merchantCategorySummarySchema,
} from './merchants-listing.ts';

const validMerchant = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'parrilla-el-fogon',
  name: 'Parrilla El Fogón',
  typeSlug: 'restaurant' as const,
  address: 'Junín 1290',
  priceRange: 3 as const,
  logoUrl: null,
  coverUrl: 'https://storage.test/cover.jpg',
  averageScore: 4.6,
  reviewCount: 21,
  isNew: false,
  openNow: true,
  featuredReward: { name: 'Provoleta de regalo', stampCost: 6 },
};

describe('merchantCategoryLeadersResponseSchema', () => {
  it('acepta categorías, ganadores y podio de sellos válidos', () => {
    const parsed = merchantCategoryLeadersResponseSchema.parse({
      categories: [{ slug: 'restaurant', name: 'Restaurante', activeCount: 8, openCount: 5 }],
      leaders: [
        {
          category: { slug: 'restaurant', name: 'Restaurante' },
          merchant: validMerchant,
        },
      ],
      stampsPodium: [validMerchant],
    });
    assert.equal(parsed.categories.length, 1);
    assert.equal(parsed.leaders[0]?.merchant.slug, 'parrilla-el-fogon');
    assert.equal(parsed.stampsPodium.length, 1);
  });

  it('rechaza campos internos extra y más de 3 comercios en stampsPodium', () => {
    assert.throws(() =>
      merchantCategorySummarySchema.parse({
        slug: 'restaurant',
        name: 'Restaurante',
        activeCount: 1,
        openCount: 1,
        extra: true,
      }),
    );
    assert.throws(() =>
      merchantCategoryLeaderSchema.parse({
        category: { slug: 'restaurant', name: 'Restaurante' },
        merchant: { ...validMerchant, staffCount: 4 },
      }),
    );
    assert.throws(() =>
      merchantCategoryLeadersResponseSchema.parse({
        categories: [],
        leaders: [],
        stampsPodium: [validMerchant, validMerchant, validMerchant, validMerchant],
      }),
    );
  });
});
