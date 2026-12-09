import { photoUploadResponseSchema } from '@cartio/shared';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/api-error';
import { currentUserQueryKey } from '@/lib/auth/use-current-user';
import type { PrepareImage } from '@/lib/images/prepare-image';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { useProfilePhoto } from './use-profile-photo';

const userId = '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b';
const objectPath = `avatars/${userId}/7d1e2c3b-4a5f-4e6d-8c7b-9a0f1e2d3c4b.webp`;
const storagePath = `/storage/v1/object/upload/sign/${objectPath}`;
const signedUpload = photoUploadResponseSchema.parse({
  path: objectPath,
  uploadUrl: `https://storage.test${storagePath}?token=firmado`,
  token: 'firmado',
});
const photoUrl = `https://storage.test/storage/v1/object/public/imagenes/${objectPath}`;

const original = buildProfile({ photoUrl: null });
const withPhoto = buildProfile({ photoUrl });

/** `prepareImage` falso: jsdom no tiene canvas. Devuelve siempre un WebP chico. */
const preparedBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/webp' });
const fakePrepareImage = vi.fn<PrepareImage>(() =>
  Promise.resolve({ blob: preparedBlob, contentType: 'image/webp' }),
);

// El doble es compartido por el archivo: se limpia para que ningún test vea las llamadas de otro.
beforeEach(() => {
  fakePrepareImage.mockClear();
});

const file = () => new File([new Uint8Array(10)], 'foto.jpg', { type: 'image/jpeg' });

function setup(prepareImage: PrepareImage = fakePrepareImage) {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.queryClient.setQueryData(currentUserQueryKey, original);
  const { result } = renderHook(() => useProfilePhoto({ prepareImage }), {
    wrapper: sessionWrapper(tab),
  });
  return { tab, result };
}

/** Los tres pasos, cada uno con la respuesta dada; anota el orden y lo que recibió cada uno. */
function serveUpload({
  uploadUrl = () => HttpResponse.json(signedUpload, { status: 201 }),
  storage = () => HttpResponse.json({ Key: `imagenes/${objectPath}` }),
  confirm = () => HttpResponse.json(withPhoto),
}: {
  uploadUrl?: () => Response;
  storage?: () => Response;
  confirm?: () => Response;
} = {}) {
  const steps: string[] = [];
  const bodies: Record<string, unknown> = {};
  const handlers = {
    uploadUrl: vi.fn(async ({ request }: { request: Request }) => {
      steps.push('upload-url');
      bodies.uploadUrl = await request.json();
      return uploadUrl();
    }),
    storage: vi.fn(async ({ request }: { request: Request }) => {
      steps.push('storage');
      bodies.storage = {
        contentType: request.headers.get('Content-Type'),
        authorization: request.headers.get('Authorization'),
        size: (await request.arrayBuffer()).byteLength,
      };
      return storage();
    }),
    confirm: vi.fn(async ({ request }: { request: Request }) => {
      steps.push('confirm');
      bodies.confirm = await request.json();
      return confirm();
    }),
  };
  server.use(
    http.post(apiUrl('/me/photo/upload-url'), handlers.uploadUrl),
    http.put(`https://storage.test${storagePath}`, handlers.storage),
    http.put(apiUrl('/me/photo'), handlers.confirm),
  );
  return { steps, bodies, handlers };
}

async function uploadRejection(result: ReturnType<typeof setup>['result']): Promise<unknown> {
  let error: unknown;
  await act(async () => {
    error = await result.current.upload.mutateAsync(file()).then(
      () => new Error('Se esperaba un error'),
      (caught: unknown) => caught,
    );
  });
  return error;
}

describe('useProfilePhoto: subir', () => {
  it('recorre los tres pasos en orden y deja la foto nueva en la caché', async () => {
    const { steps, bodies } = serveUpload();
    const { tab, result } = setup();

    await act(() => result.current.upload.mutateAsync(file()));

    expect(steps).toEqual(['upload-url', 'storage', 'confirm']);
    expect(bodies).toEqual({
      uploadUrl: { contentType: 'image/webp' },
      storage: { contentType: 'image/webp', authorization: null, size: 3 },
      confirm: { path: objectPath },
    });
    expect(fakePrepareImage).toHaveBeenCalledExactlyOnceWith(expect.any(File));
    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual(withPhoto);
  });

  it('rnf08 con el cupo agotado (429) no llega a Storage', async () => {
    const { handlers } = serveUpload({ uploadUrl: () => problem(429, 'rate_limited') });
    const { tab, result } = setup();

    const error = await uploadRejection(result);

    expect(error).toMatchObject({ status: 429, code: 'rate_limited' });
    expect(handlers.storage).not.toHaveBeenCalled();
    expect(handlers.confirm).not.toHaveBeenCalled();
    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual(original);
  });

  it('rnf08 si falla la subida a Storage no confirma ni reintenta, porque el cupo ya se cobró', async () => {
    const { handlers } = serveUpload({
      storage: () => HttpResponse.json({ error: 'x' }, { status: 500 }),
    });
    const { result } = setup();

    const error = await uploadRejection(result);

    expect(error).toMatchObject({ code: 'storage_unavailable' });
    expect(handlers.uploadUrl).toHaveBeenCalledOnce();
    expect(handlers.storage).toHaveBeenCalledOnce();
    expect(handlers.confirm).not.toHaveBeenCalled();
  });

  it('rn17 si la API rechaza lo subido (invalid_image) la caché queda como estaba', async () => {
    serveUpload({ confirm: () => problem(400, 'invalid_image') });
    const { tab, result } = setup();

    const error = await uploadRejection(result);

    expect(error).toMatchObject({ status: 400, code: 'invalid_image' });
    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual(original);
  });

  it('rn17 una imagen que no sirve se rechaza sin ir a la red', async () => {
    // Sin handlers: si saliera un pedido, el test falla.
    const rejectImage = vi.fn<PrepareImage>(() =>
      Promise.reject(new ApiError(400, 'invalid_image')),
    );
    const { result } = setup(rejectImage);

    const error = await uploadRejection(result);

    expect(error).toMatchObject({ code: 'invalid_image' });
  });
});

describe('useProfilePhoto: quitar', () => {
  it('con 204 deja el perfil sin foto en la caché', async () => {
    const remove = vi.fn(({ request }: { request: Request }) => {
      expect(request.headers.get('Authorization')).toBe('Bearer token-actual');
      return new HttpResponse(null, { status: 204 });
    });
    server.use(http.delete(apiUrl('/me/photo'), remove));
    const tab = createTab();
    tab.session.setAccessToken('token-actual');
    tab.queryClient.setQueryData(currentUserQueryKey, withPhoto);
    const { result } = renderHook(() => useProfilePhoto({ prepareImage: fakePrepareImage }), {
      wrapper: sessionWrapper(tab),
    });

    await act(() => result.current.remove.mutateAsync());

    expect(remove).toHaveBeenCalledOnce();
    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual({
      ...withPhoto,
      photoUrl: null,
    });
  });

  it('con un error deja la foto', async () => {
    server.use(http.delete(apiUrl('/me/photo'), () => problem(503, 'storage_unavailable')));
    const tab = createTab();
    tab.session.setAccessToken('token-actual');
    tab.queryClient.setQueryData(currentUserQueryKey, withPhoto);
    const { result } = renderHook(() => useProfilePhoto({ prepareImage: fakePrepareImage }), {
      wrapper: sessionWrapper(tab),
    });

    await act(async () => {
      await expect(result.current.remove.mutateAsync()).rejects.toMatchObject({
        code: 'storage_unavailable',
      });
    });

    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual(withPhoto);
  });
});
