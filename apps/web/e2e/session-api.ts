// Sesión y datos simulados para revisar las pantallas con sesión. Cada respuesta pasa por su
// esquema de `packages/shared`: si el contrato cambia, el test falla acá y no mide un error.
import {
  adminMerchantDetailSchema,
  adminMerchantListResponseSchema,
  adminModerationResponseSchema,
  customerVisitHistoryResponseSchema,
  favoriteListResponseSchema,
  managedMenuResponseSchema,
  managedReviewListResponseSchema,
  managedRewardsResponseSchema,
  merchantMembershipsResponseSchema,
  merchantProfileResponseSchema,
  merchantStaffListResponseSchema,
  ownReviewListResponseSchema,
  ownReviewResponseSchema,
  profileResponseSchema,
  reviewVisitContextResponseSchema,
  sessionResponseSchema,
  stampCardsResponseSchema,
  stampProgramResponseSchema,
  userSessionListResponseSchema,
} from '@cartio/shared';
import type { Page } from '@playwright/test';

export type SessionKind = 'customer' | 'owner' | 'admin';
/** `session`: no llega la sesión; `data`: no llegan los datos; `error`: la API responde 500. */
export type PendingMode = 'session' | 'data' | 'error';

export const merchantId = '00000000-0000-4000-8000-000000000001';
export const itemId = '00000000-0000-4000-9000-000000000001';

const base64Url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const accessToken = `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ sub: 'u1' })}.firma`;
const date = '2026-09-01T12:00:00.000Z';
const name = 'Panificadora y Confitería Artesanal La Espiga Dorada del Litoral';
const owner = { id: itemId, name: 'Ana Prueba', email: 'ana@example.com' };
const score = { averageScore: 4.5, reviewCount: 12, isNew: false };
const images = { logoUrl: null, coverUrl: null };

const merchantBase = {
  id: merchantId,
  slug: 'comercio-1',
  name,
  typeSlug: 'cafe',
  description: 'Café de especialidad y panadería.',
  address: 'Junín 1234, Corrientes',
  location: { longitude: -58.83, latitude: -27.47 },
  phone: null,
  whatsapp: null,
  socialLinks: {},
  priceRange: 2,
  services: [],
  paymentMethods: [],
  openingHours: [{ dayOfWeek: 1, opensAt: '08:00', closesAt: '20:00' }],
  ...images,
};

const review = {
  id: itemId,
  visitId: itemId,
  merchantId,
  overall: 5,
  food: 5,
  service: 4,
  ambience: null,
  cleanliness: null,
  valueForMoney: null,
  mealTime: null,
  serviceMode: null,
  occasion: null,
  spendPerPersonCents: null,
  waitTime: null,
  tags: [],
  title: 'Muy rico',
  body: 'Las facturas salen calientes y la atención es rápida.',
  wouldReturn: true,
  status: 'published',
  items: [
    {
      id: itemId,
      menuItemId: itemId,
      customName: null,
      score: 5,
      tags: [],
      comment: null,
      recommends: true,
    },
  ],
  photos: [],
  createdAt: date,
  editedAt: null,
};

const menuItem = {
  id: itemId,
  categoryId: itemId,
  name: 'Medialuna de manteca',
  description: 'Recién horneada.',
  priceCents: 90_000,
  photoUrl: null,
  tags: [],
  available: true,
  sortOrder: 0,
  ...score,
  archivedAt: null,
};

