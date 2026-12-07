import type { VisitReviewFlagService } from '../reviews/reviews-visit-flag.service.ts';
import type { VisitVoidTransaction } from './stamps-void.repository.ts';

const voidWindowMs = 24 * 60 * 60 * 1000;

type VisitVoidFailure =
  | 'visit_not_found'
  | 'visit_already_voided'
  | 'visit_window_closed'
  | 'stamp_missing'
  | 'stamp_already_consumed';

export class VisitVoidError extends Error {
  readonly code: VisitVoidFailure;

  constructor(code: VisitVoidFailure) {
    super(code);
    this.code = code;
  }
}

export type VisitVoidContext = {
  visits: VisitVoidTransaction;
  reviews: VisitReviewFlagService;
};

type Dependencies = {
  transaction: <T>(run: (context: VisitVoidContext) => Promise<T>) => Promise<T>;
  logger: {
    info(
      fields: { event: 'visit.voided'; visitId: string; merchantId: string; ownerId: string },
      message: string,
    ): void;
  };
  now?: () => Date;
};

export function createVisitVoidService({
  transaction,
  logger,
  now = () => new Date(),
}: Dependencies) {
  return {
    async voidVisit(ownerId: string, merchantId: string, visitId: string, reason: string) {
      const voidedAt = await transaction(async ({ visits, reviews }) => {
        // Mantiene el orden usuario, visita y comercio que usa la creación de reseñas.
        if (!(await visits.lockVerifiedOwner(ownerId))) throw new VisitVoidError('visit_not_found');
        const visit = await visits.lockVisit(merchantId, visitId);
        if (!visit || !(await visits.lockOwnedMerchant(ownerId, merchantId))) {
          throw new VisitVoidError('visit_not_found');
        }
        if (visit.voided) throw new VisitVoidError('visit_already_voided');

        // RN-25: el mismo bloqueo que necesita la entrega serializa el consumo y la anulación.
        const stamp = await visits.lockStamp(visitId);
        if (!stamp) throw new VisitVoidError('stamp_missing');
        const at = now();
        const age = at.getTime() - visit.createdAt.getTime();
        if (age < 0 || age > voidWindowMs) throw new VisitVoidError('visit_window_closed');
        if (stamp.redemptionId) throw new VisitVoidError('stamp_already_consumed');
        if (stamp.voidedAt) throw new VisitVoidError('visit_already_voided');

        if (!(await visits.voidStamp(stamp.id, at)))
          throw new VisitVoidError('stamp_already_consumed');
        if (!(await visits.voidVisit(visitId, ownerId, reason, at)))
          throw new VisitVoidError('visit_already_voided');
        await reviews.flagVoidedVisitReview(visitId, ownerId, reason, at);
        return at;
      });

      logger.info({ event: 'visit.voided', visitId, merchantId, ownerId }, 'Se anuló una visita');
      return { visitId, voidedAt: voidedAt.toISOString() };
    },
  };
}

export type VisitVoidService = ReturnType<typeof createVisitVoidService>;
