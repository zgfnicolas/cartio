#!/usr/bin/env node
// Corre ESLint o Prettier solo sobre los archivos modificados respecto a `origin/develop` (#230).
// Uso: node scripts/run-changed.mjs <lint|format> [baseRef]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_BASE_REF = 'origin/develop';
const FALLBACK_BASE_REF = 'develop';
const ESLINT_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs']);
const PRETTIER_EXTS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.css',
  '.yml',
  '.yaml',
]);

/**
 * Filtra y ordena los archivos cambiados según su extensión y el modo pedido. Función pura.
 * @param {string[]} files
 * @param {'lint' | 'format'} mode
 * @returns {{ eslintFiles: string[], prettierFiles: string[] }}
 */
export function selectChangedFiles(files, mode) {
  const unique = [
    ...new Set(files.map((f) => f.replaceAll('\\', '/').trim()).filter(Boolean)),
  ].sort();
  const eslintFiles = mode === 'lint' ? unique.filter((f) => ESLINT_EXTS.has(extname(f))) : [];
  const prettierFiles = unique.filter((f) => PRETTIER_EXTS.has(extname(f)));
  return { eslintFiles, prettierFiles };
}

function gitLines(root, args) {
  const result = spawnSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0 || !result.stdout) return [];
  return result.stdout.split(/\r?\n/).filter(Boolean);
}

function gitRefExists(root, ref) {
  return spawnSync('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: root }).status === 0;
}

/**
 * Reúne rutas relativas existentes modificadas o sin seguimiento respecto a `baseRef`.
 * Si se usa `origin/develop` por defecto y no existe, intenta `develop`. Si se pidió otra ref
 * inexistente de forma explícita, lanza un error para evitar un verde falso.
 * @param {string} root
 * @param {string} [baseRef]
 * @returns {string[]}
 */
export function collectChangedFiles(root, baseRef = DEFAULT_BASE_REF) {
  let resolvedBase = baseRef;
  if (!gitRefExists(root, resolvedBase)) {
    if (baseRef === DEFAULT_BASE_REF && gitRefExists(root, FALLBACK_BASE_REF)) {
      resolvedBase = FALLBACK_BASE_REF;
    } else if (baseRef !== DEFAULT_BASE_REF) {
      throw new Error(`No existe la referencia base "${baseRef}".`);
    } else {
      resolvedBase = '';
    }
  }
  const raw = [
    ...(resolvedBase
      ? gitLines(root, ['diff', '--name-only', '--diff-filter=ACMR', `${resolvedBase}...HEAD`])
      : []),
    ...gitLines(root, ['diff', '--name-only', '--diff-filter=ACMR']),
    ...gitLines(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMR']),
    ...gitLines(root, ['ls-files', '--others', '--exclude-standard']),
  ];
  return [...new Set(raw)].filter((file) => existsSync(join(root, file))).sort();
}

function runTool(root, binPath, args) {
  const result = spawnSync(process.execPath, [binPath, ...args], {
    cwd: root,
    stdio: 'inherit',
  });
  return result.status ?? 1;
}

/**
 * Ejecuta `eslint` + `prettier --check` (`lint`) o `prettier --write` (`format`) sobre lo cambiado.
 * @param {{
 *   mode: string | undefined,
 *   baseRef?: string,
 *   root?: string,
 *   execTool?: (root: string, binPath: string, args: string[]) => number,
 *   log?: (message: string) => void,
 * }} options
 * @returns {number}
 */
export function run({
  mode,
  baseRef = DEFAULT_BASE_REF,
  root = ROOT,
  execTool = runTool,
  log = (m) => process.stderr.write(`${m}\n`),
}) {
  if (mode !== 'lint' && mode !== 'format') {
    log('Uso: node scripts/run-changed.mjs <lint|format> [baseRef]');
    return 2;
  }

  /** @type {string[]} */
  let changed;
  try {
    changed = collectChangedFiles(root, baseRef);
  } catch (error) {
    log(error instanceof Error ? error.message : String(error));
    return 1;
  }

  const { eslintFiles, prettierFiles } = selectChangedFiles(changed, mode);
  const eslintBin = join(root, 'node_modules', 'eslint', 'bin', 'eslint.js');
  const prettierBin = join(root, 'node_modules', 'prettier', 'bin', 'prettier.cjs');

  if (mode === 'lint') {
    if (eslintFiles.length === 0 && prettierFiles.length === 0) {
      log('Sin archivos modificados para revisar.');
      return 0;
    }
    if (eslintFiles.length > 0) {
      const code = execTool(root, eslintBin, ['--no-warn-ignored', ...eslintFiles]);
      if (code !== 0) return code;
    }
    if (prettierFiles.length > 0) {
      const code = execTool(root, prettierBin, ['--check', '--ignore-unknown', ...prettierFiles]);
      if (code !== 0) return code;
    }
    return 0;
  }

  if (prettierFiles.length === 0) {
    log('Sin archivos modificados para formatear.');
    return 0;
  }
  return execTool(root, prettierBin, ['--write', '--ignore-unknown', ...prettierFiles]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(
    run({ mode: process.argv[2], baseRef: process.argv[3] || DEFAULT_BASE_REF, root: ROOT }),
  );
}
