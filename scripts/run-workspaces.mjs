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

/**
 * Corre el script en cada workspace que lo define, en orden, y corta en el primero que falla.
 * Devuelve el código de salida: 0 si todo anduvo, 1 si ningún workspace define el script, 2 si
 * falta el script o el CLI de npm, o el código del workspace que falló.
 * @param {{ script: string | undefined, root: string, npmCli: string | undefined, log?: (message: string) => void }} options
 * @returns {number}
 */
export function run({ script, root, npmCli, log = (m) => process.stderr.write(`${m}\n`) }) {
  if (!script) {
    log('Uso: node scripts/run-workspaces.mjs <script>');
    return 2;
  }
  /** @type {Workspace[]} */
  let targets;
  try {
    targets = workspacesWithScript(readWorkspaces(root), script);
  } catch (error) {
    log(error instanceof Error ? error.message : String(error));
    return 1;
  }
  if (!npmCli) {
    log('Corré este script desde npm: npm test, npm run typecheck…');
    return 2;
  }
  for (const w of targets) {
    const result = spawnSync(process.execPath, [npmCli, 'run', script, '-w', w.dir], {
      cwd: root,
      stdio: 'inherit',
    });
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

// npm expone la ruta de su CLI cuando corre un script (npm_execpath): se llama con Node, sin
// shell, así funciona igual en Windows (donde `npm` es un .cmd) y los argumentos no pasan por
// una shell.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(run({ script: process.argv[2], root: ROOT, npmCli: process.env.npm_execpath }));
}
