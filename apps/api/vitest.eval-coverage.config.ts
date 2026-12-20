import { defineConfig } from 'vitest/config';

// Eval de cobertura del asistente con el proveedor real (#330). Va aparte de `npm test` y de los otros
// evals: gasta la cuota gratuita del proveedor y necesita `LLM_API_KEY` en el entorno del proceso.
// Uso: `npm run eval:coverage -w apps/api` (ver el encabezado de test/eval/assistant-coverage/coverage.eval.ts).
export default defineConfig({
  test: {
    include: ['test/eval/assistant-coverage/coverage.eval.ts'],
    environment: 'node',
    globalSetup: ['./test/integration/global-setup.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 3_600_000,
    hookTimeout: 900_000,
  },
});
