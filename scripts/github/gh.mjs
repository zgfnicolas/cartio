// Acceso a GitHub por `gh`, compartido por los scripts de scripts/github/.
// Usa la sesión de `gh` (sin tokens propios) y `execFileSync` sin shell: los cuerpos y las
// variables de GraphQL van por stdin, nunca en la línea de comandos.
import { execFileSync } from 'node:child_process';

const gh = (/** @type {string[]} */ args, /** @type {string | undefined} */ input) =>
  execFileSync('gh', args, {
    input,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

/** @returns {unknown} */
export const rest = (
  /** @type {string} */ method,
  /** @type {string} */ path,
  /** @type {object} */ body,
) => {
  const out = gh(['api', '-X', method, path, '--input', '-'], JSON.stringify(body ?? {}));
  return out.trim() ? JSON.parse(out) : null;
};

/** @returns {unknown[]} */
export const restAll = (/** @type {string} */ path) =>
  JSON.parse(gh(['api', path, '--paginate', '--slurp'])).flat();

/** @returns {unknown} */
export const graphql = (
  /** @type {string} */ query,
  /** @type {Record<string, unknown>} */ variables = {},
) => {
  const response = JSON.parse(
    gh(['api', 'graphql', '--input', '-'], JSON.stringify({ query, variables })),
  );
  if (response.errors) throw new Error(JSON.stringify(response.errors));
  return response.data;
};
