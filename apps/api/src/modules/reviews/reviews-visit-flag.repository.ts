import { eq, ne } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { reviews, reviewFlags } from '../../db/schema/index.ts';

export function createVisitReviewFlagRepository(tx: Pick<Db, 'select' | 'insert'>) {
  return {
    async findReview(visitId: string) {
      // El llamador bloqueó la visita. RN-10 impide que aparezca una reseña después de anularla.
      const [review] = await tx
        .select({ id: reviews.id })
        .from(reviews)
        .where(eq(reviews.visitId, visitId));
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
