import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';

import { server } from './msw-server';

// Un pedido sin handler falla el test: ningún test sale a la red por accidente. `onUnhandledFrame:
// 'error'` solo lo anuncia y hace fallar el `fetch` como un error de red, que el código puede
// atrapar (un refresh fallido, por ejemplo). Por eso además se anotan y se falla en `afterEach`.
const unhandledRequests: string[] = [];

// Con todos los archivos en paralelo, una pantalla puede tardar más del segundo que `findBy` y
// `waitFor` esperan por defecto. Solo cambia cuánto se espera antes de dar un test por fallido.
configure({ asyncUtilTimeout: 5_000 });

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
  server.events.on('request:unhandled', ({ request }) => {
    // Con el test que estaba corriendo: un pedido tardío puede llegar en el test siguiente.
    const test = expect.getState().currentTestName ?? 'fuera de un test';
    unhandledRequests.push(`${request.method} ${new URL(request.url).pathname} (en "${test}")`);
  });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  const requests = unhandledRequests.splice(0);
  if (requests.length > 0) {
    throw new Error(`Pedidos sin handler de MSW: ${requests.join(', ')}`);
  }
});
afterAll(() => server.close());
