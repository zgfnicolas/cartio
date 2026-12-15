import type {
  AdminModerationQuery,
  AdminReviewFlagListQuery,
  AdminReviewFlagListResponse,
} from '@cartio/shared';
import type {
  ReviewModerationRepository,
  ReviewModerationTransaction,
} from './reviews-moderation.repository.ts';
import {
  InvalidReviewFlagCursorError,
  decodeReviewFlagCursor,
  encodeReviewFlagCursor,
} from './reviews-moderation.rules.ts';
import { menuItemScoreDeltas } from './reviews.rules.ts';

export type ReviewModerationErrorCode =
  | 'flag_not_found'
  | 'flag_already_resolved'
  | 'review_not_found'
  | 'review_already_hidden'
  | 'review_not_hidden'
  | 'review_not_restorable'
  | 'invalid_cursor';

export class ReviewModerationError extends Error {
  readonly code: ReviewModerationErrorCode;

  constructor(code: ReviewModerationErrorCode) {
    super(code);
    this.name = 'ReviewModerationError';
    this.code = code;
  }
}

export type ModerationEvent = 'review.hidden' | 'review.restored';
type ModerationLogger = {
  info?: (obj: Record<string, unknown>, msg: string) => void;
};

type LockedReview = NonNullable<Awaited<ReturnType<ReviewModerationTransaction['lockReview']>>>;

function readCursor(raw?: string) {
  if (raw === undefined) return undefined;
  try {
    return decodeReviewFlagCursor(raw);
  } catch (error) {
    if (error instanceof InvalidReviewFlagCursorError)
      throw new ReviewModerationError('invalid_cursor');
    throw error;
  }
}

