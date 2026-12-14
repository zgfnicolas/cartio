import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  adminMerchantListQuerySchema,
  createMerchantRequestSchema,
  transferMerchantRequestSchema,
  updateAdminMerchantRequestSchema,
} from './admin-merchants.ts';

const request = {
  name: 'Café del barrio',
  typeSlug: 'cafe',
  address: 'Calle del barrio 123',
  location: { longitude: -58.4, latitude: -34.6 },
  priceRange: 2,
  ownerEmail: ' OWNER@EXAMPLE.TEST ',
};

test('rn41 acepta franjas nocturnas y contiguas y la apertura de 24 horas', () => {
  const result = createMerchantRequestSchema.safeParse({
    ...request,
    openingHours: [
      { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
      { dayOfWeek: 0, opensAt: '02:00', closesAt: '03:00' },
      { dayOfWeek: 1, opensAt: '00:00', closesAt: '00:00' },
    ],
  });
  assert.ok(result.success);
  assert.equal(result.data.ownerEmail, 'owner@example.test');
});

test('rn41 rechaza cruces de semana, solapamientos y horarios vacíos o inválidos', () => {
  const cases = [
    [],
    [{ dayOfWeek: 2, opensAt: '10:00', closesAt: '10:00' }],
    [{ dayOfWeek: 2, opensAt: '24:00', closesAt: '00:00' }],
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
  ];
  for (const openingHours of cases) {
    assert.equal(
      createMerchantRequestSchema.safeParse({ ...request, openingHours }).success,
      false,
    );
  }
});

test('hu26 valida los filtros del listado y el parche de edición del administrador', () => {
  const query = adminMerchantListQuerySchema.parse({
    active: 'false',
    search: '  Aurora ',
    limit: '10',
  });
  assert.deepEqual(query, { active: false, search: 'Aurora', limit: 10 });
  assert.equal(adminMerchantListQuerySchema.parse({}).limit, 20);
  assert.equal(adminMerchantListQuerySchema.safeParse({ limit: '51' }).success, false);

  assert.equal(updateAdminMerchantRequestSchema.safeParse({}).success, false);
  assert.equal(
    updateAdminMerchantRequestSchema.safeParse({
      openingHours: [
        { dayOfWeek: 1, opensAt: '09:00', closesAt: '13:00' },
        { dayOfWeek: 1, opensAt: '12:00', closesAt: '16:00' },
      ],
    }).success,
    false,
  );
  assert.ok(
    updateAdminMerchantRequestSchema.safeParse({ name: 'Nuevo nombre', description: null }).success,
  );

  const transfer = transferMerchantRequestSchema.parse({ ownerEmail: ' NUEVA@EXAMPLE.TEST ' });
  assert.equal(transfer.ownerEmail, 'nueva@example.test');
});
