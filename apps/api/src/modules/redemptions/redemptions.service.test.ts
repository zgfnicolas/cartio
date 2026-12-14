import { createHash } from 'node:crypto';
import type { RedemptionResponse } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import type {
  RedemptionRecord,
  RedemptionRepository,
  RedemptionTransaction,
} from './redemptions.repository.ts';
import { createRedemptionService, RedemptionError } from './redemptions.service.ts';

const customerId = '00000000-0000-4000-8000-000000000001';
const merchantId = '00000000-0000-4000-8000-000000000002';
const rewardId = '00000000-0000-4000-8000-000000000003';
const redemptionId = '00000000-0000-4000-8000-000000000004';
const baseNow = new Date('2026-12-12T15:00:00.000Z');

const sampleRecord = (overrides: Partial<RedemptionRecord> = {}): RedemptionRecord => ({
  id: redemptionId,
  merchantId,
  merchantName: 'Cafetería Andén',
  rewardId,
  rewardName: 'Café con leche',
  stampCost: 8,
  code: '123456',
  status: 'cancelled',
  createdAt: baseNow,
  cursorCreatedAt: '2026-12-12T15:00:00.000000Z',
  expiresAt: new Date('2026-12-12T15:15:00.000Z'),
  deliveredAt: null,
  cancelledAt: new Date('2026-12-12T15:05:00.000Z'),
  ...overrides,
});

