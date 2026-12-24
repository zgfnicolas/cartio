import { defineConfig } from 'vitest/config';

// Calibración empírica de los umbrales de datos libres del asistente (#328, RN-43).
// Va aparte de `npm test` porque requiere el modelo local en `apps/api/.cache/huggingface`.
export default defineConfig({
  test: {
    include: ['test/eval/memory-facts-calibration.eval.ts'],
    environment: 'node',
    testTimeout: 180_000,
  },
});
