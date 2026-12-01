#!/usr/bin/env node
// Genera la configuración de cada herramienta de IA a partir de .agents/, para escribir
// reglas, skills y agentes una sola vez:
//   .agents/rules/*.md  (trigger: glob | always_on)  ->  .claude/rules/*.md  (paths)
//   .agents/skills/<n>/                               ->  .claude/skills/<n>/
//   .agents/agents/<n>.md (formato de Antigravity)    ->  .claude/agents/<n>.md   (Claude Code y Cursor)
//                                                     ->  .codex/agents/<n>.toml  (Codex)
//                                                     ->  .opencode/agents/<n>.md (OpenCode)
// Los agentes de .agents/agents/ son revisores de solo lectura: cada herramienta recibe el
// mismo conjunto fijo de permisos de lectura (ver READ_ONLY_COMMANDS).
// Solo administra los archivos que generó (llevan la marca GENERATED_MARK): no toca los de impeccable.
//
// Uso: npm run agents:sync          (escribe)
//      npm run agents:check         (falla si algo no está al día; para el CI)
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const GENERATED_MARK = 'Generado desde .agents/';

/** Comandos de lectura que pueden correr los agentes de evaluación. */
export const READ_ONLY_COMMANDS = [
  'git diff *',
  'git log *',
  'git show *',
  'git status',
  'gh issue view *',
  'gh pr view *',
];