function createFakeTransaction(
  overrides: Partial<RedemptionTransaction> = {},
): RedemptionTransaction {
  return {
    lockVerifiedCustomer: vi.fn().mockResolvedValue({ id: customerId }),
    findReward: vi.fn().mockResolvedValue({
      id: rewardId,
      merchantId,
      name: 'Café con leche',
      stampCost: 8,
      active: true,
    }),
    lockMerchant: vi.fn().mockResolvedValue({
      id: merchantId,
      name: 'Cafetería Andén',
      active: true,
    }),
    isMember: vi.fn().mockResolvedValue(false),
    expireCustomerMerchantPending: vi.fn().mockResolvedValue(undefined),
    hasActivePending: vi.fn().mockResolvedValue(false),
    countAvailableStamps: vi.fn().mockResolvedValue(8),
    listPendingCodes: vi.fn().mockResolvedValue([]),
    createPending: vi.fn().mockResolvedValue({
      id: redemptionId,
      createdAt: baseNow,
      expiresAt: new Date('2026-12-12T15:15:00.000Z'),
    }),
    findReplay: vi.fn().mockResolvedValue(undefined),
    saveReplay: vi.fn().mockResolvedValue(undefined),
    lockCustomerRedemption: vi.fn().mockResolvedValue({
      id: redemptionId,
      merchantId,
      rewardId,
      stampCost: 8,
      code: '123456',
      status: 'pending',
      createdAt: baseNow,
      expiresAt: new Date('2026-12-12T15:15:00.000Z'),
      deliveredAt: null,
      cancelledAt: null,
    }),
    markExpiredById: vi.fn().mockResolvedValue(undefined),
    markCancelledById: vi.fn().mockResolvedValue(true),
    findByIdForCustomer: vi.fn().mockResolvedValue(sampleRecord()),
    expireCustomerPending: vi.fn().mockResolvedValue(undefined),
    listForCustomer: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

function setup(
  txOverrides: Partial<RedemptionTransaction> = {},
  options?: {
    now?: () => Date;
    generateCode?: () => string;
    consumeRedemptionRequest?: (customerId: string) => void;
  },
) {
  const tx = createFakeTransaction(txOverrides);
  const repository: RedemptionRepository = {
    transaction: (run) => run(tx),
  };
  const logger = { info: vi.fn() };
  const consumeRedemptionRequest = vi.fn(options?.consumeRedemptionRequest ?? (() => undefined));
  const service = createRedemptionService({
    repository,
    consumeRedemptionRequest,
    logger,
    now: options?.now ?? (() => baseNow),
    ...(options?.generateCode ? { generateCode: options.generateCode } : {}),
  });
  return { service, tx, logger, consumeRedemptionRequest };
}

describe('servicio de canjes del cliente', () => {
  it('rn07 evita códigos repetidos entre pendientes del comercio y audita sin loguear el código', async () => {
    const generateCode = vi
      .fn<() => string>()
      .mockReturnValueOnce('111111')
      .mockReturnValueOnce('222222');
    const lockVerifiedCustomer = vi.fn().mockResolvedValue({ id: customerId });
    const { service, logger, consumeRedemptionRequest } = setup(
      { listPendingCodes: vi.fn().mockResolvedValue(['111111']), lockVerifiedCustomer },
      { generateCode },
    );

    const created = await service.request(customerId, rewardId, undefined);

    expect(consumeRedemptionRequest).toHaveBeenCalledWith(customerId);
    expect(lockVerifiedCustomer).toHaveBeenCalledWith(customerId, { forUpdate: false });
    expect(created.code).toBe('222222');
    expect(created.stampCost).toBe(8);
    expect(created.expiresAt).toBe('2026-12-12T15:15:00.000Z');
    expect(logger.info).toHaveBeenCalledTimes(1);
    const loggedFields = logger.info.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(loggedFields.event).toBe('redemption.requested');
    expect(JSON.stringify(loggedFields)).not.toContain('222222');
  });

  it('rn07 genera un código de 6 dígitos por defecto cuando no se inyecta generador', async () => {
    const { service } = setup();
    const created = await service.request(customerId, rewardId, undefined);
    expect(created.code).toMatch(/^[0-9]{6}$/);
  });

  it('rn07 falla con code_generation_failed si todos los intentos de código chocan', async () => {
    const { service } = setup(
      { listPendingCodes: vi.fn().mockResolvedValue(['999999']) },
      { generateCode: () => '999999' },
    );

    await expect(service.request(customerId, rewardId, undefined)).rejects.toMatchObject({
      reason: 'code_generation_failed',
    });
  });

  it('rn07 usa lock FOR UPDATE con Idempotency-Key, devuelve replay sin auditar, guarda replay y rechaza conflicto', async () => {
    const savedResponse: RedemptionResponse = {
      id: redemptionId,
      merchant: { id: merchantId, name: 'Cafetería Andén' },
      reward: { id: rewardId, name: 'Café con leche' },
      stampCost: 8,
      code: '654321',
      status: 'pending',
      createdAt: baseNow.toISOString(),
      expiresAt: '2026-12-12T15:15:00.000Z',
      deliveredAt: null,
      cancelledAt: null,
    };
    const expectedHash = createHash('sha256').update(rewardId).digest('hex');
    const expectedCutoff = new Date(baseNow.getTime() - 86_400_000);

    // Replay coincidente: bloquea FOR UPDATE, devuelve respuesta guardada y no audita.
    const lockVerifiedCustomer = vi.fn().mockResolvedValue({ id: customerId });
    const findReplay = vi
      .fn()
      .mockResolvedValue({ requestHash: expectedHash, response: savedResponse });
    const findReward = vi.fn();
    const { service: replayService, logger: replayLogger } = setup({
      lockVerifiedCustomer,
      findReplay,
      findReward,
    });
    const replayed = await replayService.request(customerId, rewardId.toUpperCase(), 'clave-1234');
    expect(replayed).toEqual(savedResponse);
    expect(lockVerifiedCustomer).toHaveBeenCalledWith(customerId, { forUpdate: true });
    expect(findReplay).toHaveBeenCalledWith(
      { userId: customerId, route: 'POST /api/v1/me/redemptions', key: 'clave-1234' },
      expectedCutoff,
    );
    expect(findReward).not.toHaveBeenCalled();
    expect(replayLogger.info).not.toHaveBeenCalled();

    // Conflicto de hash → idempotency_conflict.
    const { service: conflictService } = setup({
      findReplay: vi.fn().mockResolvedValue({ requestHash: 'otro-hash', response: savedResponse }),
    });
    await expect(conflictService.request(customerId, rewardId, 'clave-1234')).rejects.toMatchObject(
      { reason: 'idempotency_conflict' },
    );

    // Pedido nuevo con clave → persiste en saveReplay.
    const saveReplay = vi.fn().mockResolvedValue(undefined);
    const { service: saveService } = setup({ saveReplay }, { generateCode: () => '654321' });
    const created = await saveService.request(customerId, rewardId, 'clave-nueva');
    expect(saveReplay).toHaveBeenCalledWith(
      { userId: customerId, route: 'POST /api/v1/me/redemptions', key: 'clave-nueva' },
      expectedHash,
      created,
      baseNow,
    );
  });

  it('rn06, rn07, rn08, rn22, rn24, rn25, rn26 y rn27 rechazan los casos inválidos en request', async () => {
    const cases: [string, Partial<RedemptionTransaction>, string][] = [
      [
        'cliente inactivo o sin verificar',
        { lockVerifiedCustomer: vi.fn().mockResolvedValue(undefined) },
        'unauthenticated',
      ],
      [
        'recompensa inexistente antes del lock',
        { findReward: vi.fn().mockResolvedValue(undefined) },
        'not_found',
      ],
      [
        'comercio inexistente al bloquear',
        { lockMerchant: vi.fn().mockResolvedValue(undefined) },
        'not_found',
      ],
      [
        'comercio desactivado',
        { lockMerchant: vi.fn().mockResolvedValue({ id: merchantId, name: 'X', active: false }) },
        'merchant_inactive',
      ],
      [
        'recompensa desaparecida tras bloquear el comercio',
        {
          findReward: vi
            .fn()
            .mockResolvedValueOnce({
              id: rewardId,
              merchantId,
              name: 'Café',
              stampCost: 8,
              active: true,
            })
            .mockResolvedValueOnce(undefined),
        },
        'not_found',
      ],
      [
        'recompensa desactivada',
        {
          findReward: vi.fn().mockResolvedValue({
            id: rewardId,
            merchantId,
            name: 'Café',
            stampCost: 8,
            active: false,
          }),
        },
        'reward_inactive',
      ],
      [
        'miembro del comercio',
        { isMember: vi.fn().mockResolvedValue(true) },
        'member_cannot_redeem',
      ],
      [
        'pendiente vigente en el comercio',
        { hasActivePending: vi.fn().mockResolvedValue(true) },
        'pending_redemption_exists',
      ],
      [
        'saldo insuficiente',
        { countAvailableStamps: vi.fn().mockResolvedValue(7) },
        'insufficient_stamps',
      ],
    ];

    for (const [, overrides, expectedReason] of cases) {
      const { service, logger } = setup(overrides);
      await expect(service.request(customerId, rewardId, undefined)).rejects.toMatchObject({
        reason: expectedReason,
      });
      expect(logger.info).not.toHaveBeenCalled();
    }
  });

  it('rn07 consulta el detalle venciendo al leer y rechaza canjes inexistentes con not_found', async () => {
    const markExpiredById = vi.fn().mockResolvedValue(undefined);
    const findByIdForCustomer = vi.fn().mockResolvedValue(sampleRecord({ status: 'expired' }));
    const { service } = setup({ markExpiredById, findByIdForCustomer });

    const detail = await service.getForCustomer(customerId, redemptionId.toUpperCase());

    expect(markExpiredById).toHaveBeenCalledWith(redemptionId, customerId, baseNow);
    expect(findByIdForCustomer).toHaveBeenCalledWith(redemptionId, customerId);
    expect(detail.status).toBe('expired');

    const { service: missingService } = setup({
      findByIdForCustomer: vi.fn().mockResolvedValue(undefined),
    });
    await expect(missingService.getForCustomer(customerId, redemptionId)).rejects.toMatchObject({
      reason: 'not_found',
    });
  });

  it('rn07 lista canjes venciendo al leer, normalizando merchantId y armando nextCursor con limit + 1', async () => {
    const first = sampleRecord({ id: redemptionId, status: 'pending', cancelledAt: null });
    const second = sampleRecord({
      id: '00000000-0000-4000-8000-000000000005',
      cursorCreatedAt: '2026-12-12T14:59:00.000000Z',
    });
    const expireCustomerPending = vi.fn().mockResolvedValue(undefined);
    const listForCustomer = vi.fn().mockResolvedValue([first, second]);
    const { service } = setup({ expireCustomerPending, listForCustomer });

    const page = await service.listForCustomer(customerId, {
      merchantId: merchantId.toUpperCase(),
      status: 'pending',
      limit: 1,
    });

    expect(expireCustomerPending).toHaveBeenCalledWith(customerId, baseNow);
    expect(listForCustomer).toHaveBeenCalledWith(
      customerId,
      { merchantId, status: 'pending' },
      undefined,
      2,
    );
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeTruthy();

    // Sin fila extra → nextCursor null.
    const { service: lastPageService } = setup({
      listForCustomer: vi.fn().mockResolvedValue([first]),
    });
    const lastPage = await lastPageService.listForCustomer(customerId, { limit: 1 });
    expect(lastPage.nextCursor).toBeNull();
  });

  it('rechaza un cursor manipulado en listForCustomer con invalid_cursor', async () => {
    const { service } = setup();

    await expect(
      service.listForCustomer(customerId, { cursor: 'no-es-cursor', limit: 20 }),
    ).rejects.toMatchObject({ reason: 'invalid_cursor' });
  });

  it('rn07 cancela un canje pendiente vigente y registra auditoría post-commit sin código', async () => {
    const markCancelledById = vi.fn().mockResolvedValue(true);
    const { service, logger } = setup({ markCancelledById });

    const cancelled = await service.cancel(customerId, redemptionId.toUpperCase());

    expect(markCancelledById).toHaveBeenCalledWith(redemptionId, baseNow);
    expect(cancelled.status).toBe('cancelled');
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info.mock.calls[0]?.[0]).toEqual({
      event: 'redemption.cancelled',
      redemptionId,
      merchantId,
      customerId,
    });
  });

  it('rn07 al cancelar un canje ya vencido persiste expired dentro de la transacción y luego lanza RedemptionError', async () => {
    const afterExpiry = new Date('2026-12-12T15:15:00.000Z');
    const markExpiredById = vi.fn().mockResolvedValue(undefined);
    const markCancelledById = vi.fn().mockResolvedValue(true);
    const { service, logger } = setup(
      { markExpiredById, markCancelledById },
      { now: () => afterExpiry },
    );

    const error = await service.cancel(customerId, redemptionId).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RedemptionError);
    expect(error).toMatchObject({ reason: 'redemption_expired' });
    expect(markExpiredById).toHaveBeenCalledWith(redemptionId, customerId, afterExpiry);
    expect(markCancelledById).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn07, rn22 y rn27 rechazan cancelaciones inválidas, estados terminales y carrera atómica', async () => {
    const cases: [string, Partial<RedemptionTransaction>, string][] = [
      [
        'cliente inactivo o sin verificar',
        { lockVerifiedCustomer: vi.fn().mockResolvedValue(undefined) },
        'unauthenticated',
      ],
      [
        'canje inexistente o ajeno',
        { lockCustomerRedemption: vi.fn().mockResolvedValue(undefined) },
        'not_found',
      ],
      [
        'ya entregado',
        {
          lockCustomerRedemption: vi.fn().mockResolvedValue({
            id: redemptionId,
            merchantId,
            rewardId,
            stampCost: 8,
            code: '123456',
            status: 'delivered',
            createdAt: baseNow,
            expiresAt: new Date('2026-12-12T15:15:00.000Z'),
            deliveredAt: baseNow,
            cancelledAt: null,
          }),
        },
        'redemption_already_delivered',
      ],
      [
        'ya cancelado',
        {
          lockCustomerRedemption: vi.fn().mockResolvedValue({
            id: redemptionId,
            merchantId,
            rewardId,
            stampCost: 8,
            code: '123456',
            status: 'cancelled',
            createdAt: baseNow,
            expiresAt: new Date('2026-12-12T15:15:00.000Z'),
            deliveredAt: null,
            cancelledAt: baseNow,
          }),
        },
        'redemption_already_cancelled',
      ],
      [
        'ya vencido en base',
        {
          lockCustomerRedemption: vi.fn().mockResolvedValue({
            id: redemptionId,
            merchantId,
            rewardId,
            stampCost: 8,
            code: '123456',
            status: 'expired',
            createdAt: baseNow,
            expiresAt: new Date('2026-12-12T15:15:00.000Z'),
            deliveredAt: null,
            cancelledAt: null,
          }),
        },
        'redemption_expired',
      ],
      [
        'carrera atómica en markCancelledById',
        { markCancelledById: vi.fn().mockResolvedValue(false) },
        'redemption_expired',
      ],
    ];

    for (const [, overrides, expectedReason] of cases) {
      const { service, logger } = setup(overrides);
      await expect(service.cancel(customerId, redemptionId)).rejects.toMatchObject({
        reason: expectedReason,
      });
      expect(logger.info).not.toHaveBeenCalled();
    }
  });
});
