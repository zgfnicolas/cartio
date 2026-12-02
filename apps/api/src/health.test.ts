import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildHealthPayload } from './health.ts';

describe('buildHealthPayload', () => {
  it('devuelve el payload validado con el esquema de @cartio/shared', () => {
    assert.deepEqual(buildHealthPayload(), { status: 'ok' });
  });
});

describe('@cartio/shared', () => {
  it('rechaza deep imports fuera de exports en @cartio/shared', async () => {
    const deepPath = '@cartio/shared/src/index.ts';
    await assert.rejects(() => import(deepPath), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  });
});
