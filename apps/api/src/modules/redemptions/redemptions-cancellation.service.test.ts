import { describe, expect, it, vi } from 'vitest';
import type { RedemptionCancellationRepository } from './redemptions-cancellation.repository.ts';
import {
  createRedemptionCancellationService,
  logCancelledRedemptions,
} from './redemptions-cancellation.service.ts';

const customerId = '00000000-0000-4000-8000-000000000001';
const merchantId = '00000000-0000-4000-8000-000000000002';
const redemptionId = '00000000-0000-4000-8000-000000000003';
const at = new Date('2026-12-12T15:00:00.000Z');

function setup() {
  const sample = [{ id: redemptionId, merchantId, customerId }];
  const cancelForMember = vi.fn().mockResolvedValue(sample);
  const cancelForCustomer = vi.fn().mockResolvedValue(sample);
  const cancelForMerchant = vi.fn().mockResolvedValue(sample);
  const repository: RedemptionCancellationRepository = {
    cancelForMember,
    cancelForCustomer,
    cancelForMerchant,
  };
  return {
    cancelForMember,
    cancelForCustomer,
    cancelForMerchant,
    service: createRedemptionCancellationService(repository),
    sample,
  };
}

describe('cancelaciones automáticas de canjes', () => {
  it('rn08 delega la cancelación de pendientes del nuevo miembro en ese comercio normalizando IDs', async () => {
    const { service, cancelForMember, sample } = setup();
    const cancelled = await service.cancelForNewMember(
      customerId.toUpperCase(),
      merchantId.toUpperCase(),
      at,
    );
    expect(cancelled).toEqual(sample);
    expect(cancelForMember).toHaveBeenCalledExactlyOnceWith(customerId, merchantId, at);
  });

  it('rn23 delega la cancelación de pendientes del cliente dado de baja normalizando su ID', async () => {
    const { service, cancelForCustomer, sample } = setup();
    const cancelled = await service.cancelForDeactivatedCustomer(customerId.toUpperCase(), at);
    expect(cancelled).toEqual(sample);
    expect(cancelForCustomer).toHaveBeenCalledExactlyOnceWith(customerId, at);
  });

  it('rn24 delega la cancelación de pendientes del comercio desactivado normalizando su ID', async () => {
    const { service, cancelForMerchant, sample } = setup();
    const cancelled = await service.cancelForDeactivatedMerchant(merchantId.toUpperCase(), at);
    expect(cancelled).toEqual(sample);
    expect(cancelForMerchant).toHaveBeenCalledExactlyOnceWith(merchantId, at);
  });

  it('audita cada canje cancelado con IDs y motivo sin exponer datos sensibles', () => {
    const info = vi.fn();
    logCancelledRedemptions(
      { info },
      [{ id: redemptionId, merchantId, customerId }],
      'customer_deactivated',
      'Se canceló un canje pendiente por baja del cliente',
    );
    expect(info).toHaveBeenCalledExactlyOnceWith(
      {
        event: 'redemption.cancelled',
        redemptionId,
        merchantId,
        customerId,
        reason: 'customer_deactivated',
      },
      'Se canceló un canje pendiente por baja del cliente',
    );
  });
});
