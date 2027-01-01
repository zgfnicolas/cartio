// Tests en un navegador real (#444): lo que jsdom no puede ver, como el ancho de las pantallas.
// Usan el Chrome instalado en la máquina (`channel`), sin descargar otro, y corren contra el build
// de producción. La API se simula en cada test con `page.route`: no hacen falta Docker ni la base.
import { defineConfig, devices } from '@playwright/test';

const port = 5174;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  outputDir: './test-results',
  fullyParallel: true,
  workers: 4,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    channel: 'chrome',
    baseURL: `http://localhost:${port}`,
    locale: 'es-AR',
    // Sin animaciones: el sidebar anima su ancho y se mediría a mitad de camino.
    contextOptions: { reducedMotion: 'reduce' },
    // El service worker respondería antes que `page.route`.
    serviceWorkers: 'block',
  },
  webServer: {
    command: `npm run build && npx next start -p ${port}`,
    url: `http://localhost:${port}/offline.html`,
    timeout: 240_000,
    reuseExistingServer: false,
    // Sin API para el servidor de Next: los datos los pide el navegador y los simula el test.
    env: { API_ORIGIN: '', PROXY_SECRET: '' },
  },
});
