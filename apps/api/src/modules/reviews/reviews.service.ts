import type { CreateReviewRequest, OwnReviewListQuery, UpdateReviewRequest } from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import { removeReviewPhotoFiles } from './reviews-photos.cleanup.ts';
import { DuplicateVisitReviewError, type ReviewsRepository } from './reviews.repository.ts';
import { isReviewEditable, isWithinReviewWindow, menuItemScoreDeltas } from './reviews.rules.ts';

export type ReviewErrorCode =
  | 'unauthenticated'
  | 'forbidden_own_merchant'
  | 'visit_not_found'
  | 'merchant_inactive'
  | 'visit_voided'
  | 'review_window_expired'
  | 'review_already_exists'
  | 'invalid_menu_item'
  | 'review_not_found'
  | 'review_not_editable'
  | 'invalid_review_cursor';

export class ReviewError extends Error {
  readonly code: ReviewErrorCode;

  constructor(code: ReviewErrorCode) {
    super(code);
    this.code = code;
  }
}

type ReviewWarnEvent =
  | 'review.post_publish_hook_failed'
  | 'review.post_edit_hook_failed'
  | 'review.photo_cleanup_failed';

export type ReviewsServiceDeps = {
  repository: Pick<ReviewsRepository, 'transaction'>;
  now?: () => Date;
  // Punto de extensión para el spec del asistente (#99): corre después del commit.
  onReviewPublished?: (reviewId: string) => void | Promise<void>;
  // Lo mismo después de una edición confirmada, para recalcular los embeddings (#99).
  onReviewEdited?: (reviewId: string) => void | Promise<void>;
  // RN-17: borra del bucket las fotos de una reseña borrada, después del commit.
  storage?: Pick<ImageStorage, 'remove' | 'publicUrl'>;
  logger?: {
    warn(
      fields: { event: ReviewWarnEvent; reviewId: string; errorName: string },
      message: string,
    ): void;
    info?(
      fields: { event: 'review.deleted'; reviewId: string; merchantId: string; photoCount: number },
      message: string,
    ): void;
  };
};

type ReviewItemInput = CreateReviewRequest['items'][number];

function normalizeItems(items: readonly ReviewItemInput[]) {
  return items.map((item) => ({
    menuItemId: item.menuItemId ? item.menuItemId.toLowerCase() : null,
    customName: item.customName ?? null,
    score: item.score,
    tags: item.tags,
    comment: item.comment ?? null,
    recommends: item.recommends,
  }));
}

const noStorage: Pick<ImageStorage, 'remove' | 'publicUrl'> = {
  remove: () => Promise.reject(new Error('Storage no configurado')),
  publicUrl: () => {
    throw new Error('Storage no configurado');
  },
};
const noLogger = { warn: () => {} };

function decodeOwnReviewCursor(cursor: string | undefined) {
  if (!cursor) return undefined;
  try {
    const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
    const separator = decoded.indexOf('|');
    if (separator < 1) throw new Error('invalid cursor');
    const createdAt = new Date(decoded.slice(0, separator));
    const id = decoded.slice(separator + 1);
    if (
      Number.isNaN(createdAt.getTime()) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)
    ) {
      throw new Error('invalid cursor');
    }
    return { createdAt, id };
  } catch {
    throw new ReviewError('invalid_review_cursor');
  }
}

function encodeOwnReviewCursor(createdAt: Date, id: string) {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString('base64url');
}

