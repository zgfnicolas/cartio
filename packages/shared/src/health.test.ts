import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { healthResponseSchema } from './index.ts';

describe('healthResponseSchema', () => {
  it('acepta una respuesta con status ok', () => {
    const parsed = healthResponseSchema.parse({ status: 'ok' });
    assert.deepEqual(parsed, { status: 'ok' });
  });

  it('rechaza un status distinto de ok', () => {
    const result = healthResponseSchema.safeParse({ status: 'error' });
    assert.equal(result.success, false);
  });
});
