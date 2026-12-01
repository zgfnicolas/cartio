// Lint del monorepo (#28, Fase 4). ESLint busca errores de código; el formato es de Prettier,
// por eso eslint-config-prettier va al final y apaga las reglas de estilo.
// - TypeScript: reglas con tipos (projectService toma el tsconfig más cercano de cada archivo).
// - Scripts .mjs de la raíz: reglas de JavaScript, sin tipos.
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** Globales de Node que usan los scripts .mjs (sin sumar el paquete `globals`). */
const nodeGlobals = {
  process: 'readonly',
  console: 'readonly',
  Buffer: 'readonly',
  URL: 'readonly',
  fetch: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  structuredClone: 'readonly',
};

export default defineConfig([
  // Lo mismo que .prettierignore: lo generado, lo de terceros y la configuración de los agentes.
  globalIgnores([
    'apps/api/drizzle/',
    '.agents/',
    '.claude/',
    '.codex/',
    '.cursor/',
    '.opencode/',
    '.impeccable/',
    '**/dist/',
    '**/build/',
    '**/coverage/',
  ]),

  js.configs.recommended,

  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // AGENTS.md: TypeScript estricto, sin any.
      '@typescript-eslint/no-explicit-any': 'error',
      // Una promesa sin await ni catch es un error silencioso (skill node-backend-engineering).
      // describe/it de node:test devuelven promesas que el runner ya espera.
      '@typescript-eslint/no-floating-promises': [
        'error',
        {
          allowForKnownSafeCalls: [
            { from: 'package', package: 'node:test', name: ['describe', 'it', 'test', 'suite'] },
          ],
        },
      ],
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },

  {
    files: ['**/*.mjs', '**/*.js'],
    languageOptions: { sourceType: 'module', globals: nodeGlobals },
  },

  prettier,
]);
