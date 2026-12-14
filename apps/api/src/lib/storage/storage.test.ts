import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { ApiError } from '../../middlewares/problem.ts';
import { loadStorageConfig } from './storage-config.ts';
import { createImageStorage, isImagePath, MAX_IMAGE_BYTES } from './storage.ts';

const OWNER = '00000000-0000-4000-8000-000000000004';
const PHOTO = `reviews/${OWNER}/11111111-1111-4111-8111-111111111111.webp`;
const OTHER_PHOTO = `reviews/${OWNER}/22222222-2222-4222-8222-222222222222.webp`;
const config = {
  supabaseUrl: 'https://proyecto.supabase.example.test',
  serviceRoleKey: 'clave-de-servicio',
  bucket: 'images',
};

type Call = { method: string; url: string; body: string | undefined };

function fakeFetch(respond: (call: Call) => Response): { fetchImpl: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl: typeof fetch = (input, init) => {
    const call = {
      method: init?.method ?? 'GET',
      url: input instanceof Request ? input.url : input.toString(),
      body: typeof init?.body === 'string' ? init.body : undefined,
    };
    calls.push(call);
    return Promise.resolve(respond(call));
  };
  return { fetchImpl, calls };
}

const isApiError = (code: string) => (error: unknown) =>
  error instanceof ApiError && error.code === code;

const objectInfo = (size: number, contentType: string): Response =>
  Response.json({ id: '1', name: 'x', size, content_type: contentType });

const notFound = (): Response =>
  Response.json(
    { statusCode: '404', code: 'NoSuchKey', error: 'not_found', message: 'Object not found' },
    { status: 404 },
  );

const serverError = (): Response =>
  Response.json({ statusCode: '500', error: 'internal', message: 'boom' }, { status: 500 });

