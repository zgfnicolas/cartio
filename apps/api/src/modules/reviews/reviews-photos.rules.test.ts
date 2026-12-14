import { describe, expect, it } from 'vitest';
import { isOwnReviewPhotoPath, nextPhotoSlot } from './reviews-photos.rules.ts';

const reviewId = '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f';
const otherReviewId = '0b8f9d1e-2c3a-4b5d-8e6f-7a8b9c0d1e2f';

describe('reglas de las fotos de reseñas', () => {
  it('rn17 toma el primer lugar libre entre 0 y 2 y no hay lugar con 3 fotos', () => {
    expect(nextPhotoSlot([])).toBe(0);
    expect(nextPhotoSlot([0])).toBe(1);
    expect(nextPhotoSlot([0, 2])).toBe(1);
    expect(nextPhotoSlot([1, 2])).toBe(0);
    expect(nextPhotoSlot([0, 1, 2])).toBeUndefined();
  });

  it('rn17 solo acepta rutas firmadas de la carpeta de esta reseña', () => {
    const own = `reviews/${reviewId}/1a2b3c4d-1b2a-4c3d-9e8f-0a1b2c3d4e5f.jpg`;
    expect(isOwnReviewPhotoPath(own, reviewId)).toBe(true);
    for (const path of [
      `reviews/${otherReviewId}/1a2b3c4d-1b2a-4c3d-9e8f-0a1b2c3d4e5f.jpg`,
      `avatars/${reviewId}/1a2b3c4d-1b2a-4c3d-9e8f-0a1b2c3d4e5f.jpg`,
      `reviews/${reviewId}/../x.jpg`,
      `reviews/${reviewId}/foto.jpg`,
      `reviews/${reviewId}/1a2b3c4d-1b2a-4c3d-9e8f-0a1b2c3d4e5f.gif`,
      `https://evil.example/reviews/${reviewId}/1a2b3c4d-1b2a-4c3d-9e8f-0a1b2c3d4e5f.jpg`,
    ])
      expect(isOwnReviewPhotoPath(path, reviewId), path).toBe(false);
  });
});
