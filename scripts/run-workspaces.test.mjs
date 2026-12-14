// Tests de run-workspaces. Correr con: node --test "scripts/**/*.test.mjs"
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readWorkspaces, run, workspacesWithScript } from './run-workspaces.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const api = {
  dir: 'apps/api',
  name: '@cartio/api',
  scripts: { test: 'node --test', typecheck: 'tsc' },
};
const shared = { dir: 'packages/shared', name: '@cartio/shared', scripts: { test: 'node --test' } };
const web = { dir: 'apps/web', name: '@cartio/web', scripts: {} };

/** Escribe un archivo creando las carpetas que falten. */
const write = (/** @type {string} */ file, /** @type {unknown} */ content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
};

describe('workspacesWithScript', () => {
  it('devuelve los workspaces que definen el script, en orden', () => {
    assert.deepEqual(workspacesWithScript([api, web, shared], 'test'), [api, shared]);
  });

  it('falla si ningún workspace define el script, en lugar de dar verde sin correr nada', () => {
    assert.throws(
      () => workspacesWithScript([api, web], 'build'),
      /Ningún workspace define el script "build"/,
    );
    assert.throws(() => workspacesWithScript([], 'test'), /workspaces: ninguno/);
  });
});

describe('readWorkspaces y run sobre un repo de prueba', () => {
  /** @type {string} */
  let root;
  /** @type {string} */
  let fakeNpm;
  /** @type {string} */
  let marker;

  before(() => {
    root = mkdtempSync(join(tmpdir(), 'run-workspaces-'));
    marker = join(root, 'marker.txt');
    write(join(root, 'package.json'), { workspaces: ['apps/*', 'tools/cli', 'missing/*'] });
    write(join(root, 'apps/falla/package.json'), { name: 'falla', scripts: { check: 'x' } });
    write(join(root, 'apps/anda/package.json'), { name: 'anda', scripts: { check: 'x', ok: 'x' } });
    write(join(root, 'apps/sin-scripts/package.json'), { name: 'sin-scripts' });
    mkdirSync(join(root, 'apps/sin-package-json'), { recursive: true });
    write(join(root, 'tools/cli/package.json'), { name: 'cli', scripts: {} });
    // npm falso: recibe `run <script> -w <dir>`. En "apps/falla" sale con 3; en otro, deja un marcador.
    fakeNpm = join(root, 'fake-npm.mjs');
    write(
      fakeNpm,
      [
        "import { appendFileSync } from 'node:fs';",
        'const dir = process.argv[5];',
        "if (dir === 'apps/falla') process.exit(3);",
        `appendFileSync(${JSON.stringify(marker)}, dir + '\\n');`,
      ].join('\n'),
    );
  });

  after(() => rmSync(root, { recursive: true, force: true }));

  it('lee patrones con /* y rutas fijas, saltea carpetas sin package.json y padres que no existen', () => {
    const found = readWorkspaces(root)
      .map((w) => w.dir)
      .sort();
    assert.deepEqual(found, ['apps/anda', 'apps/falla', 'apps/sin-scripts', 'tools/cli']);
  });

  it('un workspace sin "scripts" cuenta como que no define ninguno', () => {
    const sinScripts = readWorkspaces(root).find((w) => w.name === 'sin-scripts');
    assert.deepEqual(sinScripts?.scripts, {});
  });

  it('sale con 1 si ningún workspace define el script', () => {
    const messages = /** @type {string[]} */ ([]);
    assert.equal(run({ script: 'build', root, npmCli: fakeNpm, log: (m) => messages.push(m) }), 1);
    assert.match(messages.join('\n'), /Ningún workspace define el script "build"/);
  });

  it('sale con 2 si falta el script o el CLI de npm', () => {
    assert.equal(run({ script: undefined, root, npmCli: fakeNpm, log: () => {} }), 2);
    assert.equal(run({ script: 'check', root, npmCli: undefined, log: () => {} }), 2);
  });

  it('corta en el primer workspace que falla y devuelve su código', () => {
    rmSync(marker, { force: true });
    // readdirSync ordena: "anda" corre antes que "falla".
    assert.equal(run({ script: 'check', root, npmCli: fakeNpm, log: () => {} }), 3);
    assert.ok(existsSync(marker), 'corrió "anda" antes de fallar');
  });

  it('sale con 0 y corre en cada workspace que define el script', () => {
    rmSync(marker, { force: true });
    assert.equal(run({ script: 'ok', root, npmCli: fakeNpm, log: () => {} }), 0);
    assert.ok(existsSync(marker));
  });
});

describe('readWorkspaces sobre Cartio', () => {
  it('encuentra la API (prueba de humo; no depende de la lista completa)', () => {
    assert.ok(readWorkspaces(ROOT).some((w) => w.name === '@cartio/api'));
  });
});
