import { describe, expect, it, vi } from 'vitest';
import { InvalidMenuCatalogCursorError } from './menu-catalog.rules.ts';
import { createMenuCatalogService } from './menu-catalog.service.ts';

const itemA = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Chipá relleno',
  description: 'Queso criollo',
  priceCents: 220000,
  photoPath: 'menu/chipa.jpg',
  tags: ['gluten_free', 'unknown_tag'],
  categoryName: 'Panadería',
  scoreSum: 14,
  reviewCount: 3,
  adjustedScore: 4.2,
  merchantId: '22222222-2222-4222-8222-222222222222',
  merchantSlug: 'horno-litoral',
  merchantName: 'Horno Litoral',
  merchantTypeSlug: 'bakery',
  merchantAddress: 'Junín 900',
  merchantPriceRange: 1,
  merchantLogoPath: 'merchants/horno.png',
  openingHours: [{ dayOfWeek: 0, opensAt: '20:00', closesAt: '23:59' }],
  featuredReward: { name: 'Café con chipá', stampCost: 5 },
};

const itemB = {
  ...itemA,
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Empanada de surubí',
  priceCents: 310000,
  photoPath: null,
  tags: [],
  scoreSum: 10,
  reviewCount: 2,
  adjustedScore: 3.9,
  openingHours: [{ dayOfWeek: 1, opensAt: '08:00', closesAt: '12:00' }],
};

describe('menu-catalog.service', () => {
  const storage = { publicUrl: (path: string) => `https://cdn.cartio.test/${path}` };

  it('rn14 rn40 rn41 usa hora de Argentina al cruzar medianoche UTC, filtra tags inválidos y devuelve nextCursor', async () => {
    const listAvailable = vi.fn().mockResolvedValue([itemA, itemB]);
    const service = createMenuCatalogService({
      repository: { listAvailable },
      storage,
      // Lunes 01:30 UTC = Domingo 22:30 ART
      now: () => new Date('2026-12-28T01:30:00Z'),
      timeZone: 'America/Argentina/Buenos_Aires',
    });

    const page = await service.list({ sort: 'score', limit: 1, openNow: true });
    expect(listAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ openAtWeekMinute: 0 * 24 * 60 + 22 * 60 + 30, limit: 1 }),
    );
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      id: itemA.id,
      photoUrl: 'https://cdn.cartio.test/menu/chipa.jpg',
      tags: ['gluten_free'],
      averageScore: 4.7,
      reviewCount: 3,
      isNew: false,
      merchant: {
        logoUrl: 'https://cdn.cartio.test/merchants/horno.png',
        openNow: true,
      },
    });
    expect(typeof page.nextCursor).toBe('string');

    // Segunda página exacta (rows.length === limit): itemB cerrado y "Nuevo" (RN-14).
    listAvailable.mockResolvedValueOnce([itemB]);
    const second = await service.list({ sort: 'score', limit: 1, cursor: page.nextCursor! });
    expect(second.items[0]).toMatchObject({
      id: itemB.id,
      averageScore: null,
      reviewCount: 2,
      isNew: true,
      photoUrl: null,
      merchant: { openNow: false },
    });
    expect(second.nextCursor).toBeNull();
  });

  it('devuelve null en photoUrl y logoUrl cuando storage.publicUrl lanza', async () => {
    const listAvailable = vi.fn().mockResolvedValue([itemA]);
    const service = createMenuCatalogService({
      repository: { listAvailable },
      storage: {
        publicUrl: () => {
          throw new Error('storage down');
        },
      },
      now: () => new Date('2026-12-28T01:30:00Z'),
    });

    const result = await service.list({ sort: 'score', limit: 12 });
    expect(result.items[0]?.photoUrl).toBeNull();
    expect(result.items[0]?.merchant.logoUrl).toBeNull();
  });

  it('rechaza un cursor inválido antes de consultar la base', async () => {
    const listAvailable = vi.fn();
    const service = createMenuCatalogService({ repository: { listAvailable }, storage });
    await expect(service.list({ sort: 'score', limit: 12, cursor: 'invalido' })).rejects.toThrow(
      InvalidMenuCatalogCursorError,
    );
    expect(listAvailable).not.toHaveBeenCalled();
  });
});
