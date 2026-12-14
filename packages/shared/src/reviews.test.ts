import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createReviewRequestSchema,
  updateReviewRequestSchema,
  publicReviewListQuerySchema,
  publicReviewListResponseSchema,
  reviewReplyRequestSchema,
  reviewReplyResponseSchema,
  reviewResponseSchema,
  ownReviewListQuerySchema,
  ownReviewListResponseSchema,
  reviewVisitContextResponseSchema,
} from './reviews.ts';

const visitId = '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f';
const menuItemId = '11111111-1111-4111-8111-111111111111';
const validBody = 'a'.repeat(80);

test('rn10 acepta una reseña con los campos obligatorios mínimos y normaliza defaults', () => {
  const result = createReviewRequestSchema.safeParse({
    visitId,
    overall: 5,
    body: `  ${validBody}  `,
    items: [{ menuItemId, score: 4, recommends: true }],
  });
  assert.ok(result.success);
  assert.equal(result.data.body, validBody);
  assert.deepEqual(result.data.tags, []);
  assert.deepEqual(result.data.items[0]?.tags, []);
});

test('hu10 acepta todos los campos opcionales y un ítem con customName', () => {
  const result = createReviewRequestSchema.safeParse({
    visitId,
    overall: 4,
    body: 'b'.repeat(2000),
    items: [
      {
        menuItemId,
        score: 5,
        recommends: true,
        comment: 'Muy rico y abundante',
        tags: ['jugoso', 'en su punto'],
      },
      {
        customName: 'Flan casero',
        score: 4,
        recommends: false,
      },
    ],
    food: 5,
    service: 4,
    ambience: 4,
    cleanliness: 5,
    valueForMoney: 4,
    mealTime: 'dinner',
    serviceMode: 'dine_in',
    occasion: 'friends',
    spendPerPersonCents: 1850000,
    waitTime: 'from_10_to_20',
    tags: ['friendly_staff', 'generous_portions'],
    title: 'Gran cena',
    wouldReturn: true,
  });
  assert.ok(result.success);
});

test('rn10 rechaza texto fuera de 80..2000, caracteres NUL, conteo por code points Unicode, límites de ítems/etiquetas y campos extra', () => {
  const base = {
    visitId,
    overall: 4,
    body: validBody,
    items: [{ menuItemId, score: 4, recommends: true }],
  };

  // 80 emojis miden 160 en UTF-16 pero exactamente 80 code points Unicode (char_length en PostgreSQL).
  assert.ok(createReviewRequestSchema.safeParse({ ...base, body: '😀'.repeat(80) }).success);

  for (const invalid of [
    { ...base, body: 'a'.repeat(79) },
    { ...base, body: 'a'.repeat(2001) },
    // 40 emojis son 80 unidades UTF-16 pero solo 40 code points Unicode.
    { ...base, body: '😀'.repeat(40) },
    { ...base, body: ' '.repeat(100) },
    { ...base, body: `${'a'.repeat(40)}\0${'a'.repeat(40)}` },
    { ...base, overall: 0 },
    { ...base, overall: 6 },
    { ...base, overall: 4.5 },
    { ...base, items: [] },
    {
      ...base,
      items: Array.from({ length: 21 }, (_, index) => ({
        customName: `Plato ${index + 1}`,
        score: 4,
        recommends: true,
      })),
    },
    // Ni menuItemId ni customName, o ambos a la vez.
    { ...base, items: [{ score: 4, recommends: true }] },
    { ...base, items: [{ menuItemId, customName: 'Otro', score: 4, recommends: true }] },
    // Límites de customName, comment, title y score de ítem.
    { ...base, items: [{ customName: 'A', score: 4, recommends: true }] },
    { ...base, items: [{ customName: '   ', score: 4, recommends: true }] },
    { ...base, items: [{ customName: 'a'.repeat(81), score: 4, recommends: true }] },
    { ...base, items: [{ customName: 'Flan\0casero', score: 4, recommends: true }] },
    { ...base, items: [{ menuItemId, score: 4.5, recommends: true }] },
    { ...base, items: [{ menuItemId, score: 4, recommends: true, comment: '   ' }] },
    { ...base, items: [{ menuItemId, score: 4, recommends: true, comment: 'c'.repeat(281) }] },
    {
      ...base,
      items: [{ menuItemId, score: 4, recommends: true, tags: ['rico', ' rico '] }],
    },
    {
      ...base,
      items: [
        {
          menuItemId,
          score: 4,
          recommends: true,
          tags: Array.from({ length: 11 }, (_, index) => `tag${index}`),
        },
      ],
    },
    { ...base, items: [{ menuItemId, score: 4, recommends: true, tags: ['t'.repeat(31)] }] },
    { ...base, title: '   ' },
    { ...base, title: 't'.repeat(81) },
    { ...base, title: 'Gran\0cena' },
    { ...base, spendPerPersonCents: -1 },
    { ...base, spendPerPersonCents: 120.5 },
    // Mismo menuItemId repetido (incluso con distinta capitalización).
    {
      ...base,
      items: [
        { menuItemId: menuItemId.toLowerCase(), score: 4, recommends: true },
        { menuItemId: menuItemId.toUpperCase(), score: 5, recommends: true },
      ],
    },
    // Etiqueta fuera de lista cerrada o repetida.
    { ...base, tags: ['etiqueta_ajena'] },
    { ...base, tags: ['fast', 'fast'] },
    // Campo extra (como merchantId enviado por el cliente).
    { ...base, merchantId: '22222222-2222-4222-8222-222222222222' },
  ]) {
    assert.equal(createReviewRequestSchema.safeParse(invalid).success, false);
  }
});

