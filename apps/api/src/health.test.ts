import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, it } from 'vitest';
import { buildHealthPayload } from './health.ts';

describe('buildHealthPayload', () => {
  it('devuelve el payload validado con el esquema de @cartio/shared', () => {
    assert.deepEqual(buildHealthPayload(), { status: 'ok' });
  });
});

describe('@cartio/shared', () => {
  it('rechaza deep imports fuera de exports en @cartio/shared', () => {
    assert.throws(
      () =>
        execFileSync(
          process.execPath,
          ['--input-type=module', '-e', "import('@cartio/shared/src/index.ts')"],
          {
            cwd: resolve(import.meta.dirname, '..'),
            stdio: 'pipe',
          },
        ),
      (error: unknown) =>
        error instanceof Error &&
        'stderr' in error &&
        String(error.stderr).includes('ERR_PACKAGE_PATH_NOT_EXPORTED'),
    );
  });
});
