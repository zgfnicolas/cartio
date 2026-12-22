import { NEARBY_DEFAULT_RADIUS_METERS } from '@cartio/shared';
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
      findEligibleIds: vi.fn(),
      findPublicSummariesByIds: vi.fn(),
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
      near: true,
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
      findEligibleIds: vi.fn(),
      findPublicSummariesByIds: vi.fn(),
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
      findEligibleIds: vi.fn(),
      findPublicSummariesByIds: vi.fn(),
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
      findEligibleIds: vi.fn(),
      findPublicSummariesByIds: vi.fn(),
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
      findEligibleIds: vi.fn(),
      findPublicSummariesByIds: vi.fn(),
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
      findEligibleIds: vi.fn(),
      findPublicSummariesByIds: vi.fn(),
    };
    const service = createMerchantAssistantService({ repository });

    await expect(service.getPublicSummary('merchant-id')).resolves.toBeNull();
  });
});

describe('filtros cruzados del comercio (#276)', () => {
  const base = {
    searchActive: vi.fn(),
    findPublicSummaryById: vi.fn(),
    findPublicSummariesByIds: vi.fn(),
  };
  const now = () => new Date('2026-12-13T18:00:00.000Z'); // domingo 15:00 en Argentina

  it('pasa precio, servicios, medios de pago y puntaje al repositorio', async () => {
    const findEligibleIds = vi.fn().mockResolvedValue(['a', 'b']);
    const service = createMerchantAssistantService({
      repository: { ...base, findEligibleIds },
      now,
    });

    const ids = await service.findEligibleMerchantIds({
      type: 'cafe',
      openNow: false,
      near: false,
      priceRanges: [1, 2],
      services: ['wifi'],
      paymentMethods: ['debit'],
      minScore: 4,
    });

    expect(ids).toEqual(['a', 'b']);
    expect(findEligibleIds).toHaveBeenCalledWith(
      {
        type: 'cafe',
        minScore: 4,
        priceRanges: [1, 2],
        services: ['wifi'],
        paymentMethods: ['debit'],
        radiusMeters: NEARBY_DEFAULT_RADIUS_METERS,
      },
      200,
    );
  });

  it('rn41 "el domingo a la noche" filtra por el minuto de la semana pedido', async () => {
    const findEligibleIds = vi.fn().mockResolvedValue([]);
    const service = createMerchantAssistantService({
      repository: { ...base, findEligibleIds },
      now,
    });

    await service.findEligibleMerchantIds({
      openNow: false,
      near: false,
      at: { day: 0, time: '21:00' },
    });

    expect(findEligibleIds).toHaveBeenCalledWith(
      expect.objectContaining({ openAtWeekMinute: 21 * 60 }),
      200,
    );
  });

  it('rnf09 sin filtros del comercio no restringe los platos (undefined), incluso con ubicación si near es false', async () => {
    const findEligibleIds = vi.fn();
    const service = createMerchantAssistantService({
      repository: { ...base, findEligibleIds },
      now,
    });

    expect(
      await service.findEligibleMerchantIds({ openNow: false, near: false }, location),
    ).toBeUndefined();
    expect(findEligibleIds).not.toHaveBeenCalled();
  });

  it('rnf09 con otro filtro activo y near=false no pasa location a findEligibleIds', async () => {
    const findEligibleIds = vi.fn().mockResolvedValue(['a']);
    const service = createMerchantAssistantService({
      repository: { ...base, findEligibleIds },
      now,
    });

    await service.findEligibleMerchantIds({ type: 'cafe', openNow: false, near: false }, location);

    expect(findEligibleIds).toHaveBeenCalledWith(
      { type: 'cafe', radiusMeters: NEARBY_DEFAULT_RADIUS_METERS },
      200,
    );
  });

  it('rnf09 con near=true y ubicación sí restringe los comercios elegibles por radio redondeado (#279)', async () => {
    const findEligibleIds = vi.fn().mockResolvedValue(['a']);
    const service = createMerchantAssistantService({
      repository: { ...base, findEligibleIds },
      now,
    });

    await expect(
      service.findEligibleMerchantIds({ openNow: false, near: true }, location),
    ).resolves.toEqual(['a']);
    expect(findEligibleIds).toHaveBeenCalledWith(
      {
        location: { longitude: -58.835, latitude: -27.467 },
        radiusMeters: NEARBY_DEFAULT_RADIUS_METERS,
      },
      200,
    );
  });

  it('rnf09 pasa la ubicación redondeada con near=false en search para calcular distancias sin filtrar por radio (#279)', async () => {
    const searchActive = vi.fn().mockResolvedValue({ primary: [], fuzzy: [] });
    const service = createMerchantAssistantService({
      repository: { ...base, findEligibleIds: vi.fn(), searchActive },
      now,
    });

    await service.search({ query: 'café', openNow: false, near: false, limit: 5 }, location);

    expect(searchActive).toHaveBeenCalledWith(
      expect.objectContaining({
        location: { longitude: -58.835, latitude: -27.467 },
        near: false,
      }),
    );
  });
});

