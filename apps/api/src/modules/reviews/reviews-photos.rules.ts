// RN-17: reglas puras de las fotos de reseñas, sin I/O.
import { isImagePath } from '../../lib/storage/storage.ts';

export const MAX_REVIEW_PHOTOS = 3;

// El primer lugar libre entre 0 y 2: si se quita la foto del medio, la próxima ocupa su lugar.
// Sin lugar libre devuelve undefined.
export function nextPhotoSlot(usedSlots: readonly number[]): number | undefined {
  const used = new Set(usedSlots);
  for (let slot = 0; slot < MAX_REVIEW_PHOTOS; slot += 1) if (!used.has(slot)) return slot;
  return undefined;
}

// Solo una ruta con la forma que firma la API y dentro de la carpeta de esta reseña.
export function isOwnReviewPhotoPath(path: string, reviewId: string): boolean {
  return isImagePath(path) && path.startsWith(`reviews/${reviewId}/`);
}
