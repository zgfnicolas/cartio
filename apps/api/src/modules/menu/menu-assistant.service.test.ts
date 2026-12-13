import { describe, expect, it, vi } from 'vitest';
import { createMenuAssistantService } from './menu-assistant.service.ts';

const queryVector = Array.from({ length: 384 }, (_, index) => index / 384);
const location = { longitude: -58.8348, latitude: -27.4672 };

describe('createMenuAssistantService', () => {
  it('embebe con query, busca candidatos acotados y ordena por RN-15 antes de recortar', async () => {
    const candidates = [
      {
        menuItemId: 'c',
        merchantId: 'merchant-c',
        merchantSlug: 'c',
        merchantName: 'Comercio C',
        name: 'Asado C',
        description: null,
        priceCents: 9000,
        scoreSum: 30,
        reviewCount: 8,
        adjustedScore: 4.2,
        cosineDistance: 0.02,
      },
      {
        menuItemId: 'b',
        merchantId: 'merchant-b',
        merchantSlug: 'b',
        merchantName: 'Comercio B',
        name: 'Asado B',
        description: null,
        priceCents: 8500,
        scoreSum: 20,
        reviewCount: 5,
        adjustedScore: 4.6,
        cosineDistance: 0.12,
      },
    ];
    const repository = {
      findAvailableCandidates: vi.fn().mockResolvedValue(candidates),
      findAvailableByMerchant: vi.fn().mockResolvedValue([]),
    };
    const embedQuery = vi.fn().mockResolvedValue(queryVector);
    const service = createMenuAssistantService({ repository, embedQuery });

    const result = await service.searchItems(
      { query: 'asado', limit: 1, maxPriceCents: 10_000, near: true },
      location,
    );

    expect(embedQuery).toHaveBeenCalledWith('asado');
    expect(repository.findAvailableCandidates).toHaveBeenCalledWith({
      embedding: queryVector,
      maxPriceCents: 10_000,
      location: { longitude: -58.835, latitude: -27.467 },
      radiusMeters: 10_000,
      candidateLimit: 20,
    });
    expect(result.results).toEqual([
      expect.objectContaining({
        menuItemId: 'b',
        averageScore: 4,
        reviewCount: 5,
        isNew: false,
        adjustedScore: 4.6,
        similarity: 0.88,
      }),
    ]);
  });

  it('omite cercanía cuando no se pidió y devuelve menú truncado con límite fijo', async () => {
    const rows = Array.from({ length: 51 }, (_, index) => ({
      menuItemId: `item-${index}`,
      categoryName: 'Platos',
      name: `Producto ${index}`,
      description: null,
      priceCents: index,
      scoreSum: 0,
      reviewCount: 0,
      adjustedScore: 0,
    }));
    const repository = {
      findAvailableCandidates: vi.fn().mockResolvedValue([]),
      findAvailableByMerchant: vi.fn().mockResolvedValue(rows),
    };
    const service = createMenuAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    await service.searchItems({ query: 'café', limit: 5, near: false });
    const menu = await service.getAvailableByMerchant('merchant-id');

    expect(repository.findAvailableCandidates).toHaveBeenCalledWith({
      embedding: queryVector,
      radiusMeters: 10_000,
      candidateLimit: 20,
    });
    expect(repository.findAvailableByMerchant).toHaveBeenCalledWith('merchant-id', 51);
    expect(menu.menuItems).toHaveLength(50);
    expect(menu.menuTruncated).toBe(true);
    expect(menu.menuItems[0]).toMatchObject({
      menuItemId: 'item-0',
      averageScore: null,
      isNew: true,
      adjustedScore: 0,
    });
  });
});
