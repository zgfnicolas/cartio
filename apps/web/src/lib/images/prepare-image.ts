'use client';

// El celular reduce la imagen antes de subirla (plan #74, decisión 4): decodifica respetando
// la orientación de la cámara, recorta al cuadrado centrado en un canvas y la vuelve a codificar en
// WebP, o en JPEG si el navegador no codifica WebP (Safari). Así sube poco y nunca pasa los 2 MB.
// Es solo para la foto de perfil: las fotos de reseñas (#62) sumarán su propio ajuste, sin recorte.
// De RN-17 toma solo lo que comparten las dos: JPG, PNG o WebP y 2 MB como máximo.

import { imageContentTypeSchema, type ImageContentType } from '@cartio/shared';

import { ApiError } from '@/lib/api/api-error';

/** RN-17: lo mismo que limitan el bucket y la API. */
export const maxImageBytes = 2 * 1024 * 1024;

const encodeQuality = 0.85;

/** Foto de perfil: cuadrada de 512 px como máximo; un avatar no necesita más. */
const avatarSize = 512;

export type PreparedImage = { blob: Blob; contentType: ImageContentType };

type DecodedImage = { readonly width: number; readonly height: number; close(): void };

/** Lo que se usa del canvas: en los tests es un doble, porque jsdom no dibuja. */
export type ImageCanvas<Image> = {
  width: number;
  height: number;
  getContext(contextId: '2d'): {
    imageSmoothingQuality: ImageSmoothingQuality;
    drawImage(
      image: Image,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
    ): void;
  } | null;
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
};

export type PrepareImageDeps<Image extends DecodedImage> = {
  decode: (file: Blob) => Promise<Image>;
  createCanvas: () => ImageCanvas<Image>;
};

const browserDeps: PrepareImageDeps<ImageBitmap> = {
  // `from-image` aplica la orientación EXIF: la foto vertical del celular no queda acostada.
  decode: (file) => createImageBitmap(file, { imageOrientation: 'from-image' }),
  createCanvas: () => document.createElement('canvas'),
};

/** El mismo error que da la API para una imagen que no sirve, sin ir a la red. */
const invalidImage = (): ApiError => new ApiError(400, 'invalid_image');

/** Qué parte de la imagen se toma (el cuadrado centrado) y de qué lado queda. */
function squareCrop(width: number, height: number) {
  const side = Math.min(width, height);
  return {
    x: Math.floor((width - side) / 2),
    y: Math.floor((height - side) / 2),
    side,
    // Una imagen más chica que el máximo no se agranda.
    output: Math.min(side, avatarSize),
  };
}

function encode<Image>(canvas: ImageCanvas<Image>, type: ImageContentType): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, encodeQuality);
  });
}

export type PrepareImage = (file: Blob) => Promise<PreparedImage>;

/**
 * Arma `prepareImage` con su decodificador y su canvas; los tests pasan dobles. La función rechaza
 * con `ApiError` `invalid_image` si el tipo no es JPG, PNG o WebP (sin decodificarla), si no se
 * puede decodificar o si el resultado pasa los 2 MB.
 */
export function createImagePreparer<Image extends DecodedImage>(
  deps: PrepareImageDeps<Image>,
): PrepareImage {
  return async function prepare(file) {
    if (!imageContentTypeSchema.safeParse(file.type).success) throw invalidImage();

    let image: Image;
    try {
      image = await deps.decode(file);
    } catch {
      throw invalidImage();
    }

    let blob: Blob | null;
    try {
      const crop = squareCrop(image.width, image.height);
      if (crop.side === 0) throw invalidImage();
      const canvas = deps.createCanvas();
      canvas.width = crop.output;
      canvas.height = crop.output;
      const context = canvas.getContext('2d');
      if (!context) throw invalidImage();
      context.imageSmoothingQuality = 'high';
      context.drawImage(
        image,
        crop.x,
        crop.y,
        crop.side,
        crop.side,
        0,
        0,
        crop.output,
        crop.output,
      );
      // Un navegador que no codifica WebP devuelve PNG (más pesado): se reintenta en JPEG.
      blob = await encode(canvas, 'image/webp');
      if (blob?.type !== 'image/webp') blob = await encode(canvas, 'image/jpeg');
    } finally {
      image.close();
    }

    const contentType = imageContentTypeSchema.safeParse(blob?.type);
    if (!blob || !contentType.success || blob.size > maxImageBytes) throw invalidImage();
    return { blob, contentType: contentType.data };
  };
}

/** La imagen lista para subir, con el decodificador y el canvas del navegador. */
export const prepareImage: PrepareImage = createImagePreparer(browserDeps);
