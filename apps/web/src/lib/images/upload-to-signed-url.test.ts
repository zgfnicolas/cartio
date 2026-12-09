import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/api-error';

import { server } from '../../../test/msw-server';
import { createSignedUploader } from './upload-to-signed-url';

// Un origen falso: Storage es otro sitio, nunca el de la web.
const signedPath = '/storage/v1/object/upload/sign/avatars/a/b.webp';
const uploadUrl = `https://storage.test${signedPath}?token=firmado`;

const upload = () => ({
  uploadUrl,
  blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' }),
  contentType: 'image/webp' as const,
});

/** Sube con el `fetch` real (que intercepta MSW) y anota con qué opciones se llamó. */
function setup() {
  const fetchSpy = vi.fn<typeof fetch>((input, init) => fetch(input, init));
  return { fetchSpy, uploadToSignedUrl: createSignedUploader(fetchSpy) };
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('Se esperaba un error');
    },
    (error: unknown) => error,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('uploadToSignedUrl', () => {
  it('hace PUT a la URL firmada tal cual, con el Content-Type de la imagen y sin credenciales', async () => {
    let received: { url: string; headers: Headers; body: ArrayBuffer } | undefined;
    server.use(
      http.put(`https://storage.test${signedPath}`, async ({ request }) => {
        received = {
          url: request.url,
          headers: request.headers,
          body: await request.arrayBuffer(),
        };
        return HttpResponse.json({ Key: 'imagenes/avatars/a/b.webp' });
      }),
    );
    const { fetchSpy, uploadToSignedUrl } = setup();

    await uploadToSignedUrl(upload());

    expect(received?.url).toBe(uploadUrl);
    expect(received?.headers.get('Content-Type')).toBe('image/webp');
    expect(received?.headers.get('x-upsert')).toBe('false');
    expect(received?.headers.get('Authorization')).toBeNull();
    expect(new Uint8Array(received?.body ?? new ArrayBuffer(0))).toEqual(new Uint8Array([1, 2, 3]));
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({
      method: 'PUT',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });

  it.each([400, 403, 413, 500, 503])(
    'un %i de Storage es storage_unavailable, sin reintentar',
    async (status) => {
      const handler = vi.fn(() => HttpResponse.json({ error: 'x' }, { status }));
      server.use(http.put(`https://storage.test${signedPath}`, handler));
      const { uploadToSignedUrl } = setup();

      const error = await rejectionOf(uploadToSignedUrl(upload()));

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status, code: 'storage_unavailable' });
      expect(handler).toHaveBeenCalledOnce();
    },
  );

  it('un error de red es storage_unavailable', async () => {
    server.use(http.put(`https://storage.test${signedPath}`, () => HttpResponse.error()));
    const { uploadToSignedUrl } = setup();

    const error = await rejectionOf(uploadToSignedUrl(upload()));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'storage_unavailable' });
  });

  it('si se cancela, rechaza con la cancelación y no con un error de Storage', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>(() => {
      controller.abort();
      return Promise.reject(new DOMException('cancelado', 'AbortError'));
    });
    const uploadToSignedUrl = createSignedUploader(fetchImpl);

    const error = await rejectionOf(uploadToSignedUrl(upload(), { signal: controller.signal }));

    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ name: 'AbortError' });
  });

  it.each([
    ['http fuera de desarrollo', 'http://storage.test/sign?token=x'],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/plain,hola'],
    ['una URL inválida', 'no es una url'],
  ])('rechaza %s sin salir a la red', async (_case, uploadUrl) => {
    vi.stubEnv('NODE_ENV', 'production');
    const fetchImpl = vi.fn<typeof fetch>();
    const uploadToSignedUrl = createSignedUploader(fetchImpl);

    const error = await rejectionOf(uploadToSignedUrl({ ...upload(), uploadUrl }));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'storage_unavailable' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('en desarrollo acepta http, para un Storage local', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response(null, { status: 200 })),
    );
    const uploadToSignedUrl = createSignedUploader(fetchImpl);

    await uploadToSignedUrl({ ...upload(), uploadUrl: 'http://127.0.0.1:54321/sign?token=x' });

    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
