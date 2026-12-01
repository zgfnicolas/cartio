// Tests del adaptador por herramienta. Correr con: node --test scripts/
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { decide, formatResponse, normalizePath, patchPaths } from './guard.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const GUARD = join(ROOT, 'scripts', 'agent-guard', 'guard.mjs');
const noBranch = { currentBranch: () => null };

const run = (tool, event) =>
  spawnSync(process.execPath, [GUARD, `--tool=${tool}`], {
    input: typeof event === 'string' ? event : JSON.stringify(event),
    encoding: 'utf8',
  });

describe('rutas', () => {
  it('normaliza rutas absolutas de Windows a relativas con /', () => {
    assert.equal(
      normalizePath(join(ROOT, 'apps', 'api', 'drizzle', '0001.sql'), ROOT),
      'apps/api/drizzle/0001.sql',
    );
    assert.equal(normalizePath('apps\\api\\.env', ROOT), 'apps/api/.env');
  });
  it('saca las rutas de un apply_patch de Codex', () => {
    const patch =
      '*** Begin Patch\n*** Update File: apps/api/.env\n@@\n*** Add File: docs/x.md\n*** End Patch';
    assert.deepEqual(patchPaths(patch), ['apps/api/.env', 'docs/x.md']);
  });
});

describe('eventos por herramienta', () => {
  it('Claude: bloquea editar una migración con ruta de Windows', () => {
    const event = {
      tool_name: 'Edit',
      tool_input: { file_path: join(ROOT, 'apps', 'api', 'drizzle', '0001.sql') },
    };
    assert.equal(decide('claude', JSON.stringify(event), ROOT, noBranch).decision, 'deny');
  });
  it('Antigravity: el commit pide confirmación con force_ask', () => {
    const v = decide(
      'antigravity',
      JSON.stringify({
        toolCall: { name: 'run_command', args: { CommandLine: 'git commit -m "x"' } },
      }),
      ROOT,
      noBranch,
    );
    assert.equal(formatResponse('antigravity', v).decision, 'force_ask');
  });
  it('Codex: apply_patch sobre un .env se bloquea', () => {
    const event = {
      tool_name: 'apply_patch',
      tool_input: { command: '*** Begin Patch\n*** Update File: apps/api/.env\n*** End Patch' },
    };
    assert.equal(decide('codex', JSON.stringify(event), ROOT, noBranch).decision, 'deny');
  });
  it('Codex: el ask no se imprime (lo cubren las reglas prompt)', () => {
    assert.equal(formatResponse('codex', { decision: 'ask', reason: 'x' }), null);
  });
  it('Cursor: beforeShellExecution con push a develop se bloquea', () => {
    const v = decide(
      'cursor',
      JSON.stringify({ command: 'git push origin develop', cwd: ROOT }),
      ROOT,
      noBranch,
    );
    assert.equal(formatResponse('cursor', v).permission, 'deny');
  });
  it('Claude: lo permitido no imprime nada, para no saltear los permisos', () => {
    assert.equal(formatResponse('claude', { decision: 'allow', reason: '' }), null);
  });
});

describe('falla cerrada (proceso real)', () => {
  it('JSON roto se bloquea en Claude', () => {
    const r = run('claude', '{roto');
    assert.equal(r.status, 0);
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny');
  });
  it('un evento sin comando se bloquea en Cursor', () => {
    const r = run('cursor', { tool_name: 'Shell', tool_input: {} });
    assert.equal(JSON.parse(r.stdout).permission, 'deny');
  });
  it('una herramienta desconocida sale con error', () => {
    assert.equal(run('otra', {}).status, 2);
  });
  it('git status pasa en Claude sin imprimir nada', () => {
    const r = run('claude', { tool_name: 'Bash', tool_input: { command: 'git status' } });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  });
});
