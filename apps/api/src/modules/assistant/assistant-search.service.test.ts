import { describe, expect, it, vi } from 'vitest';
import { createAssistantSearchService } from './assistant-search.service.ts';

const item = (merchantId: string) => ({
  menuItemId: `item-${merchantId}`,
  merchantId,
  merchantSlug: merchantId,
  merchantName: merchantId,
  name: 'Asado',
  description: null,
  priceCents: 1000,
  averageScore: null,
  reviewCount: 0,
  isNew: true,
  adjustedScore: 3,
  similarity: 0.9,
});

function setup({ eligible }: { eligible: string[] | undefined }) {
  const menu = { searchItems: vi.fn().mockResolvedValue({ results: [item('a'), item('b')] }) };
  const merchants = {
    search: vi.fn().mockResolvedValue({ results: [] }),
    findEligibleMerchantIds: vi.fn().mockResolvedValue(eligible),
    getSummaries: vi.fn().mockResolvedValue(
      new Map([
        [
          'a',
          {
            typeSlug: 'restaurant',
            priceRange: 2,
            openNow: true,
            averageScore: 4.5,
            reviewCount: 10,
            isNew: false,
          },
        ],
      ]),
    ),
  };
  return { menu, merchants, service: createAssistantSearchService({ menu, merchants }) };
}

describe('createAssistantSearchService', () => {
  it('busca los platos solo en los comercios elegibles y les agrega los datos del comercio', async () => {
    const { menu, merchants, service } = setup({ eligible: ['a', 'b'] });

    const { results } = await service.searchMenuItems(
      {
        query: 'asado',
        near: false,
        openNow: true,
        sort: 'price_asc',
        services: ['wifi'],
        maxPriceCents: 2000,
        limit: 5,
      },
      undefined,
    );

    expect(merchants.findEligibleMerchantIds).toHaveBeenCalledWith(
      { openNow: true, near: false, services: ['wifi'] },
      undefined,
    );
    expect(menu.searchItems).toHaveBeenCalledWith(
      {
        query: 'asado',
        near: false,
        limit: 5,
        sort: 'price_asc',
        maxPriceCents: 2000,
        merchantIds: ['a', 'b'],
      },
      undefined,
    );
    expect(merchants.getSummaries).toHaveBeenCalledWith(['a', 'b']);
    expect(results[0]?.merchant).toMatchObject({ typeSlug: 'restaurant', openNow: true });
    expect(results[1]).not.toHaveProperty('merchant');
  });

  it('sin filtros del comercio no restringe los platos a ningún comercio', async () => {
    const { menu, service } = setup({ eligible: undefined });

    await service.searchMenuItems(
      { query: 'asado', near: false, openNow: false, sort: 'relevance', limit: 5 },
      undefined,
    );

    expect(menu.searchItems.mock.calls[0]?.[0]).not.toHaveProperty('merchantIds');
  });

  it('los comercios se buscan con los mismos filtros cruzados', async () => {
    const { merchants, service } = setup({ eligible: undefined });

    await service.searchMerchants(
      {
        query: 'café',
        near: false,
        openNow: false,
        limit: 5,
        at: { day: 0, time: '21:00' },
        paymentMethods: ['debit'],
        minScore: 4,
      },
      undefined,
    );

    expect(merchants.search).toHaveBeenCalledWith(
      {
        query: 'café',
        near: false,
        openNow: false,
        limit: 5,
        at: { day: 0, time: '21:00' },
        paymentMethods: ['debit'],
        minScore: 4,
      },
      undefined,
    );
  });
});
