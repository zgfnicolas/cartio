import { and, eq, isNull, ne } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { reviews, reviewFlags } from '../../db/schema/index.ts';

export function createVisitReviewFlagRepository(tx: Pick<Db, 'select' | 'insert'>) {
  return {
    async findReview(visitId: string) {
      // El llamador bloqueó la visita. RN-10 impide que aparezca una reseña después de anularla.
      // Solo las publicadas y no borradas: una oculta ya tuvo su decisión (y con la visita
      // anulada no se puede restaurar) y una borrada no cambia con nada — denunciarlas es ruido.
      const [review] = await tx
        .select({ id: reviews.id })
        .from(reviews)
        .where(
          and(
            eq(reviews.visitId, visitId),
            eq(reviews.status, 'published'),
            isNull(reviews.deletedAt),
          ),
        );
      return review;
    },

    async flagReview(reviewId: string, ownerId: string, reason: string, at: Date) {
      await tx
        .insert(reviewFlags)
        .values({ reviewId, userId: ownerId, reason, createdAt: at })
        .onConflictDoUpdate({
          target: [reviewFlags.reviewId, reviewFlags.userId],
          set: { reason, status: 'open', resolvedBy: null, resolvedAt: null },
          // RN-25: la denuncia que sigue abierta se conserva con su motivo original.
          setWhere: ne(reviewFlags.status, 'open'),
        });
    },
  };
}

export type VisitReviewFlagRepository = ReturnType<typeof createVisitReviewFlagRepository>;