/** Respuestas de `GET` por ruta. Las que faltan caen en los mocks públicos (404). */
function responses(kind: SessionKind): Record<string, unknown> {
  const own = `/api/v1/merchants/${merchantId}`;
  return {
    '/api/v1/auth/refresh': sessionResponseSchema.parse({ accessToken }),
    '/api/v1/me': profileResponseSchema.parse({
      id: '00000000-0000-4000-8000-000000000099',
      name: 'Ana Prueba',
      email: 'ana@example.com',
      role: kind === 'admin' ? 'admin' : 'customer',
      emailVerified: true,
      sharedAccount: false,
      photoUrl: null,
    }),
    '/api/v1/me/merchant-memberships': merchantMembershipsResponseSchema.parse({
      items: kind === 'owner' ? [{ merchantId, name, role: 'owner', active: true }] : [],
    }),
    '/api/v1/me/favorites': favoriteListResponseSchema.parse({
      items: [
        {
          id: merchantId,
          slug: 'comercio-1',
          name,
          typeSlug: 'cafe',
          address: merchantBase.address,
          priceRange: 2,
          ...images,
          ...score,
          openNow: true,
          favoritedAt: date,
        },
      ],
    }),
    '/api/v1/me/stamp-cards': stampCardsResponseSchema.parse({
      items: [
        {
          merchant: { id: merchantId, name, active: true },
          balance: 4,
          nextExpirationAt: date,
          rewards: [{ id: itemId, name: 'Café de regalo', stampCost: 4, stampsNeeded: 0 }],
        },
      ],
    }),
    '/api/v1/me/visits': customerVisitHistoryResponseSchema.parse({
      items: [
        {
          visitId: itemId,
          createdAt: date,
          businessDate: '2026-09-01',
          voided: false,
          merchant: { id: merchantId, name },
        },
      ],
      nextCursor: null,
    }),
    '/api/v1/me/sessions': userSessionListResponseSchema.parse({
      items: [true, false].map((current, index) => ({
        id: `00000000-0000-4000-a000-00000000000${index}`,
        browser: 'Chrome',
        os: 'Android',
        startedAt: date,
        lastActiveAt: date,
        expiresAt: date,
        status: 'active',
        current,
      })),
      sharedAccount: false,
    }),
    '/api/v1/reviews/mine': ownReviewListResponseSchema.parse({
      items: [
        {
          id: itemId,
          merchantId,
          merchantName: name,
          overall: 5,
          title: review.title,
          body: review.body,
          status: 'published',
          createdAt: date,
          editedAt: null,
          photos: [],
        },
      ],
      nextCursor: null,
    }),
    [`/api/v1/reviews/${itemId}`]: ownReviewResponseSchema.parse(review),
    [`/api/v1/reviews/visits/${itemId}/context`]: reviewVisitContextResponseSchema.parse({
      visitId: itemId,
      merchantId,
      merchantName: name,
      businessDate: '2026-09-01',
      daysRemaining: 3,
      menuItems: [{ id: itemId, name: menuItem.name }],
    }),
    [`${own}/owner-profile`]: merchantProfileResponseSchema.parse({
      ...merchantBase,
      ...score,
      openNow: true,
    }),
    [`${own}/menu/management`]: managedMenuResponseSchema.parse({
      merchantId,
      categories: [{ id: itemId, name: 'Panificados', sortOrder: 0, items: [menuItem] }],
    }),
    [`${own}/rewards`]: managedRewardsResponseSchema.parse({
      items: [
        {
          id: itemId,
          merchantId,
          menuItemId: itemId,
          name: 'Café de regalo',
          description: null,
          stampCost: 4,
          active: true,
        },
      ],
    }),
    [`${own}/stamp-program`]: stampProgramResponseSchema.parse({
      expirationDays: 180,
      updatedAt: null,
    }),
    [`${own}/staff`]: merchantStaffListResponseSchema.parse({
      staff: [{ userId: itemId, name: 'Bruno Caja', email: 'bruno@example.com', since: date }],
      lookupsRemaining: 5,
    }),
    [`${own}/reviews/management`]: managedReviewListResponseSchema.parse({
      items: [],
      nextCursor: null,
      counts: { all: 0, unanswered: 0 },
    }),
    '/api/v1/admin/merchants': adminMerchantListResponseSchema.parse({
      items: [
        {
          id: merchantId,
          slug: 'comercio-1',
          name,
          typeSlug: 'cafe',
          address: merchantBase.address,
          priceRange: 2,
          active: true,
          owner,
          createdAt: date,
          updatedAt: date,
        },
      ],
      nextCursor: null,
      counts: { active: 1, inactive: 0 },
    }),
    [`/api/v1/admin/merchants/${merchantId}`]: adminMerchantDetailSchema.parse({
      ...merchantBase,
      active: true,
      stampExpirationDays: 180,
      owner,
      createdAt: date,
      updatedAt: date,
    }),
    '/api/v1/admin/review-moderation': adminModerationResponseSchema.parse({
      items: [
        {
          id: itemId,
          merchantId,
          merchantName: name,
          authorName: 'Carla',
          overall: 1,
          title: null,
          body: 'Texto denunciado.',
          status: 'published',
          createdAt: date,
          deleted: false,
          hiddenByFlag: false,
          hiddenAt: null,
          hiddenReason: null,
          visitVoided: false,
          voidReason: null,
          flags: [
            {
              id: itemId,
              reason: 'Es publicidad.',
              reporterName: 'Diego',
              reporterIsOwner: false,
              reporterVoidedVisit: false,
            },
          ],
        },
      ],
      nextCursor: null,
      counts: { open: 1, hidden: 0 },
    }),
  };
}

/**
 * Deja la pestaña con sesión: la marca de este navegador, la cookie que mira `proxy.ts` y las
 * respuestas de la API. Con `pending` se quedan sin llegar (o fallan) la sesión o los datos.
 */
export async function mockSession(
  page: Page,
  kind: SessionKind,
  pending?: PendingMode,
): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('cartio:session-hint', '1'));
  await page.context().addCookies([
    {
      name: '__Host-cartio-session',
      value: '1',
      domain: 'localhost',
      path: '/',
      secure: true,
      sameSite: 'Strict',
    },
  ]);

  const bodies = responses(kind);
  // Lo que se necesita para saber quién es y qué comercios tiene.
  const identity = ['/api/v1/auth/refresh', '/api/v1/me', '/api/v1/me/merchant-memberships'];

  await page.route('**/api/v1/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pending === 'session' && pathname === '/api/v1/auth/refresh') return undefined;
    if (pending === 'data' && !identity.includes(pathname)) return undefined;
    if (pending === 'error' && !identity.includes(pathname)) {
      return route.fulfill({ status: 500, json: {} });
    }
    const body = bodies[pathname];
    return body === undefined ? route.fallback() : route.fulfill({ json: body });
  });
}
