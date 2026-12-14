import assert from 'node:assert/strict';
import { test } from 'node:test';
import { merchantProfileResponseSchema, replaceOpeningHoursRequestSchema } from './merchants.ts';

test('rn41 el reemplazo de horarios acepta la lista vacía: nunca figura abierto', () => {
  const result = replaceOpeningHoursRequestSchema.safeParse({ openingHours: [] });
  assert.ok(result.success);
  assert.deepEqual(result.data.openingHours, []);
});

test('rn41 el reemplazo de horarios acepta nocturnas contiguas y 24 h', () => {
  const result = replaceOpeningHoursRequestSchema.safeParse({
    openingHours: [
      { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
      { dayOfWeek: 0, opensAt: '02:00', closesAt: '03:00' },
      { dayOfWeek: 1, opensAt: '00:00', closesAt: '00:00' },
    ],
  });
  assert.ok(result.success);
});

test('rn41 el reemplazo de horarios rechaza superpuestas, también con la nocturna anterior', () => {
  const cases = [
    [
      { dayOfWeek: 2, opensAt: '09:00', closesAt: '11:00' },
      { dayOfWeek: 2, opensAt: '10:00', closesAt: '12:00' },
    ],
    [
      { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
      { dayOfWeek: 0, opensAt: '01:30', closesAt: '03:00' },
    ],
    [
      { dayOfWeek: 0, opensAt: '00:00', closesAt: '00:00' },
      { dayOfWeek: 0, opensAt: '09:00', closesAt: '12:00' },
    ],
    [
      { dayOfWeek: 5, opensAt: '23:00', closesAt: '01:00' },
      { dayOfWeek: 6, opensAt: '00:30', closesAt: '02:00' },
    ],
  ];
  for (const openingHours of cases) {
    assert.equal(replaceOpeningHoursRequestSchema.safeParse({ openingHours }).success, false);
  }
});

test('el reemplazo de horarios rechaza campos de más y franjas inválidas', () => {
  assert.equal(
    replaceOpeningHoursRequestSchema.safeParse({ openingHours: [], extra: 1 }).success,
    false,
  );
  assert.equal(replaceOpeningHoursRequestSchema.safeParse({}).success, false);
  assert.equal(
    replaceOpeningHoursRequestSchema.safeParse({
      openingHours: [{ dayOfWeek: 7, opensAt: '09:00', closesAt: '12:00' }],
    }).success,
    false,
  );
});

const profile = {
  id: '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
  slug: 'cafe-prueba',
  name: 'Café Prueba',
  typeSlug: 'cafe',
  description: null,
  address: 'Calle 123',
  location: { longitude: -58.4, latitude: -34.6 },
  phone: null,
  whatsapp: null,
  socialLinks: {},
  priceRange: 2,
  services: [],
  paymentMethods: [],
  logoUrl: null,
  coverUrl: null,
  averageScore: null,
  reviewCount: 0,
  isNew: true,
  openingHours: [],
};

test('rn14 la ficha exige openNow y coherencia entre Puntuación y Nuevo', () => {
  assert.ok(merchantProfileResponseSchema.safeParse({ ...profile, openNow: false }).success);
  assert.ok(merchantProfileResponseSchema.safeParse({ ...profile, openNow: true }).success);
  assert.ok(
    merchantProfileResponseSchema.safeParse({
      ...profile,
      openNow: true,
      averageScore: 4.5,
      reviewCount: 3,
      isNew: false,
    }).success,
  );
  assert.equal(merchantProfileResponseSchema.safeParse(profile).success, false);
  assert.equal(
    merchantProfileResponseSchema.safeParse({ ...profile, openNow: 'true' }).success,
    false,
  );
  assert.equal(
    merchantProfileResponseSchema.safeParse({
      ...profile,
      openNow: true,
      averageScore: 4.5,
      reviewCount: 2,
      isNew: true,
    }).success,
    false,
  );
});
