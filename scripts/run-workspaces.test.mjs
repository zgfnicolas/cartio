// Tests de run-workspaces. Correr con: node --test "scripts/**/*.test.mjs"
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readWorkspaces, workspacesWithScript } from './run-workspaces.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const api = {
  dir: 'apps/api',
  name: '@cartio/api',
  scripts: { test: 'node --test', typecheck: 'tsc' },
};
const web = { dir: 'apps/web', name: '@cartio/web', scripts: {} };

describe('workspacesWithScript', () => {
  it('devuelve solo los workspaces que definen el script', () => {
    assert.deepEqual(workspacesWithScript([api, web], 'test'), [api]);
  });

  it('falla si ningún workspace define el script, en lugar de dar verde sin correr nada', () => {
    assert.throws(
      () => workspacesWithScript([api, web], 'build'),
      /Ningún workspace define el script "build"/,
    );
    assert.throws(() => workspacesWithScript([], 'test'), /workspaces: ninguno/);
  });
});

describe('readWorkspaces', () => {
  it('lee los workspaces de Cartio desde los patrones del package.json de la raíz', () => {
    const names = readWorkspaces(ROOT)
      .map((w) => w.name)
      .sort();
    assert.deepEqual(names, ['@cartio/api', '@cartio/shared', '@cartio/web']);
  });
});
