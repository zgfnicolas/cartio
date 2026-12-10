import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/api-error';

import {
  createImagePreparer,
  maxImageBytes,
  prepareImage,
  type ImageCanvas,
} from './prepare-image';

type FakeImage = { width: number; height: number; close: () => void };

type CanvasOptions = {
  /** Sin WebP, como Safari: pedirlo devuelve PNG. */
  webp?: boolean;
  bytes?: number;
  /** El navegador no pudo codificar ese formato: `toBlob` devuelve `null`. */
  failTypes?: string[];
  noContext?: boolean;
};

/** Canvas de prueba: anota lo que se dibuja y codifica en el tipo pedido. */
function createFakeCanvas({
  webp = true,
  bytes = 1000,
  failTypes = [],
  noContext = false,
}: CanvasOptions = {}) {
  const drawImage = vi.fn();
  const requestedTypes: (string | undefined)[] = [];
  const canvas: ImageCanvas<FakeImage> = {
    width: 300,
    height: 150,
    getContext: () => (noContext ? null : { imageSmoothingQuality: 'low', drawImage }),
    toBlob(callback, type) {
      requestedTypes.push(type);
      if (type && failTypes.includes(type)) return callback(null);
      const encoded = type === 'image/webp' && !webp ? 'image/png' : type;
      callback(new Blob([new Uint8Array(bytes)], { type: encoded ?? 'image/png' }));
    },
  };
  return { canvas, drawImage, requestedTypes };
}

function setup(image: { width: number; height: number }, canvasOptions: CanvasOptions = {}) {
  const fakeImage: FakeImage = { ...image, close: vi.fn() };
  const decode = vi.fn(() => Promise.resolve(fakeImage));
  const fake = createFakeCanvas(canvasOptions);
  const prepare = createImagePreparer({ decode, createCanvas: () => fake.canvas });
  return { prepare, decode, fakeImage, ...fake };
}

const photo = (type = 'image/jpeg') => new File([new Uint8Array(10)], 'foto', { type });