describe('getSummaries (#276)', () => {
  const row = (
    merchantId: string,
    openingHours: Array<{ dayOfWeek: number; opensAt: string; closesAt: string }>,
    reviewCount: number,
  ) => ({
    merchantId,
    slug: merchantId,
    name: merchantId,
    typeSlug: 'restaurant',
    description: null,
    address: 'Calle 1',
    priceRange: 2,
    services: [],
    paymentMethods: [],
    scoreSum: reviewCount * 4,
    reviewCount,
    adjustedScore: 4,
    openingHours,
  });

  it('rn41 arma tipo, rango, abierto ahora y puntaje de cada comercio con el reloj de Argentina', async () => {
    const findPublicSummariesByIds = vi
      .fn()
      .mockResolvedValue([
        row('abierto', [{ dayOfWeek: 0, opensAt: '11:00', closesAt: '23:00' }], 8),
        row('cerrado', [{ dayOfWeek: 0, opensAt: '19:00', closesAt: '23:00' }], 1),
      ]);
    const service = createMerchantAssistantService({
      repository: {
        searchActive: vi.fn(),
        findPublicSummaryById: vi.fn(),
        findEligibleIds: vi.fn(),
        findPublicSummariesByIds,
      },
      now: () => new Date('2026-12-13T18:00:00.000Z'), // domingo 15:00 en Argentina
    });

    const summaries = await service.getSummaries(['abierto', 'cerrado']);

    expect(findPublicSummariesByIds).toHaveBeenCalledWith(['abierto', 'cerrado']);
    expect(summaries.get('abierto')).toMatchObject({
      // RN-30: el nombre del contexto de la conversación sale de la base.
      name: 'abierto',
      typeSlug: 'restaurant',
      priceRange: 2,
      openNow: true,
      averageScore: 4,
      reviewCount: 8,
      isNew: false,
    });
    expect(summaries.get('cerrado')).toMatchObject({ openNow: false, isNew: true });
    // #333: solo el comercio cerrado informa cuándo abre (RN-40: domingo 15:00, abre hoy a las 19:00).
    expect(summaries.get('cerrado')).toMatchObject({ opensAt: { day: 'today', time: '19:00' } });
    expect(summaries.get('abierto')).not.toHaveProperty('opensAt');
  });

  it('rn40 la búsqueda informa la próxima apertura de los cerrados y no de los abiertos', async () => {
    const closed = row('cerrado', [{ dayOfWeek: 1, opensAt: '09:00', closesAt: '12:00' }], 2);
    const open = row('abierto', [{ dayOfWeek: 0, opensAt: '11:00', closesAt: '23:00' }], 2);
    const service = createMerchantAssistantService({
      repository: {
        searchActive: vi.fn().mockResolvedValue({ primary: [closed, open], fuzzy: [] }),
        findPublicSummaryById: vi.fn(),
        findEligibleIds: vi.fn(),
        findPublicSummariesByIds: vi.fn(),
      },
      now: () => new Date('2026-12-13T18:00:00.000Z'), // domingo 15:00 en Argentina
    });

    const { results } = await service.search({ near: false, openNow: false, limit: 5 });

    const byId = new Map(results.map((result) => [result.merchantId, result]));
    expect(byId.get('cerrado')).toMatchObject({
      openNow: false,
      opensAt: { day: 'tomorrow', time: '09:00' },
    });
    expect(byId.get('abierto')).toMatchObject({ openNow: true });
    expect(byId.get('abierto')).not.toHaveProperty('opensAt');
  });

  it('rn40 el "hoy" y el "mañana" son los del día argentino, no los de UTC', async () => {
    // 02:30 UTC del lunes es domingo 23:30 en Argentina: abrir el lunes a las 09:00 es "mañana".
    const closed = row('cerrado', [{ dayOfWeek: 1, opensAt: '09:00', closesAt: '12:00' }], 2);
    const service = createMerchantAssistantService({
      repository: {
        searchActive: vi.fn().mockResolvedValue({ primary: [closed], fuzzy: [] }),
        findPublicSummaryById: vi.fn(),
        findEligibleIds: vi.fn(),
        findPublicSummariesByIds: vi.fn(),
      },
      now: () => new Date('2026-12-14T02:30:00.000Z'),
    });

    const { results } = await service.search({ near: false, openNow: false, limit: 5 });

    expect(results[0]).toMatchObject({ opensAt: { day: 'tomorrow', time: '09:00' } });
  });
});
