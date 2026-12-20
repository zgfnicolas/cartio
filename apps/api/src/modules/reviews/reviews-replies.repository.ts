import { REDACTION_VERSION } from '@cartio/shared';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { redactText } from './reviews-redaction.ts';
import { selectRedactionExceptions } from './reviews-redaction.repository.ts';
import {
  merchantMembers,
  merchants,
  reviewReplies,
  reviews,
  users,
} from '../../db/schema/index.ts';

export class DuplicateReviewReplyError extends Error {}

export type ReviewReplyTarget = {
  id: string;
  merchantId: string;
  status: 'published' | 'hidden';
  deletedAt: Date | null;
};

export type ReviewReplyRecord = {
  reviewId: string;
  body: string;
  createdAt: Date;
  editedAt: Date | null;
};

export type ReviewReplyTransaction = {
  hasActiveVerifiedUser(userId: string): Promise<boolean>;
  lockReviewTarget(reviewId: string): Promise<ReviewReplyTarget | undefined>;
  lockActiveMerchant(merchantId: string): Promise<boolean>;
  findMembershipRole(userId: string, merchantId: string): Promise<'owner' | 'staff' | undefined>;
  findReply(reviewId: string): Promise<ReviewReplyRecord | undefined>;
  insertReply(input: {
    reviewId: string;
    userId: string;
    body: string;
    createdAt: Date;
  }): Promise<ReviewReplyRecord>;
  updateReply(input: {
    reviewId: string;
    userId: string;
    body: string;
    editedAt: Date;
  }): Promise<ReviewReplyRecord | undefined>;
  deleteReply(reviewId: string): Promise<boolean>;
};

export type ReviewRepliesRepository = {
  transaction<T>(operation: (tx: ReviewReplyTransaction) => Promise<T>): Promise<T>;
};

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

const replyColumns = {
  reviewId: reviewReplies.reviewId,
  // El dueño ve la respuesta anonimizada, también cuando la escribe (RN-42, #322).
  body: sql<string>`${reviewReplies.bodyRedacted}`,
  createdAt: reviewReplies.createdAt,
  editedAt: reviewReplies.editedAt,
};

function createReviewRepliesTransaction(tx: TransactionDb): ReviewReplyTransaction {
  // Excepciones del catálogo del comercio al que pertenece la reseña (RN-42, #322).
  const exceptionsFor = async (reviewId: string) => {
    const [review] = await tx
      .select({ merchantId: reviews.merchantId })
      .from(reviews)
      .where(eq(reviews.id, reviewId));
    return review ? selectRedactionExceptions(tx, review.merchantId) : [];
  };
  return {
    async hasActiveVerifiedUser(userId: string): Promise<boolean> {
      // RN-22, RN-23, RN-27: usuario activo y con email verificado; se bloquea primero el usuario.
      const [user] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, userId),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            isNotNull(users.emailVerifiedAt),
          ),
        )
        .for('share');
      return user !== undefined;
    },

    async lockReviewTarget(reviewId: string): Promise<ReviewReplyTarget | undefined> {
      // Bloquea la reseña en el mismo orden que #60 y #63 para evitar deadlocks.
      const [review] = await tx
        .select({
          id: reviews.id,
          merchantId: reviews.merchantId,
          status: reviews.status,
          deletedAt: reviews.deletedAt,
        })
        .from(reviews)
        .where(eq(reviews.id, reviewId))
        .for('update');
      return review;
    },

    async lockActiveMerchant(merchantId: string): Promise<boolean> {
      // RN-24: un comercio desactivado no admite operaciones ni se revela.
      const [merchant] = await tx
        .select({ id: merchants.id })
        .from(merchants)
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)))
        .for('share');
      return merchant !== undefined;
    },

    async findMembershipRole(
      userId: string,
      merchantId: string,
    ): Promise<'owner' | 'staff' | undefined> {
      const [member] = await tx
        .select({ role: merchantMembers.role })
        .from(merchantMembers)
        .where(and(eq(merchantMembers.userId, userId), eq(merchantMembers.merchantId, merchantId)));
      return member?.role;
    },

    async findReply(reviewId: string): Promise<ReviewReplyRecord | undefined> {
      const [reply] = await tx
        .select(replyColumns)
        .from(reviewReplies)
        .where(eq(reviewReplies.reviewId, reviewId));
      return reply;
    },

    async insertReply(input): Promise<ReviewReplyRecord> {
      try {
        const [created] = await tx
          .insert(reviewReplies)
          .values({
            reviewId: input.reviewId,
            userId: input.userId,
            body: input.body,
            bodyRedacted: redactText(input.body, await exceptionsFor(input.reviewId)),
            redactionVersion: REDACTION_VERSION,
            createdAt: input.createdAt,
          })
          .returning(replyColumns);
        if (!created) throw new Error('Insertar la respuesta no devolvió ningún registro');
        return created;
      } catch (error) {
        const pg = pgError(error);
        // RN-18: pk_review_replies garantiza una única respuesta por reseña ante carreras.
        if (pg?.code === '23505' && pg.constraint === 'pk_review_replies') {
          throw new DuplicateReviewReplyError('La reseña ya tiene una respuesta');
        }
        throw error;
      }
    },

    async updateReply(input): Promise<ReviewReplyRecord | undefined> {
      // RN-20: actualiza user_id al dueño vigente que edita la respuesta.
      const [updated] = await tx
        .update(reviewReplies)
        .set({
          userId: input.userId,
          body: input.body,
          bodyRedacted: redactText(input.body, await exceptionsFor(input.reviewId)),
          redactionVersion: REDACTION_VERSION,
          editedAt: input.editedAt,
        })
        .where(eq(reviewReplies.reviewId, input.reviewId))
        .returning(replyColumns);
      return updated;
    },

    async deleteReply(reviewId: string): Promise<boolean> {
      const [deleted] = await tx
        .delete(reviewReplies)
        .where(eq(reviewReplies.reviewId, reviewId))
        .returning({ reviewId: reviewReplies.reviewId });
      return deleted !== undefined;
    },
  };
}

export function createReviewRepliesRepository(db: Db): ReviewRepliesRepository {
  return {
    transaction<T>(operation: (tx: ReviewReplyTransaction) => Promise<T>): Promise<T> {
      return db.transaction((tx) => operation(createReviewRepliesTransaction(tx)));
    },
  };
}
