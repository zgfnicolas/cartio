// Tests de la política del guardia. Correr con: node --test scripts/
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluate, splitCommands, tokenize } from './policy.mjs';

const shell = (command, tool = 'claude', context = {}) =>
  evaluate({ kind: 'shell', command, tool }, context).decision;
const write = (path, context = {}) =>
  evaluate({ kind: 'file', path, operation: 'write', tool: 'claude' }, context).decision;
const read = (path) => evaluate({ kind: 'file', path, operation: 'read', tool: 'claude' }).decision;
const onBranch = (name) => ({ currentBranch: () => name });

describe('partir comandos', () => {
  it('separa por operadores fuera de comillas', () => {
    assert.deepEqual(splitCommands('npm test && git push origin main; echo "a && b" | cat'), [
      'npm test',
      'git push origin main',
      'echo "a && b"',
      'cat',
    ]);
  });
  it('respeta las comillas al separar palabras', () => {
    assert.deepEqual(tokenize(`git commit -m "feat(sellos): agrega algo"`), [
      'git',
      'commit',
      '-m',
      'feat(sellos): agrega algo',
    ]);
  });
});

describe('push a ramas protegidas (todas las herramientas)', () => {
  for (const tool of ['claude', 'antigravity', 'codex', 'cursor', 'opencode']) {
    it(`bloquea git push origin develop en ${tool}`, () =>
      assert.equal(shell('git push origin develop', tool), 'deny'));
  }
  it('bloquea las variantes de refspec hacia main', () => {
    for (const cmd of [
      'git push origin HEAD:main',
      'git push -f origin +main',
      'git push origin feat/1-x:refs/heads/main',
      'git push --force origin main',
      'git push --all',
      'git push origin --delete develop',
    ]) {
      assert.equal(shell(cmd), 'deny', cmd);
    }
  });
  it('bloquea el push sin refspec si la rama actual es main o develop', () => {
    assert.equal(shell('git push', 'claude', onBranch('develop')), 'deny');
    assert.equal(shell('git push origin HEAD', 'claude', onBranch('main')), 'deny');
  });
  it('pide confirmación para pushear la rama del ticket', () => {
    assert.equal(
      shell(
        'git push -u origin feat/42-escaneo-qr-local',
        'claude',
        onBranch('feat/42-escaneo-qr-local'),
      ),
      'ask',
    );
  });
  it('no se esquiva con atajos', () => {
    for (const cmd of [
      'git -C ../cartio push origin main',
      'bash -c "git push origin main"',
      'echo ok && git push origin develop',
      'FOO=1 git push origin main',
      'echo $(git push origin main)',
      '"C:\\Program Files\\Git\\bin\\git.exe" push origin main',
    ]) {
      assert.equal(shell(cmd), 'deny', cmd);
    }
  });
});

describe('commit y PR', () => {
  it('piden confirmación en Claude, Antigravity y OpenCode', () => {
    for (const tool of ['claude', 'antigravity', 'opencode']) {
      assert.equal(shell('git commit -m "feat: x"', tool), 'ask', tool);
      assert.equal(shell('gh pr create --base develop', tool), 'ask', tool);
    }
  });
  it('se bloquean en Cursor y Codex (Q30)', () => {
    for (const tool of ['cursor', 'codex']) {
      assert.equal(shell('git commit -m "feat: x"', tool), 'deny', tool);
      assert.equal(shell('git push origin feat/1-x', tool), 'deny', tool);
      assert.equal(shell('gh pr merge 42', tool), 'deny', tool);
    }
  });
  it('la historia y las ramas piden confirmación', () => {
    for (const cmd of [
      'git rebase develop',
      'git reset --hard HEAD~1',
      'git tag v0.1.0',
      'git branch -D feat/1-x',
      'git checkout develop',
      'git switch -c feat/2-y',
    ]) {
      assert.equal(shell(cmd), 'ask', cmd);
    }
  });
  it('las lecturas pasan', () => {
    for (const cmd of [
      'git status',
      'git diff develop...HEAD',
      'git log --oneline -5',
      'gh issue view 42',
      'git branch',
    ]) {
      assert.equal(shell(cmd), 'allow', cmd);
    }
  });
});

