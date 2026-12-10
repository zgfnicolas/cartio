import { createImagePreparer, type PrepareImage } from '../src/lib/images/prepare-image';

/**
 * `prepareImage` de las pantallas, con un decodificador y un canvas falsos (jsdom no dibuja). El
 * control del tipo es el real: un GIF se rechaza igual que en el navegador.
 */
export const fakePrepareImage: PrepareImage = createImagePreparer({
  decode: () => Promise.resolve({ width: 800, height: 600, close: () => undefined }),
  createCanvas: () => ({
    width: 0,
    height: 0,
    getContext: () => ({ imageSmoothingQuality: 'low', drawImage: () => undefined }),
    toBlob: (callback, type) => callback(new Blob([new Uint8Array(100)], { type: type ?? '' })),
  }),
});

/** Un archivo elegido en el selector. */
export const imageFile = (type = 'image/jpeg', name = 'foto.jpg') =>
  new File([new Uint8Array(10)], name, { type });
