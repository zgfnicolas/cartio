import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cashierPendingRedemptionItemSchema,
  cashierPendingRedemptionsResponseSchema,
  cashierRedemptionCodeRequestSchema,
  cashierRedemptionDeliverResponseSchema,
  cashierRedemptionPreviewResponseSchema,
  createRedemptionRequestSchema,
  customerRedemptionsListResponseSchema,
  customerRedemptionsQuerySchema,
  redemptionCodeSchema,
  redemptionIdempotencyKeySchema,
  redemptionItemParamsSchema,
  redemptionResponseSchema,
} from './redemptions.ts';

const uuid = '00000000-0000-4000-8000-000000000001';

const sampleRedemption = {
  id: uuid,
  merchant: { id: uuid, name: 'Cafetería Andén' },
  reward: { id: uuid, name: 'Café con leche' },
  stampCost: 8,
  code: '042913',
  status: 'pending' as const,
  createdAt: '2026-12-12T15:00:00.000Z',
  expiresAt: '2026-12-12T15:15:00.000Z',
  deliveredAt: null,
  cancelledAt: null,
};

test('rn07 valida pedido, código de 6 dígitos, clave de idempotencia y respuesta de canje', () => {
  assert.deepEqual(createRedemptionRequestSchema.parse({ rewardId: uuid }), { rewardId: uuid });
  assert.equal(createRedemptionRequestSchema.safeParse({ rewardId: 'no-es-uuid' }).success, false);
  assert.equal(
    createRedemptionRequestSchema.safeParse({ rewardId: uuid, extra: true }).success,
    false,
  );
  assert.deepEqual(redemptionItemParamsSchema.parse({ redemptionId: uuid }), {
    redemptionId: uuid,
  });
  assert.equal(redemptionItemParamsSchema.safeParse({ redemptionId: 'no-es-uuid' }).success, false);
  assert.equal(redemptionCodeSchema.parse('004819'), '004819');
  assert.equal(redemptionCodeSchema.safeParse('12345').success, false);
  assert.equal(redemptionCodeSchema.safeParse('12345a').success, false);
  assert.equal(redemptionIdempotencyKeySchema.safeParse('1234567').success, false);
  assert.equal(redemptionIdempotencyKeySchema.parse('12345678'), '12345678');
  assert.equal(redemptionIdempotencyKeySchema.parse('a'.repeat(100)), 'a'.repeat(100));
  assert.equal(redemptionIdempotencyKeySchema.safeParse('a'.repeat(101)).success, false);

  const parsed = redemptionResponseSchema.parse(sampleRedemption);
  assert.equal(parsed.status, 'pending');

  const list = customerRedemptionsListResponseSchema.parse({
    items: [sampleRedemption],
    nextCursor: null,
  });
  assert.equal(list.items.length, 1);
  assert.equal(list.nextCursor, null);
  assert.equal(
    customerRedemptionsListResponseSchema.safeParse({ items: [sampleRedemption] }).success,
    false,
  );
});

test('valida filtros y límites de consulta del listado de canjes del cliente', () => {
  assert.deepEqual(customerRedemptionsQuerySchema.parse({}), { limit: 20 });
  assert.deepEqual(
    customerRedemptionsQuerySchema.parse({
      merchantId: uuid,
      status: 'pending',
      limit: '10',
    }),
    { merchantId: uuid, status: 'pending', limit: 10 },
  );
  assert.equal(customerRedemptionsQuerySchema.safeParse({ limit: 0 }).success, false);
  assert.equal(customerRedemptionsQuerySchema.safeParse({ limit: 51 }).success, false);
  assert.equal(customerRedemptionsQuerySchema.safeParse({ cursor: '' }).success, false);
  assert.equal(customerRedemptionsQuerySchema.safeParse({ status: 'otro' }).success, false);
});

test('rn07 y rn09 validan contratos de caja y prohíben exponer el código en la lista de pendientes', () => {
  assert.deepEqual(cashierRedemptionCodeRequestSchema.parse({ code: '042913' }), {
    code: '042913',
  });
  assert.equal(cashierRedemptionCodeRequestSchema.safeParse({ code: '12345' }).success, false);
  assert.equal(
    cashierRedemptionCodeRequestSchema.safeParse({ code: '042913', extra: true }).success,
    false,
  );

  const pendingItem = {
    id: uuid,
    reward: { id: uuid, name: 'Café con leche' },
    stampCost: 8,
    customerFirstName: 'Ana',
    createdAt: '2026-12-12T15:00:00.000Z',
    expiresAt: '2026-12-12T15:15:00.000Z',
  };
  assert.equal(cashierPendingRedemptionItemSchema.parse(pendingItem).customerFirstName, 'Ana');
  assert.equal(
    cashierPendingRedemptionItemSchema.safeParse({ ...pendingItem, code: '042913' }).success,
    false,
  );
  assert.equal(
    cashierPendingRedemptionsResponseSchema.parse({ items: [pendingItem] }).items.length,
    1,
  );

  assert.equal(
    cashierRedemptionPreviewResponseSchema.parse({
      id: uuid,
      code: '042913',
      reward: { id: uuid, name: 'Café con leche' },
      stampCost: 8,
      customerFirstName: 'Ana',
      expiresAt: '2026-12-12T15:15:00.000Z',
    }).code,
    '042913',
  );

  const delivered = cashierRedemptionDeliverResponseSchema.parse({
    id: uuid,
    merchantId: uuid,
    reward: { id: uuid, name: 'Café con leche' },
    stampCost: 8,
    customerFirstName: 'Ana',
    status: 'delivered',
    deliveredAt: '2026-12-12T15:04:00.000Z',
    deliveredBy: uuid,
    consumedStamps: 8,
  });
  assert.equal(delivered.consumedStamps, 8);
  assert.equal(
    cashierRedemptionDeliverResponseSchema.safeParse({ ...delivered, status: 'pending' }).success,
    false,
  );
});
