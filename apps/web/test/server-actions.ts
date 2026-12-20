import { afterEach, beforeEach, vi } from 'vitest';

/**
 * Las pantallas que envían con un Server Action (#310) lo corren de verdad en el test: la acción
 * llama a la API con `API_ORIGIN`, que acá es el origen de jsdom, así MSW atiende los mismos
 * `apiUrl(...)` que usa el resto de los tests. Cada archivo mockea además `next/headers`
 * (`vi.mock` solo se eleva en el archivo del test).
 */
export function stubServerActionApi(): void {
  beforeEach(() => {
    vi.stubEnv('API_ORIGIN', location.origin);
    vi.stubEnv('PROXY_SECRET', 'secreto-de-prueba');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
}