export function parseFrontmatter(/** @type {string} */ text, /** @type {string} */ file) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file}: falta el frontmatter`);
  /** @type {Record<string, string>} */
  const fields = {};
  for (const line of (m[1] ?? '').split(/\r?\n/)) {
    const kv = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (kv && kv[2] !== undefined) fields[kv[1] ?? ''] = kv[2].trim().replace(/^"(.*)"$/, '$1');
  }
  return { fields, body: m[2] ?? '' };
}

const yamlString = (/** @type {string} */ s) => JSON.stringify(s);

/** @returns {Record<string, string>} ruta relativa a la raíz → contenido */
export function renderAgent(/** @type {string} */ name, /** @type {string} */ source) {
  const { fields, body } = parseFrontmatter(source, `.agents/agents/${name}.md`);
  if (fields.name !== name)
    throw new Error(`.agents/agents/${name}.md: el name del frontmatter tiene que ser "${name}"`);
  if (!fields.description) throw new Error(`.agents/agents/${name}.md: falta description`);
  const prompt = body.replace(/^\s+/, '');
  const mark = `${GENERATED_MARK}agents/${name}.md con npm run agents:sync. No editar acá.`;
  if (prompt.includes("'''"))
    throw new Error(`.agents/agents/${name}.md: el prompt no puede contener '''`);

  const claudeTools = ['Read', 'Grep', 'Glob', ...READ_ONLY_COMMANDS.map((c) => `Bash(${c})`)].join(
    ', ',
  );
  const claude =
    `---\nname: ${name}\ndescription: ${yamlString(fields.description)}\ntools: ${claudeTools}\nmodel: sonnet\n` +
    `readonly: true\n---\n<!-- ${mark} -->\n\n${prompt}`;

  const codex =
    `# ${mark}\nname = ${JSON.stringify(name)}\ndescription = ${JSON.stringify(fields.description)}\n` +
    `sandbox_mode = "read-only"\ndeveloper_instructions = '''\n${prompt}'''\n`;

  const rules = [
    { action: 'edit', resource: '*', effect: 'deny' },
    { action: 'shell', resource: '*', effect: 'deny' },
    ...READ_ONLY_COMMANDS.map((c) => ({ action: 'shell', resource: c, effect: 'allow' })),
  ];
  const opencode =
    `---\ndescription: ${yamlString(fields.description)}\nmode: subagent\npermissions:\n` +
    rules
      .map(
        (r) =>
          `  - action: ${r.action}\n    resource: ${yamlString(r.resource)}\n    effect: ${r.effect}\n`,
      )
      .join('') +
    `---\n<!-- ${mark} -->\n\n${prompt}`;

  return {
    [`.claude/agents/${name}.md`]: claude,
    [`.codex/agents/${name}.toml`]: codex,
    [`.opencode/agents/${name}.md`]: opencode,
  };
}

/** Calcula todo lo que el sync tiene que escribir y borrar. */
export function plan(/** @type {string} */ root) {
  /** @type {Map<string, string>} */
  const files = new Map();

  // Reglas
  const rulesDir = join(root, '.agents/rules');
  for (const name of readdirSync(rulesDir).filter((n) => n.endsWith('.md'))) {
    const file = join(rulesDir, name);
    const { fields, body } = parseFrontmatter(readFileSync(file, 'utf8'), file);
    const notice = `<!-- ${GENERATED_MARK}rules/${name} con npm run agents:sync. No editar acá. -->\n`;
    let frontmatter = '';
    if (fields.trigger === 'glob') {
      const paths = (fields.globs ?? '')
        .split(',')
        .map((g) => g.trim())
        .filter(Boolean);
      frontmatter = `---\npaths:\n${paths.map((p) => `  - "${p}"`).join('\n')}\n---\n`;
    } else if (fields.trigger !== 'always_on') {
      throw new Error(
        `${file}: trigger "${fields.trigger}" sin equivalente en Claude Code (usar glob o always_on)`,
      );
    }
    files.set(`.claude/rules/${name}`, `${frontmatter}${notice}${body.replace(/^\n+/, '\n')}`);
  }

  // Skills: copia exacta de cada carpeta
  const skillsDir = join(root, '.agents/skills');
  const skillNames = readdirSync(skillsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);
  for (const skill of skillNames) {
    for (const file of listFiles(join(skillsDir, skill))) {
      files.set(
        `.claude/skills/${skill}/${relative(join(skillsDir, skill), file).replace(/\\/g, '/')}`,
        readFileSync(file, 'utf8'),
      );
    }
  }

  // Agentes
  const agentsDir = join(root, '.agents/agents');
  for (const name of existsSync(agentsDir)
    ? readdirSync(agentsDir).filter((n) => n.endsWith('.md'))
    : []) {
    const rendered = renderAgent(
      name.replace(/\.md$/, ''),
      readFileSync(join(agentsDir, name), 'utf8'),
    );
    for (const [path, content] of Object.entries(rendered)) files.set(path, content);
  }

  // Sobrantes
  const stale = [];
  for (const name of existsSync(join(root, '.claude/rules'))
    ? readdirSync(join(root, '.claude/rules'))
    : []) {
    if (!files.has(`.claude/rules/${name}`)) stale.push(`.claude/rules/${name}`);
  }
  for (const name of existsSync(join(root, '.claude/skills'))
    ? readdirSync(join(root, '.claude/skills'))
    : []) {
    if (!skillNames.includes(name)) {
      stale.push(`.claude/skills/${name}`);
      continue;
    }
    // Dentro de una skill que existe, sobra todo archivo que ya no está en .agents/ (por ejemplo, un renombre).
    const copyDir = join(root, '.claude/skills', name);
    for (const file of listFiles(copyDir)) {
      const path = `.claude/skills/${name}/${relative(copyDir, file).replace(/\\/g, '/')}`;
      if (!files.has(path)) stale.push(path);
    }
  }
  for (const dir of ['.claude/agents', '.codex/agents', '.opencode/agents']) {
    for (const name of existsSync(join(root, dir)) ? readdirSync(join(root, dir)) : []) {
      const path = `${dir}/${name}`;
      if (files.has(path)) continue;
      const content = readFileSync(join(root, path), 'utf8');
      if (content.includes(`${GENERATED_MARK}agents/`)) stale.push(path); // solo los generados
    }
  }
  return { files, stale };
}

function listFiles(/** @type {string} */ dir) {
  if (!existsSync(dir)) return /** @type {string[]} */ ([]);
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listFiles(join(dir, e.name)) : [join(dir, e.name)],
  );
}

/** Aplica el plan (o solo lo compara con --check). Devuelve las diferencias. */
export function sync(/** @type {string} */ root, { checkOnly = false } = {}) {
  const { files, stale } = plan(root);
  const differences = [];
  for (const [path, content] of files) {
    const target = join(root, path);
    const current = existsSync(target) ? readFileSync(target, 'utf8') : null;
    if (current === content) continue;
    differences.push(path);
    if (!checkOnly) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content);
    }
  }
  for (const path of stale) {
    differences.push(`${path} (sobra)`);
    if (!checkOnly) rmSync(join(root, path), { recursive: true, force: true });
  }
  return differences;
}

function main() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const checkOnly = process.argv.includes('--check');
  const differences = sync(root, { checkOnly });
  if (checkOnly && differences.length > 0) {
    console.error(
      `La configuración generada no está al día con .agents/. Corré npm run agents:sync.\n- ${differences.join('\n- ')}`,
    );
    process.exit(1);
  }
  console.log(
    differences.length ? `Actualizado:\n- ${differences.join('\n- ')}` : 'Todo estaba al día.',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
