#!/usr/bin/env node
// Hook posterior a cada edición de Claude Code: formatea con Prettier el archivo recién editado.
// Usa solo el Prettier instalado en el proyecto; si todavía no está, no hace nada.
// Reemplaza a format.sh, que dependía de jq.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FORMATTABLE = /\.(ts|tsx|js|mjs|json|css|md)$/i;

try {
  const event = JSON.parse(readFileSync(0, 'utf8'));
  const file = event?.tool_input?.file_path;
  const bin = join(REPO_ROOT, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
  if (typeof file === 'string' && FORMATTABLE.test(file) && existsSync(bin)) {
    spawnSync(process.execPath, [bin, '--write', file], {
      cwd: REPO_ROOT,
      stdio: 'ignore',
      timeout: 15000,
    });
  }
} catch {
  // Formatear es una ayuda: si algo falla, no se interrumpe la edición.
}
process.exit(0);
