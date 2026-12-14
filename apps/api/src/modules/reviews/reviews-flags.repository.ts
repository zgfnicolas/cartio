import { and, eq, gte, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { reviewFlags, reviews, users } from '../../db/schema/index.ts';

export class DuplicateReviewFlagError extends Error {}

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];

function pgError(error: unknown): { code?: string; constraint?: string } | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const candidate =
    'cause' in error && error.cause && typeof error.cause === 'object' ? error.cause : error;
  const { code, constraint } = candidate as { code?: unknown; constraint?: unknown };
  return {
    ...(typeof code === 'string' && { code }),
    ...(typeof constraint === 'string' && { constraint }),
  };
}

function createReviewFlagsTransaction(tx: TransactionDb) {
  return {
    async hasActiveVerifiedCustomer(customerId: string): Promise<boolean> {
      // RN-22, RN-27: cliente activo y con email verificado; el admin no denuncia (RN-16).
      const [customer] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, customerId),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            isNotNull(users.emailVerifiedAt),
          ),
        )
        // FOR UPDATE (no SHARE): serializa las denuncias simultáneas del mismo usuario,
        // así el cupo de 10 por día se cuenta exacto dentro de la transacción.
        .for('update');
      return customer !== undefined;
    },

    // RN-16: solo se denuncian reseñas publicadas y no borradas, que son las que el usuario puede ver.
    async lockPublishedReview(reviewId: string) {
      const [review] = await tx
        .select({ id: reviews.id, merchantId: reviews.merchantId })
        .from(reviews)
        .where(
          and(eq(reviews.id, reviewId), eq(reviews.status, 'published'), isNull(reviews.deletedAt)),
        )
        .for('update');
      return review;
    },

    // Cupo de 10 denuncias por día por persona, contado en la base en una ventana de 24 h.
    async countRecentFlagsByUser(userId: string, since: Date): Promise<number> {
      const [row] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(reviewFlags)
        .where(and(eq(reviewFlags.userId, userId), gte(reviewFlags.createdAt, since)));
      return row?.count ?? 0;
    },

    async insertFlag(input: { reviewId: string; userId: string; reason: string; createdAt: Date }) {
      try {
        const [flag] = await tx.insert(reviewFlags).values(input).returning({
          id: reviewFlags.id,
          reviewId: reviewFlags.reviewId,
          reason: reviewFlags.reason,
          status: reviewFlags.status,
          createdAt: reviewFlags.createdAt,
        });
        if (!flag) throw new Error('No se pudo crear la denuncia');
        return flag;
      } catch (error) {
        const details = pgError(error);
        if (details?.code === '23505' && details.constraint === 'uq_review_flags_review_user') {
          throw new DuplicateReviewFlagError();
        }
        throw error;
      }
    },
  };
}

export type ReviewFlagsTransaction = ReturnType<typeof createReviewFlagsTransaction>;

export function createReviewFlagsRepository(db: Db) {
  return {
    transaction<T>(operation: (transaction: ReviewFlagsTransaction) => Promise<T>): Promise<T> {
      return db.transaction((tx) => operation(createReviewFlagsTransaction(tx)));
    },
  };
}

export type ReviewFlagsRepository = ReturnType<typeof createReviewFlagsRepository>;