describe('createImageStorage', () => {
  it('rn17 firma la subida a una ruta que elige el servidor', async () => {
    const { fetchImpl, calls } = fakeFetch((call) =>
      Response.json({
        url: `/object/upload/sign/images/${call.url.split('/images/')[1]}?token=tok`,
      }),
    );
    const upload = await createImageStorage(config, { fetchImpl }).createSignedUpload({
      folder: 'reviews',
      ownerId: OWNER,
      contentType: 'image/webp',
    });

    assert.ok(isImagePath(upload.path));
    assert.ok(upload.path.startsWith(`reviews/${OWNER}/`));
    assert.equal(upload.token, 'tok');
    assert.ok(upload.uploadUrl.startsWith(config.supabaseUrl));
    assert.equal(calls[0]?.method, 'POST');
    assert.ok(calls[0]?.url.endsWith(`/storage/v1/object/upload/sign/images/${upload.path}`));
  });

  it('rn17 firma fotos de productos bajo el id de producto elegido por la ruta', async () => {
    const { fetchImpl } = fakeFetch((call) =>
      Response.json({
        url: `/object/upload/sign/images/${call.url.split('/images/')[1]}?token=tok`,
      }),
    );
    const upload = await createImageStorage(config, { fetchImpl }).createSignedUpload({
      folder: 'menu-items',
      ownerId: OWNER,
      contentType: 'image/png',
    });
    assert.ok(upload.path.startsWith(`menu-items/${OWNER}/`));
    assert.ok(isImagePath(upload.path));
  });

  it('rn17 rechaza un tipo que no sea JPG, PNG o WebP sin llamar a Supabase', async () => {
    const { fetchImpl, calls } = fakeFetch(() => Response.json({}));
    await assert.rejects(
      createImageStorage(config, { fetchImpl }).createSignedUpload({
        folder: 'avatars',
        ownerId: OWNER,
        contentType: 'image/gif',
      }),
      isApiError('unsupported_image_type'),
    );
    assert.equal(calls.length, 0);
  });

  it('rn17 firma rutas distintas de logo y portada y conserva el formato anterior', async () => {
    const { fetchImpl } = fakeFetch((call) =>
      Response.json({
        url: `/object/upload/sign/images/${call.url.split('/images/')[1]}?token=tok`,
      }),
    );
    const storage = createImageStorage(config, { fetchImpl });
    for (const imageKind of ['logo', 'cover'] as const) {
      const { path } = await storage.createSignedUpload({
        folder: 'merchants',
        ownerId: OWNER,
        imageKind,
        contentType: 'image/png',
      });
      assert.ok(isImagePath(path));
      assert.ok(path.startsWith(`merchants/${OWNER}/${imageKind}/`));
      assert.ok(storage.publicUrl(path).endsWith(path));
    }
    assert.ok(isImagePath(PHOTO.replace('reviews/', 'merchants/')));
    assert.equal(isImagePath(`avatars/${OWNER}/logo/${PHOTO.split('/').at(-1)}`), false);
  });

  it('no arma rutas con un ownerId que no sea un UUID ni llama a Supabase', async () => {
    const { fetchImpl, calls } = fakeFetch(() => Response.json({}));
    await assert.rejects(
      createImageStorage(config, { fetchImpl }).createSignedUpload({
        folder: 'avatars',
        ownerId: '../otro',
        contentType: 'image/png',
      }),
      /ownerId tiene que ser un UUID/,
    );
    assert.equal(calls.length, 0);
  });

  it('rn17 no lee, no borra ni publica rutas que no armó el servidor', async () => {
    const { fetchImpl, calls } = fakeFetch(() => Response.json([]));
    const storage = createImageStorage(config, { fetchImpl });
    const foreign = ['reviews/../avatars/x.png', 'otra-carpeta/a.png', `reviews/${OWNER}/a.gif`];
    for (const path of foreign) {
      await assert.rejects(storage.getUploadedObject(path), /no es de una imagen firmada/, path);
      await assert.rejects(storage.remove([PHOTO, path]), /no es de una imagen firmada/, path);
      assert.throws(() => storage.publicUrl(path), /no es de una imagen firmada/, path);
    }
    assert.equal(calls.length, 0);
  });

  it('rn17 devuelve el tamaño y el tipo de lo subido, o null si no existe', async () => {
    const { fetchImpl } = fakeFetch((call) =>
      call.url.includes(PHOTO) ? objectInfo(1234, 'image/webp') : notFound(),
    );
    const storage = createImageStorage(config, { fetchImpl });
    assert.deepEqual(await storage.getUploadedObject(PHOTO), {
      size: 1234,
      contentType: 'image/webp',
    });
    assert.equal(await storage.getUploadedObject(OTHER_PHOTO), null);
  });

  it('rn17 acepta una imagen subida de 2 MB o menos y de un tipo permitido', async () => {
    const { fetchImpl } = fakeFetch(() => objectInfo(MAX_IMAGE_BYTES, 'image/webp'));
    assert.deepEqual(await createImageStorage(config, { fetchImpl }).verifyUploadedImage(PHOTO), {
      size: MAX_IMAGE_BYTES,
      contentType: 'image/webp',
    });
  });

  it('rn17 rechaza y borra una imagen de más de 2 MB', async () => {
    const { fetchImpl, calls } = fakeFetch((call) =>
      call.method === 'DELETE' ? Response.json([]) : objectInfo(MAX_IMAGE_BYTES + 1, 'image/webp'),
    );
    await assert.rejects(
      createImageStorage(config, { fetchImpl }).verifyUploadedImage(PHOTO),
      isApiError('invalid_image'),
    );
    assert.deepEqual(JSON.parse(calls.find((c) => c.method === 'DELETE')?.body ?? '{}'), {
      prefixes: [PHOTO],
    });
  });

  it('rn17 rechaza y borra un archivo subido que no es JPG, PNG ni WebP', async () => {
    const { fetchImpl, calls } = fakeFetch((call) =>
      call.method === 'DELETE' ? Response.json([]) : objectInfo(100, 'text/html'),
    );
    await assert.rejects(
      createImageStorage(config, { fetchImpl }).verifyUploadedImage(PHOTO),
      isApiError('invalid_image'),
    );
    assert.ok(calls.some((call) => call.method === 'DELETE'));
  });

  it('rn17 rechaza una subida que no existe, sin intentar borrarla', async () => {
    const { fetchImpl, calls } = fakeFetch(() => notFound());
    await assert.rejects(
      createImageStorage(config, { fetchImpl }).verifyUploadedImage(PHOTO),
      isApiError('invalid_image'),
    );
    assert.ok(!calls.some((call) => call.method === 'DELETE'));
  });

  it('un error de Supabase se traduce en 503 storage_unavailable', async () => {
    const { fetchImpl } = fakeFetch(() => serverError());
    const storage = createImageStorage(config, { fetchImpl });
    await assert.rejects(
      storage.createSignedUpload({ folder: 'avatars', ownerId: OWNER, contentType: 'image/png' }),
      isApiError('storage_unavailable'),
    );
    await assert.rejects(storage.getUploadedObject(PHOTO), isApiError('storage_unavailable'));
    await assert.rejects(storage.remove([PHOTO]), isApiError('storage_unavailable'));
  });

  it('rn17 borra los archivos indicados y no llama a Supabase si no hay ninguno', async () => {
    const { fetchImpl, calls } = fakeFetch(() => Response.json([]));
    const storage = createImageStorage(config, { fetchImpl });
    await storage.remove([]);
    assert.equal(calls.length, 0);
    await storage.remove([PHOTO, OTHER_PHOTO]);
    assert.equal(calls[0]?.method, 'DELETE');
    assert.deepEqual(JSON.parse(calls[0]?.body ?? '{}'), { prefixes: [PHOTO, OTHER_PHOTO] });
  });

  it('arma la URL pública del objeto', () => {
    const storage = createImageStorage(config);
    assert.equal(
      storage.publicUrl(PHOTO),
      `${config.supabaseUrl}/storage/v1/object/public/images/${PHOTO}`,
    );
  });

  it('sin configuración responde 503 storage_not_configured', async () => {
    const storage = createImageStorage(null);
    await assert.rejects(
      storage.createSignedUpload({ folder: 'avatars', ownerId: OWNER, contentType: 'image/png' }),
      isApiError('storage_not_configured'),
    );
    await assert.rejects(storage.verifyUploadedImage(PHOTO), isApiError('storage_not_configured'));
    assert.throws(() => storage.publicUrl(PHOTO), isApiError('storage_not_configured'));
  });
});

