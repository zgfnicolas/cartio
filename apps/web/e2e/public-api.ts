import {
  homeHighlightsResponseSchema,
  menuResponseSchema,
  merchantCategoryLeadersResponseSchema,
  merchantListResponseSchema,
  merchantProfileResponseSchema,
  publicMenuItemCatalogResponseSchema,
  publicReviewListResponseSchema,
} from '@cartio/shared';
import type { Page } from '@playwright/test';

// Textos largos a propósito: son los que ensanchan una grilla sin columna base.
const LONG_NAME = 'Panificadora y Confitería Artesanal La Espiga Dorada del Litoral';

export const menuItemName = 'Hamburguesa completa con cheddar, panceta y papas rústicas';

function buildMerchant(index: number) {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    slug: `comercio-${index}`,
    name: `${LONG_NAME} ${index}`,
    typeSlug: 'cafe' as const,
    address: 'Avenida Costanera General San Martín 12345, Corrientes',
    priceRange: 2,
    logoUrl: null,
    coverUrl: null,
    averageScore: 4.5,
    reviewCount: 120,
    isNew: false,
    openNow: true,
    featuredReward: { name: 'Media docena de facturas surtidas de regalo', stampCost: 10 },
  };
}

const merchants = Array.from({ length: 10 }, (_, index) => buildMerchant(index + 1));

const menuItems = merchants.map((merchant, index) => ({
  id: `00000000-0000-4000-9000-${String(index).padStart(12, '0')}`,
  name: menuItemName,
  description: 'Pan casero, medallón de 180 g, cheddar, panceta crocante y salsa de la casa.',
  priceCents: 1_250_000,
  photoUrl: null,
  tags: ['gluten_free' as const],
  categoryName: 'Hamburguesas de la casa',
  averageScore: 4.8,
  reviewCount: 9,
  isNew: false,
  merchant: {
    id: merchant.id,
    slug: merchant.slug,
    name: merchant.name,
    typeSlug: merchant.typeSlug,
    address: merchant.address,
    priceRange: merchant.priceRange,
    logoUrl: null,
    openNow: true,
    featuredReward: merchant.featuredReward,
  },
}));

const leaders = [
  { slug: 'restaurant', name: 'Restaurante' },
  { slug: 'cafe', name: 'Cafetería' },
  { slug: 'bakery', name: 'Panadería' },
  { slug: 'ice_cream_shop', name: 'Heladería' },
];

const profile = merchantProfileResponseSchema.parse({
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'comercio-1',
  name: `${LONG_NAME} 1`,
  typeSlug: 'cafe',
  description: 'Café de especialidad, pastelería casera y panificados de masa madre.',
  address: 'Avenida Costanera General San Martín 12345, Corrientes',
  location: { longitude: -58.83, latitude: -27.47 },
  phone: '+54 379 4000000',
  whatsapp: '+54 9 379 4000000',
  socialLinks: { Instagram: 'https://instagram.com/comercio.de.prueba' },
  priceRange: 2,
  services: ['wifi', 'outdoor_seating'],
  paymentMethods: ['cash', 'transfer'],
  logoUrl: null,
  coverUrl: null,
  openingHours: [{ dayOfWeek: 1, opensAt: '08:00', closesAt: '20:00' }],
  averageScore: 4.5,
  reviewCount: 120,
  isNew: false,
  openNow: true,
});

const menu = menuResponseSchema.parse({
  merchantId: profile.id,
  slug: profile.slug,
  categories: [
    {
      id: '00000000-0000-4000-a000-000000000001',
      name: 'Hamburguesas de la casa',
      sortOrder: 0,
      items: [
        {
          id: '00000000-0000-4000-9000-000000000001',
          categoryId: '00000000-0000-4000-a000-000000000001',
          name: menuItemName,
          description: 'Pan casero, medallón de 180 g, cheddar y panceta crocante.',
          priceCents: 1_250_000,
          photoUrl: null,
          tags: ['gluten_free'],
          available: true,
          sortOrder: 0,
          averageScore: 4.8,
          reviewCount: 9,
          isNew: false,
        },
      ],
    },
  ],
});

/** Respuestas de la API pública, validadas con los esquemas de `packages/shared`. */
const responses: Record<string, unknown> = {
  '/api/v1/home/highlights': homeHighlightsResponseSchema.parse({
    merchants,
    menuItems,
  }),
  '/api/v1/merchants/category-leaders': merchantCategoryLeadersResponseSchema.parse({
    categories: leaders.map((category) => ({ ...category, activeCount: 3, openCount: 2 })),
    leaders: leaders.map((category, index) => ({ category, merchant: merchants[index] })),
    stampsPodium: merchants.slice(0, 3),
  }),
  '/api/v1/merchants/comercio-1': profile,
  '/api/v1/merchants/comercio-1/menu': menu,
  '/api/v1/merchants/comercio-1/reviews': publicReviewListResponseSchema.parse({
    items: [],
    nextCursor: null,
  }),
  '/api/v1/merchants': merchantListResponseSchema.parse({ items: merchants, nextCursor: null }),
  '/api/v1/menu-items': publicMenuItemCatalogResponseSchema.parse({
    items: menuItems,
    nextCursor: null,
  }),
};

export const merchantName = merchants[0]?.name ?? '';

/** Simula la API pública para un visitante sin sesión; lo demás responde 404. */
export async function mockPublicApi(page: Page): Promise<void> {
  await page.route('**/api/v1/**', (route) => {
    const body = responses[new URL(route.request().url()).pathname];
    return body === undefined
      ? route.fulfill({
          status: 404,
          contentType: 'application/problem+json',
          json: { type: 'about:blank', title: 'No encontrado', status: 404, code: 'not_found' },
        })
      : route.fulfill({ json: body });
  });
}
