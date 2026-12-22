import { defineConfig } from 'vitest/config';

// Calibración empírica del umbral semántico del caché de planes (#326, RN-45).
// Va aparte de `npm test` porque requiere el modelo local en `apps/api/.cache/huggingface`.
export default defineConfig({
  test: {
    include: ['test/eval/plan-cache-calibration.eval.ts'],
    environment: 'node',
    testTimeout: 120_000,
  },
});
