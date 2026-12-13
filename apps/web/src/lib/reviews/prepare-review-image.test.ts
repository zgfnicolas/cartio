import { describe, expect, it, vi } from 'vitest';
import { createReviewImagePreparer } from './prepare-review-image';

function setup(blob = new Blob(['jpg'], { type: 'image/jpeg' })) {
  const image = { width: 2400, height: 1200, close: vi.fn() };
  const drawImage = vi.fn();
  const canvasSize = [0, 0];
  const prepare = createReviewImagePreparer({
    decode: vi.fn(() => Promise.resolve(image)),
    createCanvas: () => ({
      get width() {
        return canvasSize[0] ?? 0;
      },
      set width(value: number) {
        canvasSize[0] = value;
      },
      get height() {
        return canvasSize[1] ?? 0;
      },
      set height(value: number) {
        canvasSize[1] = value;
      },
      getContext: () => ({ imageSmoothingQuality: 'high' as ImageSmoothingQuality, drawImage }),
      toBlob: (callback: (value: Blob | null) => void) => callback(blob),
    }),
  });
  return { prepare, image, drawImage, size: () => canvasSize };
}

describe('prepareReviewImage', () => {
  it('conserva la proporción y reduce el lado mayor a 1280 px', async () => {
    const { prepare, image, drawImage, size } = setup();
    await expect(prepare(new Blob(['input'], { type: 'image/png' }))).resolves.toMatchObject({
      contentType: 'image/jpeg',
    });
    expect(size()).toEqual([1280, 640]);
    expect(drawImage).toHaveBeenCalledWith(image, 0, 0, 1280, 640);
    expect(image.close).toHaveBeenCalledOnce();
  });

  it('rechaza tipos no permitidos sin decodificarlos', async () => {
    const { prepare } = setup();
    await expect(prepare(new Blob(['input'], { type: 'image/gif' }))).rejects.toMatchObject({
      code: 'invalid_image',
    });
  });

  it('rechaza una imagen que sigue superando 2 MB después de codificar', async () => {
    const { prepare } = setup(
      new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: 'image/jpeg' }),
    );
    await expect(prepare(new Blob(['input'], { type: 'image/jpeg' }))).rejects.toMatchObject({
      code: 'invalid_image',
    });
  });
});
