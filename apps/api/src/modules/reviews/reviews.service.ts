import type { CreateReviewRequest } from '@cartio/shared';
import { DuplicateVisitReviewError, type ReviewsRepository } from './reviews.repository.ts';
import { isWithinReviewWindow } from './reviews.rules.ts';

export type ReviewErrorCode =
  | 'unauthenticated'
  | 'forbidden_own_merchant'
  | 'visit_not_found'
  | 'merchant_inactive'
  | 'visit_voided'
  | 'review_window_expired'
  | 'review_already_exists'
  | 'invalid_menu_item';

export class ReviewError extends Error {
  readonly code: ReviewErrorCode;

  constructor(code: ReviewErrorCode) {
    super(code);
    this.code = code;
  }
}

export type ReviewsServiceDeps = {
  repository: Pick<ReviewsRepository, 'transaction'>;
  now?: () => Date;
  // Punto de extensión para el spec del asistente (#99): corre después del commit.
  onReviewPublished?: (reviewId: string) => void | Promise<void>;
  logger?: {
    warn(
      fields: { event: 'review.post_publish_hook_failed'; reviewId: string; errorName: string },
      message: string,
    ): void;
  };
};

export function createReviewsService({
  repository,
  now = () => new Date(),
  onReviewPublished,
  logger,
}: ReviewsServiceDeps) {
  return {
    async createReview(customerId: string, input: CreateReviewRequest) {
      const createdAt = now();
      const visitId = input.visitId.toLowerCase();
      const normalizedItems = input.items.map((item) => ({
        menuItemId: item.menuItemId ? item.menuItemId.toLowerCase() : null,
        customName: item.customName ?? null,
        score: item.score,
        tags: item.tags,
        comment: item.comment ?? null,
        recommends: item.recommends,
      }));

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
  };
}

export type ReviewsService = ReturnType<typeof createReviewsService>;
