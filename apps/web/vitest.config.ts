import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const browserUnitTests = [
  'src/lib/api/api-error.test.ts',
  'src/lib/api/client.test.ts',
  'src/lib/api/session.test.ts',
  'src/lib/api/transport.test.ts',
  'src/lib/auth/session-hint.test.ts',
  'src/lib/auth/use-fragment-token.test.ts',
  'src/lib/images/prepare-image.test.ts',
  'src/lib/routes.test.ts',
  'src/lib/stamps/request-precise-location.test.ts',
  'test/axe.test.ts',
];

// `proxy.test.ts` declara `@vitest-environment node`, pero `next/server` (`require-hook.ts`)
// falla dentro de `vmThreads`; por eso corre en el pool `forks`.
const forkedNodeTests = ['proxy.test.ts'];

// Tests de Client Components, hooks y lógica del navegador (ADR 0013). Los Server Components
// no tienen lógica: los cubre Playwright más adelante.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    // Mayor que la espera de `findBy` (test/setup.ts): si no, el test vence antes que ella.
    testTimeout: 15_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          pool: 'vmThreads',
          include: ['**/*.test.ts'],
          exclude: ['node_modules/**', '.next/**', ...browserUnitTests, ...forkedNodeTests],
          setupFiles: ['./test/setup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          pool: 'forks',
          include: ['**/*.test.tsx', ...browserUnitTests, ...forkedNodeTests],
          exclude: ['node_modules/**', '.next/**'],
          setupFiles: ['./test/setup.ts'],
        },
      },
    ],
  },
});