describe('loadStorageConfig', () => {
  it('en desarrollo sin variables devuelve null', () => {
    assert.equal(loadStorageConfig({}), null);
  });

  it('en desarrollo con la clave pero sin la URL corta el arranque', () => {
    assert.throws(
      () => loadStorageConfig({ SUPABASE_SERVICE_ROLE_KEY: 'k' }),
      /- SUPABASE_URL: falta/,
    );
  });

  it('en producción exige la URL y la clave, sin mostrar sus valores', () => {
    assert.throws(
      () => loadStorageConfig({ NODE_ENV: 'production', SUPABASE_URL: 'http://visible.test' }),
      (error: Error) => {
        assert.match(error.message, /- SUPABASE_URL: tiene que ser una URL https/);
        assert.match(error.message, /- SUPABASE_SERVICE_ROLE_KEY: falta/);
        assert.ok(!error.message.includes('visible.test'));
        return true;
      },
    );
  });

  it('usa el bucket images por defecto y normaliza la URL', () => {
    assert.deepEqual(
      loadStorageConfig({
        SUPABASE_URL: 'https://p.example.test/',
        SUPABASE_SERVICE_ROLE_KEY: 'k',
      }),
      { supabaseUrl: 'https://p.example.test', serviceRoleKey: 'k', bucket: 'images' },
    );
  });
});
