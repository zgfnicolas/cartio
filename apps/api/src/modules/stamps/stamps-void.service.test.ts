import { describe, expect, it, vi } from 'vitest';
import {
  createVisitVoidService,
  VisitVoidError,
  type VisitVoidContext,
} from './stamps-void.service.ts';

function setup() {
  const now = new Date('2026-12-05T12:00:00.000Z');
  const visits = {
    lockVerifiedOwner: vi
      .fn<VisitVoidContext['visits']['lockVerifiedOwner']>()
      .mockResolvedValue(true),
    lockVisit: vi.fn<VisitVoidContext['visits']['lockVisit']>().mockResolvedValue({
      createdAt: new Date(now.getTime() - 60_000),
      voided: false,
    }),
    lockOwnedMerchant: vi
      .fn<VisitVoidContext['visits']['lockOwnedMerchant']>()
      .mockResolvedValue(true),
    lockStamp: vi
      .fn<VisitVoidContext['visits']['lockStamp']>()
      .mockResolvedValue({ id: 'stamp', redemptionId: null, voidedAt: null }),
    voidStamp: vi.fn<VisitVoidContext['visits']['voidStamp']>().mockResolvedValue(true),
    voidVisit: vi.fn<VisitVoidContext['visits']['voidVisit']>().mockResolvedValue(true),
  };
  const reviews = {
    flagVoidedVisitReview: vi
      .fn<VisitVoidContext['reviews']['flagVoidedVisitReview']>()
      .mockResolvedValue(undefined),
  };
  const logger = { info: vi.fn() };
  const service = createVisitVoidService({
    transaction: (run) => run({ visits, reviews }),
    logger,
    now: () => now,
  });
  return { now, service, visits, reviews, logger };
}

describe('anular una visita', () => {
  it('rn25 aplica el mismo instante al sello, la visita y la denuncia', async () => {
    const { now, service, visits, reviews, logger } = setup();
    const response = await service.voidVisit('owner', 'merchant', 'visit', 'Motivo de prueba');
    expect(response).toEqual({ visitId: 'visit', voidedAt: now.toISOString() });
    expect(visits.voidStamp).toHaveBeenCalledExactlyOnceWith('stamp', now);
    expect(visits.voidVisit).toHaveBeenCalledExactlyOnceWith(
      'visit',
      'owner',
      'Motivo de prueba',
      now,
    );
    expect(reviews.flagVoidedVisitReview).toHaveBeenCalledExactlyOnceWith(
      'visit',
      'owner',
      'Motivo de prueba',
      now,
    );
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      { event: 'visit.voided', visitId: 'visit', merchantId: 'merchant', ownerId: 'owner' },
      expect.any(String),
    );
  });

  it('rn25 conserva la visita y el sello si el canje ya consumió el sello bloqueado', async () => {
    const { service, visits, reviews, logger } = setup();
    visits.lockStamp.mockResolvedValueOnce({
      id: 'stamp',
      redemptionId: 'redemption',
      voidedAt: null,
    });
    await expect(
      service.voidVisit('owner', 'merchant', 'visit', 'Motivo de prueba'),
    ).rejects.toEqual(new VisitVoidError('stamp_already_consumed'));
    expect(visits.voidStamp).not.toHaveBeenCalled();
    expect(visits.voidVisit).not.toHaveBeenCalled();
    expect(reviews.flagVoidedVisitReview).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
