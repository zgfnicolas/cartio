import { describe, expect, it } from 'vitest';
import {
  pickCategoryLeader,
  pickStampsPodium,
  type CategoryLeaderCandidate,
  type StampsPodiumCandidate,
} from './merchants-category-leaders.rules.ts';

function makeCandidate(
  overrides: Partial<CategoryLeaderCandidate> & { id: string; slug: string; name: string },
): CategoryLeaderCandidate {
  return {
    typeSlug: 'restaurant',
    address: 'Junín 1000',
    priceRange: 2,
    logoPath: null,
    coverPath: null,
    scoreSum: 45,
    reviewCount: 10,
    createdAt: new Date('2026-06-01T12:00:00Z'),
    openingHours: [],
    featuredReward: null,
    positiveReviewCount: 8,
    staffCount: 2,
    activeStampsCount: 10,
    activeRedemptionsCount: 1,
    ...overrides,
  };
}

function makeStampsCandidate(
  overrides: Partial<StampsPodiumCandidate> & { id: string; slug: string; name: string },
): StampsPodiumCandidate {
  return {
    typeSlug: 'restaurant',
    address: 'Junín 1000',
    priceRange: 2,
    logoPath: null,
    coverPath: null,
    scoreSum: 45,
    reviewCount: 10,
    createdAt: new Date('2026-06-01T12:00:00Z'),
    openingHours: [],
    featuredReward: null,
    positiveReviewCount: 8,
    redeemedStampsCount: 10,
    ...overrides,
  };
}

describe('pickCategoryLeader', () => {
  it('devuelve null si no hay candidatos abiertos', () => {
    expect(pickCategoryLeader([])).toBeNull();
  });

  it('rn14 rn15 prioriza promedio positivo visible (tier 2) y maneja borde de redondeo 3.45 vs 3.44 y 0 reseñas', () => {
    const noReviews = makeCandidate({
      id: '00000000-0000-4000-8000-000000000000',
      slug: 'sin-resenas',
      name: 'Sin Reseñas',
      scoreSum: 0,
      reviewCount: 0,
    });
    const below35 = makeCandidate({
      id: '00000000-0000-4000-8000-000000000001',
      slug: 'bajo-umbral',
      name: 'Bajo Umbral',
      scoreSum: 344,
      reviewCount: 100, // 3,44 -> 3,4 (tier 0)
    });
    const at35 = makeCandidate({
      id: '00000000-0000-4000-8000-000000000002',
      slug: 'en-umbral',
      name: 'En Umbral',
      scoreSum: 345,
      reviewCount: 100, // 3,45 -> 3,5 (tier 2)
    });
    const fewPositive = makeCandidate({
      id: '00000000-0000-4000-8000-000000000003',
      slug: 'nuevo-positivo',
      name: 'Nuevo Positivo',
      scoreSum: 10,
      reviewCount: 2, // 5,0 pero < 3 reseñas (tier 1)
    });

    expect(pickCategoryLeader([noReviews, below35, fewPositive, at35])?.slug).toBe('en-umbral');
    expect(pickCategoryLeader([noReviews, below35, fewPositive])?.slug).toBe('nuevo-positivo');
  });

  it('rn15 desempata por puntuación, reseñas, positivas, empleados, sellos activos, canjes activos, antigüedad e id', () => {
    const base = { scoreSum: 46, reviewCount: 10 };

    const bPos = makeCandidate({
      ...base,
      id: '00000000-0000-4000-8000-000000000002',
      slug: 'b-pos',
      name: 'B Pos',
      positiveReviewCount: 9,
      staffCount: 1,
    });
    const aPos = makeCandidate({
      ...base,
      id: '00000000-0000-4000-8000-000000000001',
      slug: 'a-pos',
      name: 'A Pos',
      positiveReviewCount: 7,
      staffCount: 10,
    });
    expect(pickCategoryLeader([aPos, bPos])?.slug).toBe('b-pos');

    const idA = makeCandidate({
      ...base,
      id: '00000000-0000-4000-8000-00000000000a',
      slug: 'id-a',
      name: 'ID A',
      positiveReviewCount: 8,
      staffCount: 3,
      activeStampsCount: 20,
      activeRedemptionsCount: 4,
      createdAt: new Date('2025-01-15T09:30:00Z'),
    });
    const idB = makeCandidate({
      ...base,
      id: '00000000-0000-4000-8000-00000000000b',
      slug: 'id-b',
      name: 'ID B',
      positiveReviewCount: 8,
      staffCount: 3,
      activeStampsCount: 20,
      activeRedemptionsCount: 4,
      createdAt: new Date('2025-01-15T09:30:00Z'),
    });
    expect(pickCategoryLeader([idB, idA])?.slug).toBe('id-a');
  });
});

describe('pickStampsPodium', () => {
  it('rn06 rn14 rn15 excluye sin sellos canjeados, ordena por cada criterio y limita a 3', () => {
    expect(pickStampsPodium([])).toEqual([]);

    const podium = pickStampsPodium([
      makeStampsCandidate({
        id: '00000000-0000-4000-8000-000000000001',
        slug: 'sin-canjes',
        name: 'Sin Canjes',
        scoreSum: 50,
        reviewCount: 10,
        redeemedStampsCount: 0,
      }),
      makeStampsCandidate({
        id: '00000000-0000-4000-8000-000000000002',
        slug: 'cuarto',
        name: 'Cuarto',
        scoreSum: 40,
        reviewCount: 10,
        positiveReviewCount: 7,
        redeemedStampsCount: 5,
      }),
      makeStampsCandidate({
        id: '00000000-0000-4000-8000-000000000003',
        slug: 'tercero-nuevo',
        name: 'Tercero Nuevo',
        scoreSum: 46,
        reviewCount: 10,
        positiveReviewCount: 8,
        redeemedStampsCount: 12,
        createdAt: new Date('2026-08-01T00:00:00Z'),
      }),
      makeStampsCandidate({
        id: '00000000-0000-4000-8000-000000000004',
        slug: 'segundo-antiguo',
        name: 'Segundo Antiguo',
        scoreSum: 46,
        reviewCount: 10,
        positiveReviewCount: 8,
        redeemedStampsCount: 12,
        createdAt: new Date('2025-02-01T00:00:00Z'),
      }),
      makeStampsCandidate({
        id: '00000000-0000-4000-8000-000000000005',
        slug: 'primero-mas-canjes',
        name: 'Primero Más Canjes',
        scoreSum: 46,
        reviewCount: 10,
        positiveReviewCount: 8,
        redeemedStampsCount: 40,
      }),
    ]);

    expect(podium.map((m) => m.slug)).toEqual([
      'primero-mas-canjes',
      'segundo-antiguo',
      'tercero-nuevo',
    ]);
  });
});
