'use client';

// El celular reduce la imagen antes de subirla (RN-17; plan #74, decisión 4): decodifica respetando
// la orientación de la cámara, recorta o escala en un canvas y la vuelve a codificar en WebP, o en
// JPEG si el navegador no codifica WebP (Safari). Así sube poco y nunca pasa los 2 MB.

import { imageContentTypeSchema, type ImageContentType } from '@cartio/shared';

import { ApiError } from '@/lib/api/api-error';

/** RN-17: lo mismo que limitan el bucket y la API. */
export const maxImageBytes = 2 * 1024 * 1024;

const encodeQuality = 0.85;

export type PrepareImageOptions = {
  /** Lado más largo del resultado, en px. Una imagen más chica no se agranda. */
  maxDimension: number;
  /** Recorta al cuadrado centrado (avatares) o conserva la proporción (fotos de reseñas, #62). */
  square: boolean;
};

/** Foto de perfil: cuadrada de 512 px; un avatar no necesita más. */
export const avatarImageOptions: PrepareImageOptions = { maxDimension: 512, square: true };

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

type Area = { x: number; y: number; width: number; height: number };

/** Qué parte de la imagen se toma y de qué tamaño queda. */
export function imageLayout(
  width: number,
  height: number,
  { maxDimension, square }: PrepareImageOptions,
): { source: Area; output: { width: number; height: number } } {
  if (square) {
    const side = Math.min(width, height);
    const output = Math.min(side, maxDimension);
    return {
      source: {
        x: Math.floor((width - side) / 2),
        y: Math.floor((height - side) / 2),
        width: side,
        height: side,
      },
      output: { width: output, height: output },
    };
  }
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    source: { x: 0, y: 0, width, height },
    output: {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
    },
  };
}

function encode<Image>(canvas: ImageCanvas<Image>, type: ImageContentType): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, encodeQuality);
  });
}

export type PrepareImage = (file: Blob, options?: PrepareImageOptions) => Promise<PreparedImage>;

/**
 * Arma `prepareImage` con su decodificador y su canvas; los tests pasan dobles. La función rechaza
 * con `ApiError` `invalid_image` si el tipo no es JPG, PNG o WebP (sin decodificarla), si no se
 * puede decodificar o si el resultado pasa los 2 MB.
 */
export function createImagePreparer<Image extends DecodedImage>(
  deps: PrepareImageDeps<Image>,
): PrepareImage {
  return async function prepare(file, options = avatarImageOptions) {
    if (!imageContentTypeSchema.safeParse(file.type).success) throw invalidImage();

    let image: Image;
    try {
      image = await deps.decode(file);
    } catch {
      throw invalidImage();
    }

    let blob: Blob | null;
    try {
      const { source, output } = imageLayout(image.width, image.height, options);
      if (source.width === 0 || source.height === 0) throw invalidImage();
      const canvas = deps.createCanvas();
      canvas.width = output.width;
      canvas.height = output.height;
      const context = canvas.getContext('2d');
      if (!context) throw invalidImage();
      context.imageSmoothingQuality = 'high';
      context.drawImage(
        image,
        source.x,
        source.y,
        source.width,
        source.height,
        0,
        0,
        output.width,
        output.height,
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