test('reviewResponseSchema valida la respuesta publicada y rechaza ítems incoherentes', () => {
  const response = {
    id: '33333333-3333-4333-8333-333333333333',
    visitId,
    merchantId: '22222222-2222-4222-8222-222222222222',
    overall: 5,
    food: null,
    service: null,
    ambience: null,
    cleanliness: null,
    valueForMoney: null,
    mealTime: null,
    serviceMode: null,
    occasion: null,
    spendPerPersonCents: null,
    waitTime: null,
    tags: [],
    title: null,
    body: validBody,
    wouldReturn: null,
    status: 'published',
    items: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        menuItemId,
        customName: null,
        score: 5,
        tags: [],
        comment: null,
        recommends: true,
      },
    ],
    createdAt: '2026-12-06T15:00:00.000Z',
    editedAt: null,
  };
  assert.ok(reviewResponseSchema.safeParse(response).success);
  assert.equal(
    reviewResponseSchema.safeParse({
      ...response,
      items: [{ ...response.items[0], customName: 'Otro' }],
    }).success,
    false,
  );
});

test('publicReviewListQuerySchema aplica default de 20 y rechaza límites o parámetros inválidos', () => {
  assert.deepEqual(publicReviewListQuerySchema.parse({}), { limit: 20 });
  assert.deepEqual(publicReviewListQuerySchema.parse({ limit: '10', cursor: 'abc_123' }), {
    limit: 10,
    cursor: 'abc_123',
  });
  for (const invalid of [
    { limit: '0' },
    { limit: '51' },
    { limit: '2.5' },
    { cursor: '' },
    { cursor: 'a'.repeat(513) },
    { sort: 'asc' },
  ]) {
    assert.equal(publicReviewListQuerySchema.safeParse(invalid).success, false);
  }
});

test('publicReviewListResponseSchema valida reseñas públicas con fotos y respuesta y rechaza campos privados', () => {
  const item = {
    id: '33333333-3333-4333-8333-333333333333',
    merchantId: '22222222-2222-4222-8222-222222222222',
    authorName: 'Facundo',
    overall: 5,
    food: 5,
    service: null,
    ambience: null,
    cleanliness: null,
    valueForMoney: null,
    mealTime: 'dinner',
    serviceMode: 'dine_in',
    occasion: null,
    spendPerPersonCents: null,
    waitTime: null,
    tags: ['fast'],
    title: 'Muy bueno',
    body: validBody,
    wouldReturn: true,
    items: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        menuItemId,
        name: 'Café con leche',
        score: 5,
        tags: ['cremoso'],
        comment: null,
        recommends: true,
      },
    ],
    photos: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        url: 'https://storage.example.test/reviews/33333333/photo.jpg',
        sortOrder: 0,
      },
    ],
    reply: {
      body: 'Gracias por tu visita',
      createdAt: '2026-12-06T16:00:00.000Z',
      editedAt: null,
    },
    createdAt: '2026-12-06T15:00:00.000Z',
    editedAt: null,
  };
  assert.ok(publicReviewListResponseSchema.safeParse({ items: [item], nextCursor: null }).success);
  assert.equal(
    publicReviewListResponseSchema.safeParse({
      items: [{ ...item, customerId: '66666666-6666-4666-8666-666666666666' }],
      nextCursor: null,
    }).success,
    false,
  );
  assert.equal(
    publicReviewListResponseSchema.safeParse({
      items: [{ ...item, visitId }],
      nextCursor: null,
    }).success,
    false,
  );
});

