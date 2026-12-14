// Tests del sync de configuración de agentes. Correr con: node --test "scripts/**/*.test.mjs"
import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, it } from 'node:test';
import { renderAgent, sync } from './sync-agent-config.mjs';

const AGENT = `---\nname: test-auditor\ndescription: Audita los tests.\ntools:\n  - view_file\nsubagent: true\n---\n\n# System Prompt\n\nRevisá los tests.\n`;

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'cartio-sync-'));
  const put = (path, content) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  put('.agents/rules/api.md', '---\ntrigger: glob\nglobs: "apps/api/**"\n---\n\n# API\n');
  put('.agents/skills/demo/SKILL.md', '---\nname: demo\n---\nhola\n');
  put('.agents/agents/test-auditor.md', AGENT);
  put(
    '.claude/agents/impeccable-documenter.md',
    '---\nname: impeccable-documenter\n---\nde impeccable\n',
  );
  put(
    '.claude/agents/old-reviewer.md',
    '<!-- Generado desde .agents/agents/old-reviewer.md con npm run agents:sync. -->\n',
  );
  return { root, put };
}

const roots = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

describe('agentes', () => {
  it('genera Claude, Codex y OpenCode de solo lectura', () => {
    const out = renderAgent('test-auditor', AGENT);
    assert.match(
      out['.claude/agents/test-auditor.md'],
      /tools: Read, Grep, Glob, Bash\(git diff \*\)/,
    );
    assert.match(out['.claude/agents/test-auditor.md'], /readonly: true/);
    assert.match(out['.codex/agents/test-auditor.toml'], /sandbox_mode = "read-only"/);
    assert.match(out['.opencode/agents/test-auditor.md'], /resource: "\*"\n {4}effect: deny/);
    assert.match(
      out['.opencode/agents/test-auditor.md'],
      /resource: "gh issue view \*"\n {4}effect: allow/,
    );
  });
  it('exige que el name coincida con el archivo', () => {
    assert.throws(() => renderAgent('otro', AGENT), /name/);
  });
});

describe('sync', () => {
  it('escribe lo generado, borra solo los agentes generados que sobran y queda al día', () => {
    const { root } = fixture();
    roots.push(root);
    const first = sync(root);
    assert.ok(first.includes('.claude/rules/api.md'));
    assert.ok(first.includes('.codex/agents/test-auditor.toml'));
    assert.ok(first.includes('.claude/agents/old-reviewer.md (sobra)'));
    assert.ok(
      existsSync(join(root, '.claude/agents/impeccable-documenter.md')),
      'no toca los agentes de impeccable',
    );
    assert.ok(!existsSync(join(root, '.claude/agents/old-reviewer.md')));
    assert.match(
      readFileSync(join(root, '.claude/rules/api.md'), 'utf8'),
      /paths:\n {2}- "apps\/api\/\*\*"/,
    );
    assert.deepEqual(sync(root, { checkOnly: true }), []);
  });
  it('--check detecta una copia editada a mano', () => {
    const { root, put } = fixture();
    roots.push(root);
    sync(root);
    put('.claude/skills/demo/SKILL.md', 'editado a mano');
    assert.deepEqual(sync(root, { checkOnly: true }), ['.claude/skills/demo/SKILL.md']);
  });
  it('detecta y borra un archivo que sobra dentro de una skill (renombre)', () => {
    const { root, put } = fixture();
    roots.push(root);
    sync(root);
    put('.claude/skills/demo/references/nombre-viejo.md', 'copia de un archivo renombrado');
    assert.deepEqual(sync(root, { checkOnly: true }), [
      '.claude/skills/demo/references/nombre-viejo.md (sobra)',
    ]);
    sync(root);
    assert.ok(!existsSync(join(root, '.claude/skills/demo/references/nombre-viejo.md')));
  });
});

/**
 * Líneas de prosa Markdown con "undefined" pegado a otro carácter al principio: el rastro de una
 * concatenación rota (pasó en rules/migrations.md: "undefined- Crear…"). Los bloques de código
 * (``` o ~~~, de cualquier largo) no cuentan; un bloque se cierra con el mismo carácter y un largo igual o mayor.
 * @param {string} text
 * @returns {number[]} números de línea, desde 1
 */
function findUndefinedResidue(text) {
  const lines = [];
  /** @type {{ char: string, length: number } | null} */
  let fence = null;
  text.split('\n').forEach((line, n) => {
    const open = /^\s*(?:>\s*)?(`{3,}|~{3,})/.exec(line);
    if (open) {
      const marker = /** @type {string} */ (open[1]);
      if (!fence) fence = { char: marker[0] ?? '`', length: marker.length };
      else if (marker[0] === fence.char && marker.length >= fence.length) fence = null;
      return;
    }
    if (!fence && /^\s*undefined(?![\s.,;:)])/.test(line)) lines.push(n + 1);
  });
  return lines;
}

describe('restos de "undefined"', () => {
  it('detecta el caso real de rules/migrations.md', () => {
    assert.deepEqual(
      findUndefinedResidue('# Regla\n\nundefined- Crear una migración requiere confirmación.\n'),
      [3],
    );
  });
  it('ignora los bloques de código, también con ~~~ y fences más largos', () => {
    const text =
      '```js\nundefined-algo\n```\n~~~\nundefinedX\n~~~\n````md\n```\nundefined-adentro\n````\n';
    assert.deepEqual(findUndefinedResidue(text), []);
  });
  it('no marca prosa legítima que empieza con la palabra', () => {
    assert.deepEqual(
      findUndefinedResidue('undefined se devuelve cuando falta el valor.\nundefined.\n'),
      [],
    );
  });
  it('las fuentes de .agents no tienen restos', () => {
    const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
    const broken = [];
    let scanned = 0;
    for (const dir of ['rules', 'agents', 'skills']) {
      const base = join(repo, '.agents', dir);
      assert.ok(existsSync(base), `falta .agents/${dir}`);
      for (const rel of readdirSync(base, { recursive: true })) {
        if (!String(rel).endsWith('.md')) continue;
        scanned++;
        const path = `.agents/${dir}/${String(rel).replaceAll('\\', '/')}`;
        for (const line of findUndefinedResidue(readFileSync(join(base, String(rel)), 'utf8')))
          broken.push(`${path}:${line}`);
      }
    }
    assert.ok(scanned > 10, `se escanearon solo ${scanned} archivos`);
    assert.deepEqual(broken, []);
  });
});
