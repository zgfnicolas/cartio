import { and, eq, gt, lte, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { redemptions } from '../../db/schema/index.ts';

export type CancelledRedemption = {
  id: string;
  merchantId: string;
  customerId: string;
};

export function createRedemptionCancellationRepository(tx: Pick<Db, 'update'>) {
  async function cancelMatching(scope: SQL, now: Date): Promise<CancelledRedemption[]> {
    // RN-07: el vencimiento se aplica al escribir, para no marcar como cancelado uno que ya venció.
    await tx
      .update(redemptions)
      .set({ status: 'expired' })
      .where(and(scope, eq(redemptions.status, 'pending'), lte(redemptions.expiresAt, now)));

    return tx
      .update(redemptions)
      .set({ status: 'cancelled', cancelledAt: now })
      .where(and(scope, eq(redemptions.status, 'pending'), gt(redemptions.expiresAt, now)))
      .returning({
        id: redemptions.id,
        merchantId: redemptions.merchantId,
        customerId: redemptions.customerId,
      });
  }

  return {
    // RN-08: al pasar a ser miembro de un comercio se cancelan sus canjes pendientes ahí.
    cancelForMember(customerId: string, merchantId: string, now: Date) {
      const scope = and(
        eq(redemptions.customerId, customerId),
        eq(redemptions.merchantId, merchantId),
      );
      if (!scope) throw new Error('Falta el alcance de cancelación por miembro y comercio');
      return cancelMatching(scope, now);
    },

    // RN-23: al darse de baja el cliente se cancelan sus canjes pendientes en todos los comercios.
    cancelForCustomer(customerId: string, now: Date) {
      return cancelMatching(eq(redemptions.customerId, customerId), now);
    },

    // RN-24: al desactivar un comercio se cancelan todos sus canjes pendientes.
    cancelForMerchant(merchantId: string, now: Date) {
      return cancelMatching(eq(redemptions.merchantId, merchantId), now);
    },
  };
}

export type RedemptionCancellationRepository = ReturnType<
  typeof createRedemptionCancellationRepository
>;
