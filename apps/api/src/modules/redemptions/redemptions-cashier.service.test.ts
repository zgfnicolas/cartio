import { createHash } from 'node:crypto';
import type { CashierRedemptionDeliverResponse } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import type {
  CashierRedemptionRepository,
  CashierRedemptionTransaction,
} from './redemptions-cashier.repository.ts';
import {
  CashierRedemptionError,
  createCashierRedemptionService,
} from './redemptions-cashier.service.ts';

const staffId = '00000000-0000-4000-8000-000000000010';
const customerId = '00000000-0000-4000-8000-000000000011';
const merchantId = '00000000-0000-4000-8000-000000000012';
const rewardId = '00000000-0000-4000-8000-000000000013';
const redemptionId = '00000000-0000-4000-8000-000000000014';
const baseNow = new Date('2026-12-12T15:05:00.000Z');
const expiresAt = new Date('2026-12-12T15:15:00.000Z');

function createFakeTransaction(
  overrides: Partial<CashierRedemptionTransaction> = {},
): CashierRedemptionTransaction {
  return {
    lockVerifiedStaff: vi.fn().mockResolvedValue({ id: staffId }),
    lockActiveMerchantMember: vi.fn().mockResolvedValue(true),
    isMember: vi.fn().mockResolvedValue(false),
    expireMerchantPending: vi.fn().mockResolvedValue(undefined),
    listPending: vi.fn().mockResolvedValue([
      {
        id: redemptionId,
        rewardId,
        rewardName: 'Café con leche',
        stampCost: 3,
        customerName: 'Ana María Pérez',
        createdAt: new Date('2026-12-12T15:00:00.000Z'),
        expiresAt,
      },
    ]),
    findPendingByCode: vi.fn().mockResolvedValue({
      id: redemptionId,
      customerId,
      customerName: 'Ana María Pérez',
      rewardId,
      rewardName: 'Café con leche',
      stampCost: 3,
      code: '482913',
      expiresAt,
    }),
    lockPendingByCode: vi.fn().mockResolvedValue({
      id: redemptionId,
      customerId,
      merchantId,
      rewardId,
      stampCost: 3,
      code: '482913',
      status: 'pending',
      expiresAt,
    }),
    findLatestByCode: vi.fn().mockResolvedValue(undefined),
    findDetails: vi.fn().mockResolvedValue({
      customerName: 'Ana María Pérez',
      rewardName: 'Café con leche',
    }),
    markExpiredById: vi.fn().mockResolvedValue(undefined),
    lockExpiringStamps: vi
      .fn()
      .mockResolvedValue([{ id: 'stamp-1' }, { id: 'stamp-2' }, { id: 'stamp-3' }]),
    markDeliveredById: vi.fn().mockResolvedValue(true),
    consumeStamps: vi.fn().mockResolvedValue(3),
    findReplay: vi.fn().mockResolvedValue(undefined),
    saveReplay: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function setup(
  txOverrides: Partial<CashierRedemptionTransaction> = {},
  options?: { now?: () => Date },
) {
  const tx = createFakeTransaction(txOverrides);
  const repository: CashierRedemptionRepository = {
    transaction: (run) => run(tx),
  };
  const logger = { info: vi.fn() };
  const service = createCashierRedemptionService({
    repository,
    logger,
    now: options?.now ?? (() => baseNow),
  });
  return { service, tx, logger };
}

describe('servicio de entrega de canjes en caja', () => {
  it('rn07 lista pendientes del comercio venciendo al leer, con solo el nombre de pila y sin código', async () => {
    const expireMerchantPending = vi.fn().mockResolvedValue(undefined);
    const listPending = vi.fn().mockResolvedValue([
      {
        id: redemptionId,
        rewardId,
        rewardName: 'Café con leche',
        stampCost: 3,
        customerName: 'Ana María Pérez',
        createdAt: new Date('2026-12-12T15:00:00.000Z'),
        expiresAt,
      },
    ]);
    const { service } = setup({ expireMerchantPending, listPending });

    const result = await service.listPending(staffId, merchantId.toUpperCase());

    expect(expireMerchantPending).toHaveBeenCalledWith(merchantId, baseNow);
    expect(listPending).toHaveBeenCalledWith(merchantId, 50);
    expect(result.items).toEqual([
      {
        id: redemptionId,
        reward: { id: rewardId, name: 'Café con leche' },
        stampCost: 3,
        customerFirstName: 'Ana',
        createdAt: '2026-12-12T15:00:00.000Z',
        expiresAt: '2026-12-12T15:15:00.000Z',
      },
    ]);
    expect('code' in (result.items[0] as Record<string, unknown>)).toBe(false);

    // Lista vacía y rechazos por sesión/comercio en listPending.
    const { service: empty } = setup({ listPending: vi.fn().mockResolvedValue([]) });
    expect(await empty.listPending(staffId, merchantId)).toEqual({ items: [] });

    const { service: unauthList } = setup({
      lockVerifiedStaff: vi.fn().mockResolvedValue(undefined),
    });
    await expect(unauthList.listPending(staffId, merchantId)).rejects.toMatchObject({
      reason: 'unauthenticated',
    });

    const { service: missingMerchantList } = setup({
      lockActiveMerchantMember: vi.fn().mockResolvedValue(false),
    });
    await expect(missingMerchantList.listPending(staffId, merchantId)).rejects.toMatchObject({
      reason: 'merchant_not_found',
    });
  });

  it('rn07 y rn08 resuelven preview venciendo al leer, mostrando solo nombre de pila y rechazando inexistente, permisos y autoentrega', async () => {
    const expireMerchantPending = vi.fn().mockResolvedValue(undefined);
    const { service } = setup({ expireMerchantPending });
    const preview = await service.preview(staffId, merchantId.toUpperCase(), '482913');
    expect(expireMerchantPending).toHaveBeenCalledWith(merchantId, baseNow);
    expect(preview).toEqual({
      id: redemptionId,
      code: '482913',
      reward: { id: rewardId, name: 'Café con leche' },
      stampCost: 3,
      customerFirstName: 'Ana',
      expiresAt: '2026-12-12T15:15:00.000Z',
    });

    const { service: unauthPreview } = setup({
      lockVerifiedStaff: vi.fn().mockResolvedValue(undefined),
    });
    await expect(unauthPreview.preview(staffId, merchantId, '482913')).rejects.toMatchObject({
      reason: 'unauthenticated',
    });

    const { service: missingMerchantPreview } = setup({
      lockActiveMerchantMember: vi.fn().mockResolvedValue(false),
    });
    await expect(
      missingMerchantPreview.preview(staffId, merchantId, '482913'),
    ).rejects.toMatchObject({ reason: 'merchant_not_found' });

    const { service: missing } = setup({ findPendingByCode: vi.fn().mockResolvedValue(undefined) });
    await expect(missing.preview(staffId, merchantId, '999999')).rejects.toMatchObject({
      reason: 'redemption_code_invalid',
    });

    const { service: self } = setup({
      findPendingByCode: vi.fn().mockResolvedValue({
        id: redemptionId,
        customerId: staffId,
        customerName: 'Bruno',
        rewardId,
        rewardName: 'Café con leche',
        stampCost: 3,
        code: '482913',
        expiresAt,
      }),
    });
    await expect(self.preview(staffId, merchantId, '482913')).rejects.toMatchObject({
      reason: 'member_cannot_redeem',
    });

    const { service: member } = setup({ isMember: vi.fn().mockResolvedValue(true) });
    await expect(member.preview(staffId, merchantId, '482913')).rejects.toMatchObject({
      reason: 'member_cannot_redeem',
    });
  });

  it('rn07 y rn09 entregan el canje descontando los sellos bloqueados y auditan sin exponer el código', async () => {
    const lockVerifiedStaff = vi.fn().mockResolvedValue({ id: staffId });
    const lockExpiringStamps = vi
      .fn()
      .mockResolvedValue([{ id: 's-1' }, { id: 's-2' }, { id: 's-3' }]);
    const markDeliveredById = vi.fn().mockResolvedValue(true);
    const consumeStamps = vi.fn().mockResolvedValue(3);
    const { service, logger } = setup({
      lockVerifiedStaff,
      lockExpiringStamps,
      markDeliveredById,
      consumeStamps,
    });

    const delivered = await service.deliver(staffId, merchantId, '482913', undefined);

    expect(lockVerifiedStaff).toHaveBeenCalledWith(staffId, { forUpdate: false });
    expect(lockExpiringStamps).toHaveBeenCalledWith(customerId, merchantId, 3, baseNow);
    expect(markDeliveredById).toHaveBeenCalledWith(redemptionId, staffId, baseNow);
    expect(consumeStamps).toHaveBeenCalledWith(['s-1', 's-2', 's-3'], redemptionId);
    expect(delivered).toEqual({
      id: redemptionId,
      merchantId,
      reward: { id: rewardId, name: 'Café con leche' },
      stampCost: 3,
      customerFirstName: 'Ana',
      status: 'delivered',
      deliveredAt: baseNow.toISOString(),
      deliveredBy: staffId,
      consumedStamps: 3,
    });
    expect(logger.info).toHaveBeenCalledTimes(1);
    const logged = logger.info.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(logged.event).toBe('redemption.delivered');
    expect(JSON.stringify(logged)).not.toContain('482913');
  });

  it('rn07 sin saldo al entregar persiste expired en base y luego lanza insufficient_stamps sin auditar', async () => {
    const markExpiredById = vi.fn().mockResolvedValue(undefined);
    const markDeliveredById = vi.fn().mockResolvedValue(true);
    const consumeStamps = vi.fn().mockResolvedValue(0);
    const { service, logger } = setup({
      lockExpiringStamps: vi.fn().mockResolvedValue([{ id: 's-1' }, { id: 's-2' }]),
      markExpiredById,
      markDeliveredById,
      consumeStamps,
    });

    const caught = await service
      .deliver(staffId, merchantId, '482913', undefined)
      .catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(CashierRedemptionError);
    expect(caught).toMatchObject({ reason: 'insufficient_stamps' });
    expect(markExpiredById).toHaveBeenCalledWith(redemptionId);
    expect(markDeliveredById).not.toHaveBeenCalled();
    expect(consumeStamps).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn07 si el pendiente ya venció al entregar persiste expired y luego lanza redemption_expired', async () => {
    const markExpiredById = vi.fn().mockResolvedValue(undefined);
    const markDeliveredById = vi.fn().mockResolvedValue(true);
    const { service, logger } = setup(
      { markExpiredById, markDeliveredById },
      { now: () => expiresAt },
    );

    const caught = await service
      .deliver(staffId, merchantId, '482913', undefined)
      .catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(CashierRedemptionError);
    expect(caught).toMatchObject({ reason: 'redemption_expired' });
    expect(markExpiredById).toHaveBeenCalledWith(redemptionId);
    expect(markDeliveredById).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn07 aplica Idempotency-Key en deliver con FOR UPDATE, replay sin auditar y conflicto 422', async () => {
    const savedResponse: CashierRedemptionDeliverResponse = {
      id: redemptionId,
      merchantId,
      reward: { id: rewardId, name: 'Café con leche' },
      stampCost: 3,
      customerFirstName: 'Ana',
      status: 'delivered',
      deliveredAt: baseNow.toISOString(),
      deliveredBy: staffId,
      consumedStamps: 3,
    };
    const expectedHash = createHash('sha256').update('482913').digest('hex');
    const expectedRoute = `POST /api/v1/merchants/${merchantId}/redemptions/deliver`;
    const expectedCutoff = new Date(baseNow.getTime() - 86_400_000);

    const lockVerifiedStaff = vi.fn().mockResolvedValue({ id: staffId });
    const findReplay = vi
      .fn()
      .mockResolvedValue({ requestHash: expectedHash, response: savedResponse });
    const lockPendingByCode = vi.fn();
    const { service: replayService, logger: replayLogger } = setup({
      lockVerifiedStaff,
      findReplay,
      lockPendingByCode,
    });

    const replayed = await replayService.deliver(staffId, merchantId, '482913', 'entrega-key-1');
    expect(replayed).toEqual(savedResponse);
    expect(lockVerifiedStaff).toHaveBeenCalledWith(staffId, { forUpdate: true });
    expect(findReplay).toHaveBeenCalledWith(
      { userId: staffId, route: expectedRoute, key: 'entrega-key-1' },
      expectedCutoff,
    );
    expect(lockPendingByCode).not.toHaveBeenCalled();
    expect(replayLogger.info).not.toHaveBeenCalled();

    const { service: conflictService } = setup({
      findReplay: vi.fn().mockResolvedValue({ requestHash: 'otro-hash', response: savedResponse }),
    });
    await expect(
      conflictService.deliver(staffId, merchantId, '482913', 'entrega-key-1'),
    ).rejects.toMatchObject({ reason: 'idempotency_conflict' });

    const saveReplay = vi.fn().mockResolvedValue(undefined);
    const { service: saveService } = setup({ saveReplay });
    const created = await saveService.deliver(staffId, merchantId, '482913', 'entrega-key-2');
    expect(saveReplay).toHaveBeenCalledWith(
      { userId: staffId, route: expectedRoute, key: 'entrega-key-2' },
      expectedHash,
      created,
      baseNow,
    );
  });

  it('rn07, rn08, rn22, rn24 y rn27 rechazan estados inválidos, carreras atómicas y permisos revocados', async () => {
    const cases: [string, Partial<CashierRedemptionTransaction>, string][] = [
      [
        'staff inactivo o sin verificar',
        { lockVerifiedStaff: vi.fn().mockResolvedValue(undefined) },
        'unauthenticated',
      ],
      [
        'comercio desactivado o membresía revocada',
        { lockActiveMerchantMember: vi.fn().mockResolvedValue(false) },
        'merchant_not_found',
      ],
      [
        'código inexistente en el comercio',
        {
          lockPendingByCode: vi.fn().mockResolvedValue(undefined),
          findLatestByCode: vi.fn().mockResolvedValue(undefined),
        },
        'redemption_code_invalid',
      ],
      [
        'canje ya entregado',
        {
          lockPendingByCode: vi.fn().mockResolvedValue(undefined),
          findLatestByCode: vi.fn().mockResolvedValue({ id: redemptionId, status: 'delivered' }),
        },
        'redemption_already_delivered',
      ],
      [
        'canje ya cancelado',
        {
          lockPendingByCode: vi.fn().mockResolvedValue(undefined),
          findLatestByCode: vi.fn().mockResolvedValue({ id: redemptionId, status: 'cancelled' }),
        },
        'redemption_already_cancelled',
      ],
      [
        'canje ya vencido en base',
        {
          lockPendingByCode: vi.fn().mockResolvedValue(undefined),
          findLatestByCode: vi.fn().mockResolvedValue({ id: redemptionId, status: 'expired' }),
        },
        'redemption_expired',
      ],
      [
        'autoentrega (RN-08)',
        {
          lockPendingByCode: vi.fn().mockResolvedValue({
            id: redemptionId,
            customerId: staffId,
            merchantId,
            rewardId,
            stampCost: 3,
            code: '482913',
            status: 'pending',
            expiresAt,
          }),
        },
        'member_cannot_redeem',
      ],
      [
        'cliente que es miembro del comercio (RN-08)',
        { isMember: vi.fn().mockResolvedValue(true) },
        'member_cannot_redeem',
      ],
      [
        'carrera atómica en markDeliveredById',
        { markDeliveredById: vi.fn().mockResolvedValue(false) },
        'redemption_expired',
      ],
    ];

    for (const [, overrides, expectedReason] of cases) {
      const { service, logger } = setup(overrides);
      await expect(service.deliver(staffId, merchantId, '482913', undefined)).rejects.toMatchObject(
        { reason: expectedReason },
      );
      expect(logger.info).not.toHaveBeenCalled();
    }
  });
});
