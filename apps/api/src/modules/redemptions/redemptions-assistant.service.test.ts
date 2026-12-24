import { describe, expect, it, vi } from 'vitest';
import { createRedemptionsAssistantService } from './redemptions-assistant.service.ts';

describe('createRedemptionsAssistantService (#332)', () => {
  it('rn24, rn26 y rn30 normaliza query, omite filtros vacíos y calcula el resumen de puntaje del producto', async () => {
    const findActiveRewards = vi.fn().mockResolvedValue([
      {
        rewardId: 'r1',
        name: 'Cortado gratis',
        description: null,
        stampCost: 5,
        merchantId: 'm1',
        merchantSlug: 'cafe-sur',
        merchantName: 'Café Sur',
        merchantTypeSlug: 'cafe',
        menuItemId: 'i1',
        menuItemName: 'Cortado',
        menuItemPriceCents: 2500,
        menuItemScoreSum: 18,
        menuItemReviewCount: 4,
        menuItemAdjustedScore: 4.4,
        categoryName: 'Cafetería',
      },
    ]);
    const service = createRedemptionsAssistantService({
      repository: {
        findActiveRewards,
        findCustomerStampCards: vi.fn(),
        findCustomerStampMerchantIds: vi.fn(),
      },
    });

    const { results } = await service.findActiveRewards({
      query: '  ¿Cortado?! ',
      maxStampCost: 6,
      limit: 5,
    });

    expect(findActiveRewards).toHaveBeenCalledWith({
      text: 'Cortado',
      maxStampCost: 6,
      limit: 5,
    });
    expect(results).toEqual([
      expect.objectContaining({
        rewardId: 'r1',
        merchantTypeSlug: 'cafe',
        menuItemAverageScore: 4.5,
        menuItemReviewCount: 4,
        menuItemAdjustedScore: 4.4,
      }),
    ]);

    findActiveRewards.mockResolvedValueOnce([]);
    await service.findActiveRewards({ query: '¿?', limit: 3 });
    expect(findActiveRewards).toHaveBeenLastCalledWith({ limit: 3 });
  });
});

describe('cartones del propio cliente para el asistente (#334, RN-06, RN-24)', () => {
  const NOW = new Date('2026-12-23T15:00:00.000Z');
  const DAY = 24 * 60 * 60_000;
  const card = (overrides: Record<string, unknown> = {}) => ({
    merchantId: 'm1',
    merchantSlug: 'cafe-sur',
    merchantName: 'Café Sur',
    merchantTypeSlug: 'cafe',
    balance: 3,
    expiringSoon: 0,
    nextExpirationAt: new Date(NOW.getTime() + 60 * DAY),
    rewards: [{ rewardId: 'r1', name: 'Café gratis', stampCost: 5 }],
    ...overrides,
  });
  const setup = (rows: ReturnType<typeof card>[]) => {
    const findCustomerStampCards = vi.fn().mockResolvedValue(rows);
    const findCustomerStampMerchantIds = vi.fn().mockResolvedValue(['a', 'b']);
    const service = createRedemptionsAssistantService({
      repository: {
        findActiveRewards: vi.fn(),
        findCustomerStampCards,
        findCustomerStampMerchantIds,
      },
      now: () => NOW,
    });
    return { service, findCustomerStampCards, findCustomerStampMerchantIds };
  };

  it('rn06 calcula cuántos sellos faltan (cero si alcanza) y pide por vencer a 30 días desde el reloj inyectado', async () => {
    const { service, findCustomerStampCards } = setup([
      card({
        balance: 6,
        rewards: [
          { rewardId: 'r1', name: 'Café gratis', stampCost: 5 },
          { rewardId: 'r2', name: 'Torta gratis', stampCost: 10 },
        ],
      }),
    ]);

    const { cards } = await service.listCustomerStampCards({ customerId: 'c1', limit: 5 });

    expect(cards[0]?.rewards).toEqual([
      { rewardId: 'r1', name: 'Café gratis', stampCost: 5, stampsNeeded: 0 },
      { rewardId: 'r2', name: 'Torta gratis', stampCost: 10, stampsNeeded: 4 },
    ]);
    expect(findCustomerStampCards).toHaveBeenCalledExactlyOnceWith({
      customerId: 'c1',
      at: NOW,
      expiringBefore: new Date(NOW.getTime() + 30 * DAY),
    });
  });

  it('rn06 respeta un plazo distinto y un comercio puntual', async () => {
    const { service, findCustomerStampCards } = setup([card()]);

    await service.listCustomerStampCards({
      customerId: 'c1',
      merchantId: 'm1',
      withinDays: 7,
      limit: 5,
    });

    expect(findCustomerStampCards).toHaveBeenCalledExactlyOnceWith({
      customerId: 'c1',
      at: NOW,
      expiringBefore: new Date(NOW.getTime() + 7 * DAY),
      merchantId: 'm1',
    });
  });

  it('rn06 ordena por cercanía a la recompensa, después por lo que vence antes, y deja al final los cartones sin recompensas', async () => {
    const { service } = setup([
      card({ merchantId: 'sin-premio', balance: 9, rewards: [] }),
      card({ merchantId: 'lejos', balance: 1 }),
      card({ merchantId: 'listo', balance: 5 }),
      card({
        merchantId: 'cerca-vence',
        balance: 4,
        expiringSoon: 2,
        nextExpirationAt: new Date(NOW.getTime() + 3 * DAY),
      }),
      card({ merchantId: 'cerca-no-vence', balance: 4 }),
    ]);

    const { cards } = await service.listCustomerStampCards({ customerId: 'c1', limit: 10 });

    expect(cards.map((item) => item.merchantId)).toEqual([
      'listo',
      'cerca-vence',
      'cerca-no-vence',
      'lejos',
      'sin-premio',
    ]);
  });

  it('rn06 aplica el tope de resultados y expone la fecha en ISO', async () => {
    const { service } = setup([
      card({ merchantId: 'a', balance: 4 }),
      card({ merchantId: 'b', balance: 3 }),
    ]);

    const { cards } = await service.listCustomerStampCards({ customerId: 'c1', limit: 1 });

    expect(cards).toHaveLength(1);
    expect(cards[0]?.merchantId).toBe('a');
    expect(cards[0]?.nextExpirationAt).toBe(new Date(NOW.getTime() + 60 * DAY).toISOString());
  });

  it('rn24 los ids de comercios con sellos vigentes salen de una consulta liviana, sin armar cartones', async () => {
    const { service, findCustomerStampCards, findCustomerStampMerchantIds } = setup([]);

    expect(await service.listStampMerchantIds('c1')).toEqual(['a', 'b']);
    expect(findCustomerStampMerchantIds).toHaveBeenCalledExactlyOnceWith('c1', NOW);
    expect(findCustomerStampCards).not.toHaveBeenCalled();
  });
});