describe('base de datos', () => {
  it('drizzle-kit push se bloquea siempre', () => {
    assert.equal(shell('npx drizzle-kit push'), 'deny');
    assert.equal(shell('npm exec -- drizzle-kit push --force'), 'deny');
  });
  it('migrar, generar y seed piden confirmación', () => {
    for (const cmd of [
      'npm run db:migrate',
      'npm run db:seed -w apps/api',
      'npx drizzle-kit generate',
      'npx drizzle-kit migrate',
      'psql -h localhost -U cartio',
    ]) {
      assert.equal(shell(cmd), 'ask', cmd);
    }
  });
  it('lo destructivo o contra Supabase se bloquea', () => {
    for (const cmd of [
      'docker compose down -v',
      'docker-compose down --volumes',
      'docker volume rm cartio_pgdata',
      'dropdb cartio',
      'psql "postgresql://u@db.abc.supabase.co/postgres"',
      'psql -c "DROP DATABASE cartio"',
    ]) {
      assert.equal(shell(cmd), 'deny', cmd);
    }
  });
  it('crear un archivo de esquema nuevo pide confirmación', () => {
    assert.equal(write('apps/api/src/db/schema/rewards.ts', { fileExists: () => false }), 'ask');
    assert.equal(write('apps/api/src/db/schema/rewards.ts', { fileExists: () => true }), 'allow');
  });
});

describe('dependencias y borrados', () => {
  it('instalar o quitar paquetes pide confirmación', () => {
    for (const cmd of [
      'npm install zod',
      'npm i -D vitest -w apps/api',
      'npm uninstall jose',
      'npm update',
    ])
      assert.equal(shell(cmd), 'ask', cmd);
    assert.equal(shell('npm ci'), 'allow');
    assert.equal(shell('npm test'), 'allow');
  });
  it('borrar pide confirmación y el borrado recursivo forzado se bloquea', () => {
    assert.equal(shell('rm docs/old.md'), 'ask');
    assert.equal(shell('rm -rf node_modules'), 'deny');
    assert.equal(shell('Remove-Item -Recurse -Force dist'), 'deny');
  });
});

describe('archivos', () => {
  it('los .env reales se bloquean al leer y al escribir, .env.example no', () => {
    assert.equal(read('apps/api/.env'), 'deny');
    assert.equal(write('.env.local'), 'deny');
    assert.equal(write('apps/api/.env.example'), 'allow');
    assert.equal(shell('cat apps/api/.env'), 'deny');
    assert.equal(shell('cp apps/api/.env.example apps/api/.env'), 'deny');
  });
  it('migraciones, secretos y lockfile no se escriben', () => {
    for (const p of [
      'apps/api/drizzle/0001_init.sql',
      'apps/api/drizzle/meta/_journal.json',
      'secrets/key.pem',
      'package-lock.json',
    ]) {
      assert.equal(write(p), 'deny', p);
    }
    assert.equal(read('apps/api/drizzle/0001_init.sql'), 'allow');
  });
  it('la configuración de CI, Docker, dependencias y agentes pide confirmación', () => {
    for (const p of [
      '.github/workflows/ci.yml',
      'docker-compose.yml',
      'docker/db/Dockerfile',
      '.npmrc',
      'apps/api/package.json',
      '.claude/settings.json',
      '.agents/hooks.json',
      '.codex/rules/cartio.rules',
      'opencode.json',
      'scripts/agent-guard/policy.mjs',
      '.husky/pre-push',
    ]) {
      assert.equal(write(p), 'ask', p);
    }
  });
  it('el código de la app pasa', () => {
    assert.equal(write('apps/api/src/modules/stamps/stamps.service.ts'), 'allow');
    assert.equal(write('docs/sad.md'), 'allow');
  });
});
