import type {
  CancelledRedemption,
  RedemptionCancellationRepository,
} from './redemptions-cancellation.repository.ts';

export type { CancelledRedemption };

export type RedemptionCancellationReason =
  'member_added' | 'customer_deactivated' | 'merchant_deactivated';

export type RedemptionCancelledAuditEvent = {
  event: 'redemption.cancelled';
  redemptionId: string;
  merchantId: string;
  customerId: string;
  reason: RedemptionCancellationReason;
};

export function logCancelledRedemptions(
  logger: { info(fields: RedemptionCancelledAuditEvent, message: string): void },
  cancelledRedemptions: readonly CancelledRedemption[],
  reason: RedemptionCancellationReason,
  message: string,
): void {
  for (const cancelled of cancelledRedemptions) {
    logger.info(
      {
        event: 'redemption.cancelled',
        redemptionId: cancelled.id,
        merchantId: cancelled.merchantId,
        customerId: cancelled.customerId,
        reason,
      },
      message,
    );
  }
}

export function createRedemptionCancellationService(repository: RedemptionCancellationRepository) {
  return {
    // RN-08: cancela los canjes pendientes vigentes del cliente en el comercio donde pasa a ser miembro.
    cancelForNewMember(
      customerId: string,
      merchantId: string,
      at: Date,
    ): Promise<CancelledRedemption[]> {
      return repository.cancelForMember(customerId.toLowerCase(), merchantId.toLowerCase(), at);
    },

    // RN-23: cancela todos los canjes pendientes vigentes del cliente dado de baja.
    cancelForDeactivatedCustomer(customerId: string, at: Date): Promise<CancelledRedemption[]> {
      return repository.cancelForCustomer(customerId.toLowerCase(), at);
    },

    // RN-24: cancela todos los canjes pendientes vigentes del comercio desactivado.
    cancelForDeactivatedMerchant(merchantId: string, at: Date): Promise<CancelledRedemption[]> {
      return repository.cancelForMerchant(merchantId.toLowerCase(), at);
    },
  };
}

export type RedemptionCancellationService = ReturnType<typeof createRedemptionCancellationService>;
