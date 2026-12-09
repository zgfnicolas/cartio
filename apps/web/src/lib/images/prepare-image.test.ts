import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/api-error';

import {
  avatarImageOptions,
  createImagePreparer,
  imageLayout,
  maxImageBytes,
  type ImageCanvas,
} from './prepare-image';

type FakeImage = { width: number; height: number; close: () => void };

/**
 * Canvas de prueba: anota lo que se dibuja y codifica en el tipo pedido. Sin WebP, como Safari,
 * devuelve PNG cuando se le pide WebP.
 */
function createFakeCanvas({ webp = true, bytes = 1000 } = {}) {
  const drawImage = vi.fn();
  const requestedTypes: (string | undefined)[] = [];
  const canvas: ImageCanvas<FakeImage> = {
    width: 300,
    height: 150,
    getContext: () => ({ imageSmoothingQuality: 'low', drawImage }),
    toBlob(callback, type) {
      requestedTypes.push(type);
      const encoded = type === 'image/webp' && !webp ? 'image/png' : type;
      callback(new Blob([new Uint8Array(bytes)], { type: encoded ?? 'image/png' }));
    },
  };
  return { canvas, drawImage, requestedTypes };
}

function setup(image: { width: number; height: number }, canvasOptions = {}) {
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

describe('prepareImage (RN-17)', () => {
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

  it('acepta un resultado de 2 MB justos', async () => {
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

  it('libera la imagen decodificada, también cuando falla', async () => {
    const ok = setup({ width: 800, height: 600 });
    await ok.prepare(photo());
    expect(ok.fakeImage.close).toHaveBeenCalledOnce();

    const tooBig = setup({ width: 800, height: 600 }, { bytes: maxImageBytes + 1 });
    await tooBig.prepare(photo()).catch(() => undefined);
    expect(tooBig.fakeImage.close).toHaveBeenCalledOnce();
  });
});

describe('imageLayout', () => {
  it('sin recorte conserva la proporción y limita el lado más largo (fotos de reseñas, #62)', () => {
    expect(imageLayout(4000, 3000, { maxDimension: 1280, square: false })).toEqual({
      source: { x: 0, y: 0, width: 4000, height: 3000 },
      output: { width: 1280, height: 960 },
    });
    expect(imageLayout(800, 600, { maxDimension: 1280, square: false }).output).toEqual({
      width: 800,
      height: 600,
    });
  });

  it('el avatar es cuadrado de 512 px', () => {
    expect(avatarImageOptions).toEqual({ maxDimension: 512, square: true });
  });
});
