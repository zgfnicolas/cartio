import { describe, expect, it, vi } from 'vitest';
import { createMerchantAssistantService } from './merchants-assistant.service.ts';

const location = { longitude: -58.8348, latitude: -27.4672 };

describe('createMerchantAssistantService', () => {
  it('aplica filtros de catálogo, horario argentino y cercanía sin devolver coordenadas', async () => {
    const repository = {
      searchActive: vi.fn().mockResolvedValue({
        fuzzy: [],
        primary: [
          {
            merchantId: 'merchant-id',
            slug: 'cafe',
            name: 'Café',
            typeSlug: 'cafe',
            scoreSum: 32,
            reviewCount: 8,
            adjustedScore: 4.2,
            distanceMeters: 650,
            openingHours: [{ dayOfWeek: 4, opensAt: '11:00', closesAt: '18:00' }],
          },
        ],
      }),
      findPublicSummaryById: vi.fn(),
    };
    const service = createMerchantAssistantService({
      repository,
      now: () => new Date('2026-12-03T15:00:00.000Z'),
      timeZone: 'America/Argentina/Buenos_Aires',
    });

    const result = await service.search(
      { query: 'café', type: 'cafe', openNow: true, near: true, limit: 5 },
      location,
    );

    expect(repository.searchActive).toHaveBeenCalledWith({
      text: 'café',
      type: 'cafe',
      openAtWeekMinute: 6480,
      location: { longitude: -58.835, latitude: -27.467 },
      radiusMeters: 10_000,
      limit: 5,
      candidateLimit: 20,
    });
    expect(result.results[0]).toMatchObject({
      merchantId: 'merchant-id',
      averageScore: 4,
      reviewCount: 8,
      isNew: false,
      adjustedScore: 4.2,
      openNow: true,
      distanceMeters: 650,
    });
    expect(result.results[0]).not.toHaveProperty('location');
  });

  it('devuelve una ficha pública por id solo cuando el comercio está activo', async () => {
    const repository = {
      searchActive: vi.fn(),
      findPublicSummaryById: vi.fn().mockResolvedValue({
        merchantId: 'merchant-id',
        slug: 'cafe',
        name: 'Café',
        typeSlug: 'cafe',
        description: null,
        address: 'Junín 1250',
        priceRange: 2,
        services: ['wifi'],
        paymentMethods: ['cash'],
        scoreSum: 16,
        reviewCount: 4,
        adjustedScore: 4,
        openingHours: [],
      }),
    };
    const service = createMerchantAssistantService({ repository });

    await expect(service.getPublicSummary('merchant-id')).resolves.toMatchObject({
      merchantId: 'merchant-id',
      averageScore: 4,
      reviewCount: 4,
      openNow: false,
      address: 'Junín 1250',
    });
    expect(repository.findPublicSummaryById).toHaveBeenCalledWith('merchant-id');
  });

  it('reordena por RN-15 los candidatos cercanos tomados por KNN', async () => {
    const repository = {
      searchActive: vi.fn().mockResolvedValue({
        fuzzy: [],
        primary: [
          {
            merchantId: 'nearest',
            slug: 'nearest',
            name: 'Cercano',
            typeSlug: 'cafe',
            scoreSum: 20,
            reviewCount: 5,
            adjustedScore: 4,
            distanceMeters: 100,
            openingHours: [],
          },
          {
            merchantId: 'best-score',
            slug: 'best-score',
            name: 'Mejor puntuación',
            typeSlug: 'cafe',
            scoreSum: 25,
            reviewCount: 5,
            adjustedScore: 4.8,
            distanceMeters: 700,
            openingHours: [],
          },
        ],
      }),
      findPublicSummaryById: vi.fn(),
    };
    const service = createMerchantAssistantService({ repository });

    const result = await service.search({ openNow: false, near: true, limit: 1 }, location);

    expect(repository.searchActive).toHaveBeenCalledWith(
      expect.objectContaining({ candidateLimit: 20 }),
    );
    expect(result.results.map(({ merchantId }) => merchantId)).toEqual(['best-score']);
  });

  it('con texto, la relevancia manda y RN-15 solo desempata', async () => {
    const merchant = (merchantId: string, adjustedScore: number) => ({
      merchantId,
      slug: merchantId,
      name: merchantId,
      typeSlug: 'cafe',
      scoreSum: 25,
      reviewCount: 5,
      adjustedScore,
      openingHours: [],
    });
    const repository = {
      searchActive: vi.fn().mockResolvedValue({
        primary: [merchant('por-palabra', 3.1)],
        fuzzy: [merchant('por-palabra', 3.1), merchant('con-falta', 4.9)],
      }),
      findPublicSummaryById: vi.fn(),
    };
    const service = createMerchantAssistantService({ repository });

    const result = await service.search(
      { query: '  ¿Fogon?  ', openNow: false, near: false, limit: 5 },
      undefined,
    );

    expect(repository.searchActive).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Fogon', candidateLimit: 20 }),
    );
    expect(result.results.map(({ merchantId }) => merchantId)).toEqual([
      'por-palabra',
      'con-falta',
    ]);
  });

  it('sin texto usa el puntaje y no pide búsqueda por palabras', async () => {
    const repository = {
      searchActive: vi.fn().mockResolvedValue({ primary: [], fuzzy: [] }),
      findPublicSummaryById: vi.fn(),
    };
    const service = createMerchantAssistantService({ repository });

    await service.search({ query: '¿?', openNow: false, near: false, limit: 3 }, undefined);

    expect(repository.searchActive).toHaveBeenCalledWith(
      expect.not.objectContaining({ text: expect.anything() as unknown }),
    );
  });

  it('devuelve null si el comercio no existe o está desactivado', async () => {
    const repository = {
      searchActive: vi.fn(),
      findPublicSummaryById: vi.fn().mockResolvedValue(undefined),
    };
    const service = createMerchantAssistantService({ repository });

    await expect(service.getPublicSummary('merchant-id')).resolves.toBeNull();
  });
});