export function createReviewsService({
  repository,
  now = () => new Date(),
  onReviewPublished,
  onReviewEdited,
  storage = noStorage,
  logger,
}: ReviewsServiceDeps) {
  // Efecto secundario fuera de la transacción: un fallo del hook no revierte la edición.
  async function runEditedHook(reviewId: string) {
    if (!onReviewEdited) return;
    try {
      await onReviewEdited(reviewId);
    } catch (error) {
      logger?.warn(
        {
          event: 'review.post_edit_hook_failed',
          reviewId,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
        'Falló el hook posterior a editar la reseña',
      );
    }
  }

  return {
    async createReview(customerId: string, input: CreateReviewRequest) {
      const createdAt = now();
      const visitId = input.visitId.toLowerCase();
      const normalizedItems = normalizeItems(input.items);

      // Productos del catálogo ordenados ascendentemente por id para evitar deadlocks en FOR UPDATE.
      const catalogItems = normalizedItems
        .filter((item): item is typeof item & { menuItemId: string } => item.menuItemId !== null)
        .sort((first, second) => first.menuItemId.localeCompare(second.menuItemId));
      const catalogItemIds = catalogItems.map((item) => item.menuItemId);

      const created = await repository.transaction(async (tx) => {
        // RN-22, RN-23, RN-27: el cliente tiene que seguir activo y verificado.
        if (!(await tx.hasActiveVerifiedCustomer(customerId))) {
          throw new ReviewError('unauthenticated');
        }

        // RN-10: la visita tiene que existir y pertenecer a este cliente.
        const visit = await tx.lockCustomerVisit(visitId, customerId);
        if (!visit) throw new ReviewError('visit_not_found');

        // RN-08: un miembro del comercio (dueño o empleado) no puede reseñar su propio comercio.
        if (await tx.isMerchantMember(customerId, visit.merchantId)) {
          throw new ReviewError('forbidden_own_merchant');
        }

        // RN-24: un comercio desactivado no recibe reseñas mientras dure la desactivación.
        const merchant = await tx.lockMerchant(visit.merchantId);
        if (!merchant || !merchant.active) {
          throw new ReviewError('merchant_inactive');
        }

        // RN-10, RN-25: una visita anulada no habilita reseña.
        if (visit.voided) throw new ReviewError('visit_voided');

        // RN-12: ventana de 7 × 24 h siguientes al registro de la visita.
        if (!isWithinReviewWindow(visit.createdAt, createdAt)) {
          throw new ReviewError('review_window_expired');
        }

        // RN-11: una sola reseña por visita (incluso si una previa fue borrada).
        if (await tx.hasReviewForVisit(visit.id)) {
          throw new ReviewError('review_already_exists');
        }

        // RN-10: valida que todos los productos del catálogo pertenezcan al comercio y no estén archivados.
        if (catalogItemIds.length > 0) {
          const validIds = await tx.lockActiveMenuItems(visit.merchantId, catalogItemIds);
          if (validIds.length !== catalogItemIds.length) {
            throw new ReviewError('invalid_menu_item');
          }
        }

        let review;
        try {
          review = await tx.insertReview({
            visitId: visit.id,
            customerId,
            merchantId: visit.merchantId,
            overall: input.overall,
            food: input.food ?? null,
            service: input.service ?? null,
            ambience: input.ambience ?? null,
            cleanliness: input.cleanliness ?? null,
            valueForMoney: input.valueForMoney ?? null,
            mealTime: input.mealTime ?? null,
            serviceMode: input.serviceMode ?? null,
            occasion: input.occasion ?? null,
            spendPerPersonCents: input.spendPerPersonCents ?? null,
            waitTime: input.waitTime ?? null,
            tags: input.tags,
            title: input.title ?? null,
            body: input.body,
            wouldReturn: input.wouldReturn ?? null,
            createdAt,
          });
        } catch (error) {
          if (error instanceof DuplicateVisitReviewError) {
            throw new ReviewError('review_already_exists');
          }
          throw error;
        }

        const insertedItems = await tx.insertReviewMenuItems(
          review.id,
          visit.merchantId,
          normalizedItems,
        );

        // RN-14: actualiza score_sum y review_count del comercio y de cada producto en la misma transacción.
        await tx.incrementMerchantScore(visit.merchantId, input.overall, createdAt);
        if (catalogItems.length > 0) {
          await tx.incrementMenuItemScores(
            visit.merchantId,
            catalogItems.map(({ menuItemId, score }) => ({ menuItemId, score })),
            createdAt,
          );
        }

        return {
          ...review,
          items: insertedItems,
          createdAt: review.createdAt.toISOString(),
          editedAt: review.editedAt ? review.editedAt.toISOString() : null,
        };
      });

      // Efecto secundario fuera de la transacción: un fallo del hook no revierte la reseña.
      if (onReviewPublished) {
        try {
          await onReviewPublished(created.id);
        } catch (error) {
          logger?.warn(
            {
              event: 'review.post_publish_hook_failed',
              reviewId: created.id,
              errorName: error instanceof Error ? error.name : 'UnknownError',
            },
            'Falló el hook posterior a publicar la reseña',
          );
        }
      }

      return created;
    },

    // RN-16: el autor sigue viendo su reseña aunque esté oculta ("oculta por moderación").
    async getOwnReview(customerId: string, reviewId: string) {
      return repository.transaction(async (tx) => {
        if (!(await tx.hasActiveVerifiedCustomer(customerId))) {
          throw new ReviewError('unauthenticated');
        }
        const review = await tx.lockAuthorReview(reviewId, customerId);
        if (!review) throw new ReviewError('review_not_found');
        const { deletedAt, ...content } = review;
        if (deletedAt !== null) throw new ReviewError('review_not_found');
        return {
          ...content,
          items: await tx.listReviewMenuItems(review.id),
          photos:
            review.status === 'published'
              ? (await tx.listReviewPhotos(review.id)).map((photo) => ({
                  id: photo.id,
                  url: storage.publicUrl(photo.path),
                  sortOrder: photo.sortOrder,
                }))
              : [],
          createdAt: review.createdAt.toISOString(),
          editedAt: review.editedAt ? review.editedAt.toISOString() : null,
        };
      });
    },

    async getVisitContext(customerId: string, visitId: string) {
      return repository.transaction(async (tx) => {
        if (!(await tx.hasActiveVerifiedCustomer(customerId))) {
          throw new ReviewError('unauthenticated');
        }
        const visit = await tx.findReviewVisitContext(visitId, customerId);
        if (!visit) throw new ReviewError('visit_not_found');
        if (visit.voided) throw new ReviewError('visit_voided');
        if (!visit.active) throw new ReviewError('merchant_inactive');
        if (!isWithinReviewWindow(visit.createdAt, now()))
          throw new ReviewError('review_window_expired');
        if (await tx.hasReviewForVisit(visit.id)) throw new ReviewError('review_already_exists');
        if (await tx.isMerchantMember(customerId, visit.merchantId)) {
          throw new ReviewError('forbidden_own_merchant');
        }
        return {
          visitId: visit.id,
          merchantId: visit.merchantId,
          merchantName: visit.merchantName,
          businessDate: visit.businessDate,
          daysRemaining: Math.max(
            0,
            Math.ceil(
              (visit.createdAt.getTime() + 7 * 24 * 60 * 60 * 1000 - now().getTime()) /
                (24 * 60 * 60 * 1000),
            ),
          ),
          menuItems: visit.menuItems,
        };
      });
    },

    async listOwnReviews(customerId: string, query: OwnReviewListQuery) {
      const cursor = decodeOwnReviewCursor(query.cursor);
      return repository.transaction(async (tx) => {
        if (!(await tx.hasActiveVerifiedCustomer(customerId))) {
          throw new ReviewError('unauthenticated');
        }
        const rows = await tx.listOwnReviews(customerId, {
          ...(cursor && { cursor }),
          limit: query.limit,
        });
        const hasMore = rows.length > query.limit;
        const page = hasMore ? rows.slice(0, query.limit) : rows;
        const last = page.at(-1);
        return {
          items: page.map(({ photos, createdAt, editedAt, ...review }) => ({
            ...review,
            photos:
              review.status === 'published'
                ? photos.map((photo) => ({
                    id: photo.id,
                    url: storage.publicUrl(photo.path),
                    sortOrder: photo.sortOrder,
                  }))
                : [],
            createdAt: createdAt.toISOString(),
            editedAt: editedAt?.toISOString() ?? null,
          })),
          nextCursor: hasMore && last ? encodeOwnReviewCursor(last.createdAt, last.id) : null,
        };
      });
    },

    // RN-13: el autor edita todo menos la visita durante las 48 h, salvo si está oculta.
    async updateReview(customerId: string, reviewId: string, input: UpdateReviewRequest) {
      const editedAt = now();
      const { items, ...content } = input;

      const updated = await repository.transaction(async (tx) => {
        if (!(await tx.hasActiveVerifiedCustomer(customerId))) {
          throw new ReviewError('unauthenticated');
        }
        const review = await tx.lockAuthorReview(reviewId, customerId);
        if (!review) throw new ReviewError('review_not_found');
        if (!isReviewEditable(review, editedAt)) throw new ReviewError('review_not_editable');
        // RN-08: si pasó a ser miembro del comercio, ya no puede reseñarlo.
        if (await tx.isMerchantMember(customerId, review.merchantId)) {
          throw new ReviewError('forbidden_own_merchant');
        }
        // RN-24: un comercio desactivado no recibe reseñas, tampoco ediciones.
        const merchant = await tx.lockMerchant(review.merchantId);
        if (!merchant || !merchant.active) throw new ReviewError('merchant_inactive');

        let reviewItems = await tx.listReviewMenuItems(review.id);
        let itemDeltas: ReturnType<typeof menuItemScoreDeltas> = [];
        if (items) {
          const nextItems = normalizeItems(items);
          itemDeltas = menuItemScoreDeltas(reviewItems, nextItems);
          const previousIds = new Set(reviewItems.flatMap((item) => item.menuItemId ?? []));
          const nextIds = nextItems.flatMap((item) => item.menuItemId ?? []);
          // Se bloquean todos los productos involucrados, ordenados por id, después del comercio.
          const lockIds = [...new Set([...previousIds, ...nextIds])].sort();
          const locked = new Map(
            (await tx.lockMenuItems(review.merchantId, lockIds)).map((row) => [row.id, row]),
          );
          // RN-10: un producto nuevo tiene que ser del comercio y no estar archivado; uno que ya
          // estaba en la reseña se puede conservar aunque se haya archivado después.
          for (const id of nextIds) {
            const row = locked.get(id);
            if (!row || (row.archived && !previousIds.has(id))) {
              throw new ReviewError('invalid_menu_item');
            }
          }
          reviewItems = await tx.replaceReviewMenuItems(review.id, review.merchantId, nextItems);
        }

        const embeddingTextChanged =
          (content.title !== undefined && content.title !== review.title) ||
          (content.body !== undefined && content.body !== review.body);
        const saved = await tx.updateReviewContent(
          review.id,
          content,
          editedAt,
          embeddingTextChanged,
        );
        // RN-14: solo cambia la diferencia; la cantidad de reseñas del comercio sigue igual.
        const overallDelta = input.overall === undefined ? 0 : input.overall - review.overall;
        await tx.applyMerchantScoreDelta(review.merchantId, overallDelta, 0, editedAt);
        await tx.applyMenuItemScoreDeltas(review.merchantId, itemDeltas, editedAt);

        return {
          review: {
            ...saved,
            items: reviewItems,
            createdAt: saved.createdAt.toISOString(),
            editedAt: saved.editedAt ? saved.editedAt.toISOString() : null,
          },
          embeddingTextChanged,
        };
      });

      if (updated.embeddingTextChanged) await runEditedHook(updated.review.id);
      return updated.review;
    },

    // RN-13: el autor borra su reseña cuando quiere. Borrado lógico: deja de verse y de contar, y
    // la visita sigue ocupada (RN-11). RN-17: sus fotos se borran del bucket.
    async deleteReview(customerId: string, reviewId: string): Promise<void> {
      const deletedAt = now();
      const { merchantId, photoPaths } = await repository.transaction(async (tx) => {
        if (!(await tx.hasActiveVerifiedCustomer(customerId))) {
          throw new ReviewError('unauthenticated');
        }
        const review = await tx.lockAuthorReview(reviewId, customerId);
        if (!review || review.deletedAt !== null) throw new ReviewError('review_not_found');
        await tx.lockMerchant(review.merchantId);

        // RN-14: una reseña oculta ya no cuenta; solo se resta si estaba publicada.
        if (review.status === 'published') {
          const itemDeltas = menuItemScoreDeltas(await tx.listReviewMenuItems(review.id), []);
          await tx.lockMenuItems(
            review.merchantId,
            itemDeltas.map((delta) => delta.menuItemId),
          );
          await tx.applyMerchantScoreDelta(review.merchantId, -review.overall, -1, deletedAt);
          await tx.applyMenuItemScoreDeltas(review.merchantId, itemDeltas, deletedAt);
        }

        await tx.markReviewDeleted(review.id, deletedAt);
        const photoPaths = await tx.deleteReviewPhotos(review.id);
        return { merchantId: review.merchantId, photoPaths };
      });

      logger?.info?.(
        { event: 'review.deleted', reviewId, merchantId, photoCount: photoPaths.length },
        'Reseña borrada por su autor',
      );
      await removeReviewPhotoFiles(storage, logger ?? noLogger, reviewId, photoPaths);
    },
  };
}

export type ReviewsService = ReturnType<typeof createReviewsService>;
