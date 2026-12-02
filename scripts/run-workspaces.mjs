#!/usr/bin/env node
// Corre un script de npm en los workspaces que lo definen y falla si ninguno lo define (#28).
// Reemplaza a `npm run <script> --workspaces --if-present`, que da verde aunque no corra nada.
//
// Uso: node scripts/run-workspaces.mjs <script>
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @typedef {{ dir: string, name: string, scripts: Record<string, string> }} Workspace
 */

/**
 * Los workspaces que definen el script. Función pura.
 * @param {Workspace[]} workspaces
 * @param {string} script
 * @returns {Workspace[]}
 */
export function workspacesWithScript(workspaces, script) {
  const found = workspaces.filter((w) => typeof w.scripts[script] === 'string');
  if (found.length === 0) {
    const names = workspaces.map((w) => w.name).join(', ') || 'ninguno';
    throw new Error(`Ningún workspace define el script "${script}" (workspaces: ${names})`);
  }
  return found;
}

/**
 * Lee los workspaces del package.json de la raíz. Solo admite patrones `carpeta/*` o rutas fijas,
 * que son los que usa Cartio.
 * @param {string} root
 * @returns {Workspace[]}
 */
export function readWorkspaces(root) {
  const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  /** @type {string[]} */
  const patterns = rootPkg.workspaces ?? [];
  const dirs = patterns.flatMap((pattern) => {
    if (!pattern.endsWith('/*')) return [join(root, pattern)];
    const parent = join(root, pattern.slice(0, -2));
    if (!existsSync(parent)) return [];
    return readdirSync(parent, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => join(parent, d.name));
  });
  return dirs
    .filter((dir) => existsSync(join(dir, 'package.json')))
    .map((dir) => {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      return {
        dir: relative(root, dir).replaceAll('\\', '/'),
        name: pkg.name,
        scripts: pkg.scripts ?? {},
      };
    });
}

function main() {
  const script = process.argv[2];
  if (!script) {
    process.stderr.write('Uso: node scripts/run-workspaces.mjs <script>\n');
    process.exit(2);
  }
  /** @type {Workspace[]} */
  let targets;
  try {
    targets = workspacesWithScript(readWorkspaces(ROOT), script);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
  // npm expone la ruta de su CLI cuando corre un script: se llama con Node, sin shell, así
  // funciona igual en Windows (donde `npm` es un .cmd) y los argumentos no pasan por una shell.
  const npmCli = process.env.npm_execpath;
  if (!npmCli) {
    process.stderr.write('Corré este script desde npm: npm test, npm run typecheck…\n');
    process.exit(2);
  }
  for (const w of targets) {
    const result = spawnSync(process.execPath, [npmCli, 'run', script, '-w', w.dir], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
