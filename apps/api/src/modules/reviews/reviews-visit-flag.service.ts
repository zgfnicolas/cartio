import type { VisitReviewFlagRepository } from './reviews-visit-flag.repository.ts';

// El admin tiene que distinguir la denuncia automática de una manual: la anulación de la
// visita es la evidencia fuerte contra la reseña (RN-25). ck_review_flags_reason_length
// limita el motivo a 500 caracteres y la anulación también admite 500, así que el texto
// final se recorta al máximo. El conteo es por puntos de código Unicode, como en PostgreSQL.
export const voidedVisitFlagPrefix = 'Visita anulada por el dueño: ';
const reasonMaxLength = 500;

export function createVisitReviewFlagService(repository: VisitReviewFlagRepository) {
  return {
    async flagVoidedVisitReview(visitId: string, ownerId: string, reason: string, at: Date) {
      const review = await repository.findReview(visitId);
      if (!review) return;
      const autoReason = [...`${voidedVisitFlagPrefix}${reason}`]
        .slice(0, reasonMaxLength)
        .join('');
      await repository.flagReview(review.id, ownerId, autoReason, at);
    },
  };
}

export type VisitReviewFlagService = ReturnType<typeof createVisitReviewFlagService>;
