import { describe, expect, it, vi } from 'vitest';
import type { VisitHistoryRepository } from './stamps-history.repository.ts';
import {
  createVisitHistoryService,
  InvalidVisitHistoryCursorError,
} from './stamps-history.service.ts';

const id = '10000000-0000-4000-8000-000000000001';
const merchantId = '10000000-0000-4000-8000-000000000002';
const customerId = '10000000-0000-4000-8000-000000000003';
const row = {
  id,
  merchantId,
  merchantName: 'Café del barrio',
  createdAt: new Date('2026-01-04T01:00:00.123Z'),
  cursorCreatedAt: '2026-01-04T01:00:00.123456Z',
  businessDate: '2026-01-03',
  voided: true,
  method: 'customer_shows' as const,
  voidReason: 'sumó dos veces por error',
  customerName: 'Sofía Ramírez',
  customerDeactivatedAt: null,
  staffName: 'Carla Ibáñez',
  staffDeactivatedAt: null,
  hasReview: false,
  stampRedeemed: false,
};

describe('historial de visitas', () => {
  it('rn25 devuelve la visita anulada y conserva la precisión del cursor', async () => {
    const list = vi.fn<VisitHistoryRepository['list']>().mockResolvedValue([row, row]);
    const service = createVisitHistoryService({ list });
    const page = await service.listCustomer(customerId, { limit: 1 });
    expect(list).toHaveBeenCalledWith({ customerId }, undefined, 2, undefined);
    expect(page.items).toEqual([
      {
        visitId: id,
        merchant: { id: merchantId, name: row.merchantName },
        createdAt: row.createdAt.toISOString(),
        businessDate: row.businessDate,
        voided: true,
      },
    ]);
    const cursor = page.nextCursor!;
    list.mockResolvedValue([]);
    await expect(service.listCustomer(customerId, { limit: 1, cursor })).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    expect(list).toHaveBeenLastCalledWith(
      { customerId },
      { id, createdAt: row.cursorCreatedAt },
      2,
      undefined,
    );
  });

  it('devuelve la última página del comercio sin cursor', async () => {
    const list = vi.fn<VisitHistoryRepository['list']>().mockResolvedValue([row]);
    const service = createVisitHistoryService({ list });
    await expect(service.listMerchant(merchantId, { limit: 1 })).resolves.toEqual({
      items: [
        {
          visitId: id,
          createdAt: row.createdAt.toISOString(),
          businessDate: row.businessDate,
          voided: true,
          customerName: 'Sofía R.',
          method: 'customer_shows',
          staffName: 'Carla I.',
          hasReview: false,
          stampRedeemed: false,
          voidReason: row.voidReason,
        },
      ],
      nextCursor: null,
    });
    expect(list).toHaveBeenCalledWith({ merchantId }, undefined, 2, undefined);
  });

  it('rn25 pide solo las visitas de las últimas 24 h según el reloj del servidor', async () => {
    const list = vi.fn<VisitHistoryRepository['list']>().mockResolvedValue([]);
    const now = new Date('2026-01-05T12:00:00.000Z');
    const service = createVisitHistoryService({ list }, () => now);
    await service.listMerchant(merchantId, { limit: 20, window: '24h' });
    expect(list).toHaveBeenCalledWith(
      { merchantId },
      undefined,
      21,
      new Date('2026-01-04T12:00:00.000Z'),
    );
  });

  it('rechaza un cursor inválido antes de consultar las visitas', async () => {
    const list = vi.fn<VisitHistoryRepository['list']>();
    const service = createVisitHistoryService({ list });
    await expect(
      service.listMerchant(merchantId, { limit: 1, cursor: 'inválido' }),
    ).rejects.toThrow(InvalidVisitHistoryCursorError);
    expect(list).not.toHaveBeenCalled();
  });
});
