import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { collectChangedFiles, run, selectChangedFiles } from './run-changed.mjs';

function git(cwd, args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

function createTempRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'cartio-changed-'));
  git(dir, ['init', '-b', 'develop']);
  git(dir, ['config', 'user.email', 'test@cartio.local']);
  git(dir, ['config', 'user.name', 'Test']);
  writeFileSync(join(dir, 'tracked.ts'), 'export const a = 1;\n');
  writeFileSync(join(dir, 'removed.ts'), 'export const gone = true;\n');
  git(dir, ['add', 'tracked.ts', 'removed.ts']);
  git(dir, ['commit', '-m', 'init']);
  return dir;
}

describe('selectChangedFiles', () => {
  it('filtra por extensión según el modo, normaliza barras y omite Markdown', () => {
    const files = [
      'apps\\web\\src\\a.tsx',
      'apps/web/src/a.tsx',
      'scripts/x.mjs',
      'package.json',
      'docs/plans/230.md',
      'assets/logo.svg',
    ];
    assert.deepEqual(selectChangedFiles(files, 'lint'), {
      eslintFiles: ['apps/web/src/a.tsx', 'scripts/x.mjs'],
      prettierFiles: ['apps/web/src/a.tsx', 'package.json', 'scripts/x.mjs'],
    });
    assert.deepEqual(selectChangedFiles(files, 'format'), {
      eslintFiles: [],
      prettierFiles: ['apps/web/src/a.tsx', 'package.json', 'scripts/x.mjs'],
    });
  });
});

describe('run-changed', () => {
  it('devuelve código 2 si falta el modo o es inválido', () => {
    const logs = [];
    assert.equal(run({ mode: undefined, log: (m) => logs.push(m) }), 2);
    assert.equal(run({ mode: 'otro', log: (m) => logs.push(m) }), 2);
    assert.equal(logs.length, 2);
  });

  it('detecta commits en rama, stage, sin seguimiento y omite borrados respecto a baseRef', () => {
    const dir = createTempRepo();
    try {
      git(dir, ['checkout', '-b', 'feat/prueba']);
      writeFileSync(join(dir, 'committed.ts'), 'export const b = 2;\n');
      git(dir, ['add', 'committed.ts']);
      git(dir, ['commit', '-m', 'feat']);

      writeFileSync(join(dir, 'staged.json'), '{}\n');
      git(dir, ['add', 'staged.json']);
      writeFileSync(join(dir, 'untracked.md'), '# Nota\n');
      unlinkSync(join(dir, 'removed.ts'));

      assert.deepEqual(collectChangedFiles(dir, 'develop'), [
        'committed.ts',
        'staged.json',
        'untracked.md',
      ]);

      // Fallback automático a `develop` si no existe `origin/develop`.
      assert.deepEqual(collectChangedFiles(dir), ['committed.ts', 'staged.json', 'untracked.md']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falla con código 1 si se pide explícitamente una baseRef inexistente', () => {
    const dir = createTempRepo();
    try {
      const logs = [];
      assert.equal(
        run({ mode: 'lint', baseRef: 'origin/inexistente', root: dir, log: (m) => logs.push(m) }),
        1,
      );
      assert.match(logs[0], /No existe la referencia base/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('ejecuta eslint y prettier según el modo, corta ante error y sale con 0 si solo hay Markdown', () => {
    const dir = createTempRepo();
    try {
      const logs = [];
      assert.equal(run({ mode: 'lint', baseRef: 'HEAD', root: dir, log: (m) => logs.push(m) }), 0);
      assert.match(logs[0], /Sin archivos modificados/);

      writeFileSync(join(dir, 'solo.md'), '# Doc\n');
      assert.equal(
        run({ mode: 'format', baseRef: 'HEAD', root: dir, log: (m) => logs.push(m) }),
        0,
      );

      writeFileSync(join(dir, 'tracked.ts'), 'export const a = 2;\n');
      const calls = [];
      const okCode = run({
        mode: 'lint',
        baseRef: 'HEAD',
        root: dir,
        execTool: (_root, bin, args) => {
          calls.push({ bin, args });
          return 0;
        },
      });
      assert.equal(okCode, 0);
      assert.equal(calls.length, 2);
      assert.match(calls[0].bin, /eslint\.js$/);
      assert.deepEqual(calls[0].args, ['--no-warn-ignored', 'tracked.ts']);
      assert.match(calls[1].bin, /prettier\.cjs$/);
      assert.deepEqual(calls[1].args, ['--check', '--ignore-unknown', 'tracked.ts']);

      const stopCalls = [];
      const failCode = run({
        mode: 'lint',
        baseRef: 'HEAD',
        root: dir,
        execTool: (_root, bin) => {
          stopCalls.push(bin);
          return 1;
        },
      });
      assert.equal(failCode, 1);
      assert.equal(stopCalls.length, 1);

      const formatCalls = [];
      assert.equal(
        run({
          mode: 'format',
          baseRef: 'HEAD',
          root: dir,
          execTool: (_root, bin, args) => {
            formatCalls.push({ bin, args });
            return 0;
          },
        }),
        0,
      );
      assert.equal(formatCalls.length, 1);
      assert.deepEqual(formatCalls[0].args, ['--write', '--ignore-unknown', 'tracked.ts']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