export function createReviewModerationService(deps: {
  repository: ReviewModerationRepository;
  now?: () => Date;
  logger?: ModerationLogger;
}) {
  const now = deps.now ?? (() => new Date());
  const logger = deps.logger;

  // RN-14: ocultar descuenta la reseña de la Puntuación igual que el borrado (RN-16);
  // restaurar la suma de vuelta. Mismo orden de bloqueos que el alta y la edición.
  async function subtractScores(tx: ReviewModerationTransaction, review: LockedReview, at: Date) {
    const deltas = menuItemScoreDeltas(await tx.listReviewMenuItems(review.id), []);
    await tx.lockMerchant(review.merchantId);
    await tx.lockMenuItems(
      review.merchantId,
      deltas.map((delta) => delta.menuItemId),
    );
    await tx.applyMerchantScoreDelta(review.merchantId, -review.overall, -1, at);
    await tx.applyMenuItemScoreDeltas(review.merchantId, deltas, at);
  }

  async function addScores(tx: ReviewModerationTransaction, review: LockedReview, at: Date) {
    const items = await tx.listReviewMenuItems(review.id);
    const deltas = items.flatMap((item) =>
      item.menuItemId === null
        ? []
        : [{ menuItemId: item.menuItemId, scoreDelta: item.score, countDelta: 1 }],
    );
    await tx.lockMerchant(review.merchantId);
    await tx.lockMenuItems(
      review.merchantId,
      deltas.map((delta) => delta.menuItemId),
    );
    await tx.applyMerchantScoreDelta(review.merchantId, review.overall, 1, at);
    await tx.applyMenuItemScoreDeltas(review.merchantId, deltas, at);
  }

  function log(event: ModerationEvent, reviewId: string, merchantId: string, extra = {}) {
    logger?.info?.(
      { event, reviewId, merchantId, ...extra },
      event === 'review.hidden'
        ? 'Reseña ocultada por moderación'
        : 'Reseña restaurada por moderación',
    );
  }

  return {
    async listModerationReviews(query: AdminModerationQuery) {
      const cursor = readCursor(query.cursor);
      const { rows, flags, counts } = await deps.repository.listModerationReviews(
        query.view,
        query.limit + 1,
        cursor,
      );
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      const flagsByReview = new Map<string, Array<Omit<(typeof flags)[number], 'reviewId'>>>();
      for (const { reviewId, ...flag } of flags) {
        const group = flagsByReview.get(reviewId) ?? [];
        group.push(flag);
        flagsByReview.set(reviewId, group);
      }
      return {
        items: page.flatMap((row) => {
          const reviewFlags = flagsByReview.get(row.id) ?? [];
          if (query.view === 'open' && reviewFlags.length === 0) return [];
          return [
            {
              id: row.id,
              merchantId: row.merchantId,
              merchantName: row.merchantName,
              authorName: row.authorName,
              overall: row.overall,
              title: row.deletedAt ? null : row.title,
              body: row.deletedAt ? null : row.body,
              status: row.status,
              deleted: row.deletedAt !== null,
              hiddenByFlag: row.hiddenByFlag,
              visitVoided: row.visitVoided,
              voidReason: row.voidReason,
              hiddenReason: row.hiddenReason,
              createdAt: row.createdAt.toISOString(),
              hiddenAt: row.hiddenAt?.toISOString() ?? null,
              flags: reviewFlags,
            },
          ];
        }),
        counts,
        nextCursor:
          rows.length > query.limit && last
            ? encodeReviewFlagCursor({ createdAt: last.sortAt, id: last.id })
            : null,
      };
    },
    // Cola FIFO de denuncias abiertas con la reseña embebida (RN-16).
    async listOpenFlags(query: AdminReviewFlagListQuery): Promise<AdminReviewFlagListResponse> {
      const cursor = readCursor(query.cursor);
      const rows = await deps.repository.listOpenFlags({
        ...(cursor && { cursor }),
        limit: query.limit + 1,
      });
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        items: page.map((row) => ({
          id: row.id,
          reason: row.reason,
          createdAt: row.createdAt.toISOString(),
          review: {
            ...row.review,
            createdAt: row.review.createdAt.toISOString(),
          },
        })),
        nextCursor:
          rows.length > query.limit && last
            ? encodeReviewFlagCursor({ createdAt: last.createdAt, id: last.id })
            : null,
      };
    },

    // RN-16: aceptar oculta la reseña (si sigue publicada) y resuelve todas sus denuncias abiertas.
    async acceptFlag(adminId: string, flagId: string) {
      const at = now();
      const result = await deps.repository.transaction(async (tx) => {
        // Orden de bloqueos reseña → denuncia: resolveOpenFlags actualiza todas las denuncias
        // de la reseña, así que la reseña se bloquea primero para serializar resoluciones.
        const located = await tx.findFlag(flagId);
        if (!located) throw new ReviewModerationError('flag_not_found');
        const review = await tx.lockReview(located.reviewId);
        if (!review) throw new ReviewModerationError('review_not_found');
        const flag = await tx.lockFlag(flagId);
        if (!flag) throw new ReviewModerationError('flag_not_found');
        if (flag.status !== 'open') throw new ReviewModerationError('flag_already_resolved');

        const resolvedCount = await tx.resolveOpenFlags(review.id, 'accepted', adminId, at);
        let hidden = false;
        // Una reseña ya oculta o borrada ya no es visible: las denuncias se resuelven igual
        // para que la cola no se trabe, pero la reseña y la Puntuación no se tocan.
        if (review.status === 'published' && review.deletedAt === null) {
          await subtractScores(tx, review, at);
          await tx.hideReview(review.id, adminId, flag.reason, at);
          hidden = true;
        }
        return { review, hidden, resolvedCount };
      });
      if (result.hidden) {
        log('review.hidden', result.review.id, result.review.merchantId, { flagId });
      }
      return { resolvedCount: result.resolvedCount, hidden: result.hidden };
    },

    // RN-16: rechazar no cambia la reseña y también resuelve todas las abiertas de esa reseña.
    async rejectFlag(adminId: string, flagId: string) {
      const at = now();
      return deps.repository.transaction(async (tx) => {
        const located = await tx.findFlag(flagId);
        if (!located) throw new ReviewModerationError('flag_not_found');
        const review = await tx.lockReview(located.reviewId);
        if (!review) throw new ReviewModerationError('review_not_found');
        const flag = await tx.lockFlag(flagId);
        if (!flag) throw new ReviewModerationError('flag_not_found');
        if (flag.status !== 'open') throw new ReviewModerationError('flag_already_resolved');
        const resolvedCount = await tx.resolveOpenFlags(review.id, 'rejected', adminId, at);
        return { resolvedCount };
      });
    },

    // RN-16: el admin también oculta sin denuncia. Solo reseñas publicadas y no borradas.
    async hideReview(adminId: string, reviewId: string, reason: string | undefined) {
      const at = now();
      const review = await deps.repository.transaction(async (tx) => {
        const review = await tx.lockReview(reviewId);
        if (!review || review.deletedAt !== null)
          throw new ReviewModerationError('review_not_found');
        if (review.status === 'hidden') throw new ReviewModerationError('review_already_hidden');
        await subtractScores(tx, review, at);
        await tx.hideReview(review.id, adminId, reason ?? null, at);
        return review;
      });
      log('review.hidden', review.id, review.merchantId);
    },

    // RN-16: restaurar suma la Puntuación de vuelta; no si la visita está anulada o se borró.
    async restoreReview(adminId: string, reviewId: string) {
      const at = now();
      const review = await deps.repository.transaction(async (tx) => {
        // RN-25: comparte el bloqueo de la visita con la anulación antes de tocar la reseña.
        const visit = await tx.lockReviewVisit(reviewId);
        const review = await tx.lockReview(reviewId);
        if (!review || review.deletedAt !== null)
          throw new ReviewModerationError('review_not_found');
        if (review.status === 'published') throw new ReviewModerationError('review_not_hidden');
        if (!visit || visit.voided) {
          throw new ReviewModerationError('review_not_restorable');
        }
        await addScores(tx, review, at);
        await tx.restoreReview(review.id);
        return review;
      });
      log('review.restored', review.id, review.merchantId);
    },
  };
}

export type ReviewModerationService = ReturnType<typeof createReviewModerationService>;
