import { defineConfig } from 'vitest/config';

// Evaluación del asistente completo con Groq real (#103, #276). Va aparte de `npm test` y de
// `eval:search`: gasta la cuota gratuita de Groq y necesita `LLM_API_KEY` en el entorno del proceso.
// Uso: `npm run eval:assistant -w apps/api` (ver el encabezado de test/eval/assistant.eval.ts).
export default defineConfig({
  test: {
    include: ['test/eval/assistant.eval.ts'],
    environment: 'node',
    globalSetup: ['./test/integration/global-setup.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 3_600_000,
    hookTimeout: 900_000,
  },
});
