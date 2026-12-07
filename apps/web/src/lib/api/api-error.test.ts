import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiErrorFromResponse } from './api-error';

const url = new URL('/api/v1/prueba', location.origin).href;

async function errorFor(response: Response) {
  server.use(http.get(url, () => response));
  return apiErrorFromResponse(await fetch(url));
}

describe('apiErrorFromResponse', () => {
  it('toma status, code y requestId del problem+json', async () => {
    const error = await errorFor(problem(409, 'merchant_slug_conflict', { requestId: 'req-1' }));

    expect(error).toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 'merchant_slug_conflict',
      requestId: 'req-1',
      message: 'No pudimos asignarle una dirección única al comercio. Probá de nuevo',
    });
  });

  it.each(['not_found', 'code_nuevo'])('no muestra el title de la API (%s)', async (code) => {
    const error = await errorFor(problem(404, code, { title: 'TypeError at repository.ts:12' }));

    expect(error.message).toBe('No encontramos lo que buscás');
  });

  it('un 502 con HTML da el genérico de 5xx', async () => {
    const error = await errorFor(HttpResponse.html('<h1>Bad Gateway</h1>', { status: 502 }));

    expect(error).toMatchObject({
      status: 502,
      code: 'http_error',
      requestId: undefined,
      message: 'Algo salió mal de nuestro lado. Probá de nuevo en un momento',
    });
  });

  it('un cuerpo vacío arma el error por status', async () => {
    const error = await errorFor(new HttpResponse(null, { status: 403 }));

    expect(error).toMatchObject({ status: 403, code: 'http_error' });
    expect(error.message).toBe('No tenés permiso para hacer esto');
  });

  it('un JSON que no es un problem+json no aporta su code', async () => {
    const error = await errorFor(HttpResponse.json({ code: 'not_found' }, { status: 500 }));

    expect(error.code).toBe('http_error');
  });
});
