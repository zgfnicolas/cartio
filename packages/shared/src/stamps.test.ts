import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stampProgramResponseSchema, updateStampProgramRequestSchema } from './stamps.ts';

test('rn06 acepta los bordes 30 y 365 y rechaza 29 y 366', () => {
  assert.equal(updateStampProgramRequestSchema.safeParse({ expirationDays: 29 }).success, false);
  assert.deepEqual(updateStampProgramRequestSchema.parse({ expirationDays: 30 }), {
    expirationDays: 30,
  });
  assert.deepEqual(updateStampProgramRequestSchema.parse({ expirationDays: 365 }), {
    expirationDays: 365,
  });
  assert.equal(updateStampProgramRequestSchema.safeParse({ expirationDays: 366 }).success, false);
});

test('rn06 rechaza decimales, textos, faltantes y campos de más', () => {
  for (const body of [
    { expirationDays: 30.5 },
    { expirationDays: '30' },
    { expirationDays: null },
    {},
    { expirationDays: 90, merchantId: '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f' },
  ])
    assert.equal(
      updateStampProgramRequestSchema.safeParse(body).success,
      false,
      JSON.stringify(body),
    );
});

test('rn06 la respuesta admite el plazo sin guardar con updatedAt null', () => {
  assert.deepEqual(stampProgramResponseSchema.parse({ expirationDays: 180, updatedAt: null }), {
    expirationDays: 180,
    updatedAt: null,
  });
});
