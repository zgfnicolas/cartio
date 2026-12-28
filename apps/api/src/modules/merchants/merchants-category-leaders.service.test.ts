import { describe, expect, it, vi } from 'vitest';
import { createMerchantCategoryLeadersService } from './merchants-category-leaders.service.ts';

describe('createMerchantCategoryLeadersService', () => {
  it('rn14 rn24 rn40 rn41 usa hora de Argentina al cruzar medianoche UTC, omite tipos inválidos y no expone señales internas', async () => {
    // Lunes 01:30 UTC = Domingo 22:30 ART
    const fixedNow = new Date('2026-12-28T01:30:00.000Z');
    const sundayNight = [{ dayOfWeek: 0, opensAt: '20:00:00', closesAt: '23:59:00' }];

    const listCategoriesAndOpenCandidates = vi.fn().mockResolvedValue({
      categories: [
        { slug: 'restaurant', name: 'Restaurante', activeCount: 5 },
        { slug: 'cafe', name: 'Cafetería', activeCount: 3 },
        { slug: 'unknown_type', name: 'Desconocido', activeCount: 1 },
      ],
      openCandidates: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          slug: 'parrilla-uno',
          name: 'Parrilla Uno',
          typeSlug: 'restaurant',
          address: 'Junín 1290',
          priceRange: 3,
          logoPath: 'logos/p1.webp',
          coverPath: 'covers/p1.webp',
          scoreSum: 46,
          reviewCount: 10,
          createdAt: new Date('2026-01-01T00:00:00Z'),
          openingHours: sundayNight,
          featuredReward: { name: 'Provoleta', stampCost: 6 },
          positiveReviewCount: 8,
          staffCount: 4,
          activeStampsCount: 30,
          activeRedemptionsCount: 2,
        },
        {
          id: '00000000-0000-4000-8000-000000000002',
          slug: 'cafe-cerrado',
          name: 'Café Cerrado',
          typeSlug: 'cafe',
          address: 'Salta 500',
          priceRange: 2,
          logoPath: null,
          coverPath: null,
          scoreSum: 50,
          reviewCount: 10,
          createdAt: new Date('2025-01-01T00:00:00Z'),
          openingHours: [{ dayOfWeek: 1, opensAt: '08:00:00', closesAt: '12:00:00' }],
          featuredReward: null,
          positiveReviewCount: 10,
          staffCount: 5,
          activeStampsCount: 50,
          activeRedemptionsCount: 5,
        },
      ],
      stampsPodiumCandidates: [
        {
          id: '00000000-0000-4000-8000-000000000003',
          slug: 'nuevo-con-canjes',
          name: 'Nuevo con Canjes',
          typeSlug: 'cafe',
          address: 'Salta 550',
          priceRange: 1,
          logoPath: null,
          coverPath: null,
          scoreSum: 10,
          reviewCount: 2,
          createdAt: new Date('2026-10-01T00:00:00Z'),
          openingHours: [{ dayOfWeek: 1, opensAt: '08:00:00', closesAt: '12:00:00' }],
          featuredReward: null,
          positiveReviewCount: 2,
          redeemedStampsCount: 8,
        },
      ],
    });

    const service = createMerchantCategoryLeadersService({
      now: () => fixedNow,
      timeZone: 'America/Argentina/Buenos_Aires',
      storage: { publicUrl: (path) => `https://cdn.cartio.test/${path}` },
      repository: { listCategoriesAndOpenCandidates },
    });

    const result = await service.list();
    expect(listCategoriesAndOpenCandidates).toHaveBeenCalledWith(
      0 * 24 * 60 + 22 * 60 + 30,
      fixedNow,
    );
    expect(result.categories).toEqual([
      { slug: 'restaurant', name: 'Restaurante', activeCount: 5, openCount: 1 },
      { slug: 'cafe', name: 'Cafetería', activeCount: 3, openCount: 0 },
    ]);
    expect(result.leaders).toHaveLength(1);
    const leader = result.leaders[0]!;
    expect(leader.merchant.coverUrl).toBe('https://cdn.cartio.test/covers/p1.webp');
    expect('staffCount' in leader.merchant).toBe(false);
    expect(result.stampsPodium[0]).toMatchObject({
      slug: 'nuevo-con-canjes',
      isNew: true,
      averageScore: null,
      openNow: false,
    });
    expect('redeemedStampsCount' in result.stampsPodium[0]!).toBe(false);
  });
});