async function expectInvalidImage(promise: Promise<unknown>) {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status: 400, code: 'invalid_image' });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// RN-17 cubre el tipo y el tamaño; el recorte y la escala salen del plan #74, decisión 4.
describe('prepareImage', () => {
  it.each(['image/gif', 'image/heic', 'application/pdf', ''])(
    'rn17 rechaza %j sin decodificarla',
    async (type) => {
      const { prepare, decode } = setup({ width: 800, height: 600 });
      await expectInvalidImage(prepare(photo(type)));
      expect(decode).not.toHaveBeenCalled();
    },
  );

  it('recorta al cuadrado centrado una imagen apaisada y la deja de 512 px', async () => {
    const { prepare, drawImage, canvas, fakeImage } = setup({ width: 4000, height: 3000 });

    await prepare(photo());

    expect(drawImage).toHaveBeenCalledExactlyOnceWith(
      fakeImage,
      500,
      0,
      3000,
      3000,
      0,
      0,
      512,
      512,
    );
    expect(canvas).toMatchObject({ width: 512, height: 512 });
  });

  it('con una diferencia impar entre los lados, el recorte redondea hacia abajo', async () => {
    const { prepare, drawImage, fakeImage } = setup({ width: 801, height: 600 });

    await prepare(photo());

    expect(drawImage).toHaveBeenCalledExactlyOnceWith(fakeImage, 100, 0, 600, 600, 0, 0, 512, 512);
  });

  it.each(['image/jpeg', 'image/png', 'image/webp'])('rn17 acepta %s', async (type) => {
    const { prepare, decode } = setup({ width: 800, height: 600 });

    await prepare(photo(type));

    expect(decode).toHaveBeenCalledOnce();
  });

  it('recorta al cuadrado centrado una imagen vertical', async () => {
    const { prepare, drawImage, fakeImage } = setup({ width: 3000, height: 4000 });

    await prepare(photo());

    expect(drawImage).toHaveBeenCalledExactlyOnceWith(
      fakeImage,
      0,
      500,
      3000,
      3000,
      0,
      0,
      512,
      512,
    );
  });

  it('no agranda una imagen más chica que 512 px', async () => {
    const { prepare, drawImage, fakeImage } = setup({ width: 300, height: 200 });

    await prepare(photo());

    expect(drawImage).toHaveBeenCalledExactlyOnceWith(fakeImage, 50, 0, 200, 200, 0, 0, 200, 200);
  });

  it('codifica en WebP cuando el navegador puede', async () => {
    const { prepare, requestedTypes } = setup({ width: 800, height: 600 });

    const { blob, contentType } = await prepare(photo('image/png'));

    expect(contentType).toBe('image/webp');
    expect(blob.type).toBe('image/webp');
    expect(requestedTypes).toEqual(['image/webp']);
  });

  it('pasa a JPEG cuando el navegador devuelve PNG en lugar de WebP (Safari)', async () => {
    const { prepare, requestedTypes } = setup({ width: 800, height: 600 }, { webp: false });

    const { blob, contentType } = await prepare(photo());

    expect(contentType).toBe('image/jpeg');
    expect(blob.type).toBe('image/jpeg');
    expect(requestedTypes).toEqual(['image/webp', 'image/jpeg']);
  });

  it('rn17 rechaza el resultado si pasa los 2 MB', async () => {
    const { prepare } = setup({ width: 800, height: 600 }, { bytes: maxImageBytes + 1 });
    await expectInvalidImage(prepare(photo()));
  });

  it('rn17 acepta un resultado de 2 MB justos', async () => {
    const { prepare } = setup({ width: 800, height: 600 }, { bytes: maxImageBytes });
    await expect(prepare(photo())).resolves.toMatchObject({ contentType: 'image/webp' });
  });

  it('una imagen que no se puede decodificar es invalid_image', async () => {
    const prepare = createImagePreparer<FakeImage>({
      decode: () => Promise.reject(new DOMException('roto', 'InvalidStateError')),
      createCanvas: () => createFakeCanvas().canvas,
    });
    await expectInvalidImage(prepare(photo()));
  });

  it('una imagen de 0 px es invalid_image y se libera', async () => {
    const { prepare, fakeImage } = setup({ width: 0, height: 600 });
    await expectInvalidImage(prepare(photo()));
    expect(fakeImage.close).toHaveBeenCalledOnce();
  });

  it('sin contexto 2D es invalid_image', async () => {
    const { prepare } = setup({ width: 800, height: 600 }, { noContext: true });
    await expectInvalidImage(prepare(photo()));
  });

  it('si el navegador no puede codificar ni WebP ni JPEG es invalid_image', async () => {
    const { prepare, requestedTypes } = setup(
      { width: 800, height: 600 },
      { failTypes: ['image/webp', 'image/jpeg'] },
    );
    await expectInvalidImage(prepare(photo()));
    expect(requestedTypes).toEqual(['image/webp', 'image/jpeg']);
  });

  it('si falla WebP pero JPEG sale, usa JPEG', async () => {
    const { prepare } = setup({ width: 800, height: 600 }, { failTypes: ['image/webp'] });
    await expect(prepare(photo())).resolves.toMatchObject({ contentType: 'image/jpeg' });
  });

  it('libera la imagen decodificada, también cuando falla', async () => {
    const ok = setup({ width: 800, height: 600 });
    await ok.prepare(photo());
    expect(ok.fakeImage.close).toHaveBeenCalledOnce();

    // Una falla dentro del `try` (sin contexto 2D), para que importe el `finally`.
    const failing = setup({ width: 800, height: 600 }, { noContext: true });
    await expectInvalidImage(failing.prepare(photo()));
    expect(failing.fakeImage.close).toHaveBeenCalledOnce();
  });
});

describe('prepareImage en el navegador', () => {
  it('decodifica con la orientación de la cámara (from-image), para que la foto vertical no quede acostada', async () => {
    const createImageBitmap = vi.fn(() =>
      Promise.resolve({ width: 800, height: 600, close: vi.fn() }),
    );
    vi.stubGlobal('createImageBitmap', createImageBitmap);
    // jsdom no dibuja: sin contexto 2D, el resultado es invalid_image. Acá solo importa la decodificación.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const file = photo();

    await expectInvalidImage(prepareImage(file));

    expect(createImageBitmap).toHaveBeenCalledExactlyOnceWith(file, {
      imageOrientation: 'from-image',
    });
  });
});
