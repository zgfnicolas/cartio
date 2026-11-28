// Tests del sync de configuración de agentes. Correr con: node --test "scripts/**/*.test.mjs"
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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
  put('.claude/agents/impeccable-documenter.md', '---\nname: impeccable-documenter\n---\nde impeccable\n');
  put('.claude/agents/old-reviewer.md', '<!-- Generado desde .agents/agents/old-reviewer.md con npm run agents:sync. -->\n');
  return { root, put };
}

const roots = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

describe('agentes', () => {
  it('genera Claude, Codex y OpenCode de solo lectura', () => {
    const out = renderAgent('test-auditor', AGENT);
    assert.match(out['.claude/agents/test-auditor.md'], /tools: Read, Grep, Glob, Bash\(git diff \*\)/);
    assert.match(out['.claude/agents/test-auditor.md'], /readonly: true/);
    assert.match(out['.codex/agents/test-auditor.toml'], /sandbox_mode = "read-only"/);
    assert.match(out['.opencode/agents/test-auditor.md'], /resource: "\*"\n {4}effect: deny/);
    assert.match(out['.opencode/agents/test-auditor.md'], /resource: "gh issue view \*"\n {4}effect: allow/);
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
    assert.ok(existsSync(join(root, '.claude/agents/impeccable-documenter.md')), 'no toca los agentes de impeccable');
    assert.ok(!existsSync(join(root, '.claude/agents/old-reviewer.md')));
    assert.match(readFileSync(join(root, '.claude/rules/api.md'), 'utf8'), /paths:\n {2}- "apps\/api\/\*\*"/);
    assert.deepEqual(sync(root, { checkOnly: true }), []);
  });
  it('--check detecta una copia editada a mano', () => {
    const { root, put } = fixture();
    roots.push(root);
    sync(root);
    put('.claude/skills/demo/SKILL.md', 'editado a mano');
    assert.deepEqual(sync(root, { checkOnly: true }), ['.claude/skills/demo/SKILL.md']);
  });
});