test('rn13 la edición es parcial, exige un dato y no permite cambiar la visita', () => {
  assert.deepEqual(updateReviewRequestSchema.parse({ overall: 4 }), { overall: 4 });
  assert.deepEqual(updateReviewRequestSchema.parse({ food: null, title: null }), {
    food: null,
    title: null,
  });
  // Sin tags no se agregan por defecto: si no se mandan, no se tocan.
  assert.equal('tags' in updateReviewRequestSchema.parse({ overall: 3 }), false);
  for (const body of [
    {},
    { visitId: '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f' },
    { overall: 6 },
    { body: 'corto' },
    { items: [] },
    {
      items: [
        { menuItemId: '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f', score: 4, recommends: true },
        { menuItemId: '6F1D9C8E-1B2A-4C3D-9E8F-0A1B2C3D4E5F', score: 5, recommends: true },
      ],
    },
    { status: 'hidden' },
  ])
    assert.equal(updateReviewRequestSchema.safeParse(body).success, false, JSON.stringify(body));
});

test('rn18 la respuesta del dueño exige entre 1 y 1000 caracteres Unicode sin campos extra', () => {
  assert.deepEqual(reviewReplyRequestSchema.parse({ body: '  Gracias por venir  ' }), {
    body: 'Gracias por venir',
  });
  assert.equal(reviewReplyRequestSchema.safeParse({ body: 'a' }).success, true);
  assert.equal(reviewReplyRequestSchema.safeParse({ body: 'a'.repeat(1000) }).success, true);
  // 1000 emojis (pares subrogados): cuenta 1000 code points, no 2000 UTF-16 code units.
  assert.equal(reviewReplyRequestSchema.safeParse({ body: '🍕'.repeat(1000) }).success, true);

  for (const input of [
    {},
    { body: '' },
    { body: '   ' },
    { body: 'a'.repeat(1001) },
    { body: '🍕'.repeat(1001) },
    { body: 'hola\0mundo' },
    { body: 'Gracias', extra: true },
  ]) {
    assert.equal(reviewReplyRequestSchema.safeParse(input).success, false, JSON.stringify(input));
  }

  assert.ok(
    reviewReplyResponseSchema.safeParse({
      reviewId: '33333333-3333-4333-8333-333333333333',
      body: 'Gracias por tu visita',
      createdAt: '2026-12-06T16:00:00.000Z',
      editedAt: null,
    }).success,
  );
});

test('hu10 las lecturas propias validan cursor, fotos y contexto de una visita', () => {
  assert.deepEqual(ownReviewListQuerySchema.parse({}), { limit: 20 });
  assert.equal(ownReviewListQuerySchema.safeParse({ limit: 51 }).success, false);
  assert.equal(
    ownReviewListResponseSchema.safeParse({
      items: [
        {
          id: '33333333-3333-4333-8333-333333333333',
          merchantId: '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0',
          merchantName: 'El buen sabor',
          overall: 5,
          title: null,
          body: validBody,
          status: 'published',
          createdAt: '2026-12-06T16:00:00.000Z',
          editedAt: null,
          photos: [
            {
              id: '44444444-4444-4444-8444-444444444444',
              url: 'https://storage.test/photo.webp',
              sortOrder: 0,
            },
          ],
        },
      ],
      nextCursor: null,
    }).success,
    true,
  );
  assert.equal(
    reviewVisitContextResponseSchema.safeParse({
      visitId,
      merchantId: '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0',
      merchantName: 'El buen sabor',
      businessDate: '2026-12-06',
      daysRemaining: 7,
      menuItems: [{ id: menuItemId, name: 'Empanada' }],
    }).success,
    true,
  );
});
