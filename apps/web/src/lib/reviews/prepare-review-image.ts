'use client';

import { imageContentTypeSchema, type ImageContentType } from '@cartio/shared';
import { ApiError } from '@/lib/api/api-error';

const maxBytes = 2 * 1024 * 1024;
const maxSide = 1280;
type DecodedImage = { width: number; height: number; close(): void };
type ReviewCanvas = {
  width: number;
  height: number;
  getContext(type: '2d'): {
    imageSmoothingQuality: ImageSmoothingQuality;
    drawImage(image: DecodedImage, x: number, y: number, width: number, height: number): void;
  } | null;
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
};
export type PrepareReviewImage = (
  file: Blob,
) => Promise<{ blob: Blob; contentType: ImageContentType }>;

function encode(canvas: ReviewCanvas, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

export function createReviewImagePreparer(deps: {
  decode: (file: Blob) => Promise<DecodedImage>;
  createCanvas: () => ReviewCanvas;
}): PrepareReviewImage {
  return async (file) => {
    if (!imageContentTypeSchema.safeParse(file.type).success)
      throw new ApiError(400, 'invalid_image');
    let image: DecodedImage;
    try {
      image = await deps.decode(file);
    } catch {
      throw new ApiError(400, 'invalid_image');
    }
    try {
      if (!image.width || !image.height) throw new ApiError(400, 'invalid_image');
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const canvas = deps.createCanvas();
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new ApiError(400, 'invalid_image');
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, width, height);
      for (const type of ['image/webp', 'image/jpeg']) {
        for (const quality of [0.86, 0.72, 0.58]) {
          const blob = await encode(canvas, type, quality);
          const parsed = imageContentTypeSchema.safeParse(blob?.type);
          if (blob && parsed.success && blob.size <= maxBytes)
            return { blob, contentType: parsed.data };
        }
      }
      throw new ApiError(400, 'invalid_image');
    } finally {
      image.close();
    }
  };
}

export const prepareReviewImage: PrepareReviewImage = createReviewImagePreparer({
  decode: (file) => createImageBitmap(file, { imageOrientation: 'from-image' }),
  createCanvas: () => document.createElement('canvas'),
});
