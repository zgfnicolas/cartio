// Reglas puras del módulo de reseñas (RN-12): sin I/O ni reloj implícito.

export const REVIEW_WINDOW_DAYS = 7;
export const REVIEW_WINDOW_MS = REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;

// RN-12: una visita se puede reseñar durante las 7 × 24 h siguientes a su registro.
export function isWithinReviewWindow(visitCreatedAt: Date, now: Date): boolean {
  const elapsedMs = now.getTime() - visitCreatedAt.getTime();
  return elapsedMs >= 0 && elapsedMs <= REVIEW_WINDOW_MS;
}
