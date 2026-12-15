import { defineConfig } from 'vitest/config';

// Evaluación de la búsqueda del asistente (#275). Va aparte de `vitest.config.ts` para que
// `npm test` no la corra: levanta PostgreSQL con Testcontainers y carga el modelo de embeddings
// local. Uso: `npm run eval:search -w apps/api`.
export default defineConfig({
  test: {
    include: ['test/eval/search.eval.ts'],
    environment: 'node',
    globalSetup: ['./test/integration/global-setup.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 600_000,
    hookTimeout: 900_000,
  },
});
