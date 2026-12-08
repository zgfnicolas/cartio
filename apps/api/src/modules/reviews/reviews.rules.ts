// Reglas puras del módulo de reseñas (RN-12): sin I/O ni reloj implícito.

export const REVIEW_WINDOW_DAYS = 7;
export const REVIEW_WINDOW_MS = REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;

// RN-12: una visita se puede reseñar durante las 7 × 24 h siguientes a su registro.
export function isWithinReviewWindow(visitCreatedAt: Date, now: Date): boolean {
  const elapsedMs = now.getTime() - visitCreatedAt.getTime();
  return elapsedMs >= 0 && elapsedMs <= REVIEW_WINDOW_MS;
}

export const REVIEW_EDIT_WINDOW_MS = 48 * 60 * 60 * 1000;

// RN-13: el autor edita su reseña durante las 48 h siguientes a publicarla, si no está oculta
// ni borrada. Agregar o quitar fotos también es editarla (RN-17).
export function isReviewEditable(
  review: { status: 'published' | 'hidden'; deletedAt: Date | null; createdAt: Date },
  now: Date,
): boolean {
  if (review.status !== 'published' || review.deletedAt !== null) return false;
  const elapsedMs = now.getTime() - review.createdAt.getTime();
  return elapsedMs >= 0 && elapsedMs <= REVIEW_EDIT_WINDOW_MS;
}
