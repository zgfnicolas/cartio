import { describe, expect, it, vi } from 'vitest';
import { createMenuAssistantService } from './menu-assistant.service.ts';

const queryVector = Array.from({ length: 384 }, (_, index) => index / 384);
const location = { longitude: -58.8348, latitude: -27.4672 };

describe('createMenuAssistantService', () => {
  it('embebe con query, busca candidatos acotados y ordena por relevancia antes de recortar', async () => {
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
    const [masParecido, mejorPuntaje] = candidates;
    // El plato de mejor puntaje (b) también es relevante, pero el más parecido y con la palabra (c) va primero.
    const repository = {
      findAvailableCandidates: vi.fn().mockResolvedValue({
        semantic: [masParecido, mejorPuntaje],
        lexical: [masParecido],
        fuzzy: [],
      }),
      findAvailableByMerchant: vi.fn().mockResolvedValue([]),
      findAvailableByIds: vi.fn().mockResolvedValue([]),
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
      text: 'asado',
      maxPriceCents: 10_000,
      location: { longitude: -58.835, latitude: -27.467 },
      near: true,
      radiusMeters: 10_000,
      candidateLimit: 20,
    });
    expect(result.results).toEqual([
      expect.objectContaining({
        menuItemId: 'c',
        reviewCount: 8,
        isNew: false,
        adjustedScore: 4.2,
        similarity: 0.98,
      }),
    ]);
  });

  it('normaliza el texto de la consulta para la búsqueda por palabras', async () => {
    const repository = {
      findAvailableCandidates: vi.fn().mockResolvedValue({ semantic: [], lexical: [], fuzzy: [] }),
      findAvailableByMerchant: vi.fn().mockResolvedValue([]),
      findAvailableByIds: vi.fn().mockResolvedValue([]),
    };
    const service = createMenuAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    await service.searchItems({ query: '  ¿Dónde hay   milanesas?! ', limit: 5, near: false });

    expect(repository.findAvailableCandidates).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Dónde hay milanesas' }),
    );
  });

  it('rn30 informa similitud 0 para un plato sin embedding que entró por palabras', async () => {
    const repository = {
      findAvailableCandidates: vi.fn().mockResolvedValue({
        semantic: [],
        lexical: [
          {
            menuItemId: 'sin-vector',
            merchantId: 'merchant-id',
            merchantSlug: 'comercio',
            merchantName: 'Comercio',
            name: 'Milanesa',
            description: null,
            priceCents: 5000,
            scoreSum: 0,
            reviewCount: 0,
            adjustedScore: 3,
            cosineDistance: null,
          },
        ],
        fuzzy: [],
      }),
      findAvailableByMerchant: vi.fn().mockResolvedValue([]),
      findAvailableByIds: vi.fn().mockResolvedValue([]),
    };
    const service = createMenuAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    const { results } = await service.searchItems({ query: 'milanesa', limit: 5, near: false });

    expect(results).toEqual([expect.objectContaining({ menuItemId: 'sin-vector', similarity: 0 })]);
  });

  it('una consulta solo con símbolos busca solo por significado, sin texto', async () => {
    const repository = {
      findAvailableCandidates: vi.fn().mockResolvedValue({ semantic: [], lexical: [], fuzzy: [] }),
      findAvailableByMerchant: vi.fn().mockResolvedValue([]),
      findAvailableByIds: vi.fn().mockResolvedValue([]),
    };
    const service = createMenuAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    await service.searchItems({ query: '¿?', limit: 5, near: false });

    expect(repository.findAvailableCandidates).toHaveBeenCalledWith(
      expect.objectContaining({ text: '' }),
    );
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
      findAvailableCandidates: vi.fn().mockResolvedValue({ semantic: [], lexical: [], fuzzy: [] }),
      findAvailableByMerchant: vi.fn().mockResolvedValue(rows),
      findAvailableByIds: vi.fn().mockResolvedValue([]),
    };
    const service = createMenuAssistantService({
      repository,
      embedQuery: vi.fn().mockResolvedValue(queryVector),
    });

    await service.searchItems({ query: 'café', limit: 5, near: false });
    const menu = await service.getAvailableByMerchant('merchant-id');

    expect(repository.findAvailableCandidates).toHaveBeenCalledWith({
      embedding: queryVector,
      text: 'café',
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

  describe('filtros y orden de la búsqueda (#276)', () => {
    const candidate = (menuItemId: string, priceCents: number, adjustedScore: number) => ({
      menuItemId,
      merchantId: `merchant-${menuItemId}`,
      merchantSlug: menuItemId,
      merchantName: menuItemId,
      name: `Asado ${menuItemId}`,
      description: null,
      priceCents,
      scoreSum: 0,
      reviewCount: 0,
      adjustedScore,
      cosineDistance: 0.02,
    });

    function setup(candidates: Array<ReturnType<typeof candidate> & { distanceMeters?: number }>) {
      const repository = {
        findAvailableCandidates: vi
          .fn()
          .mockResolvedValue({ semantic: candidates, lexical: candidates, fuzzy: [] }),
        findAvailableByMerchant: vi.fn(),
        findAvailableByIds: vi.fn().mockResolvedValue([]),
      };
      const service = createMenuAssistantService({
        repository,
        embedQuery: vi.fn().mockResolvedValue(queryVector),
      });
      return { repository, service };
    }

    it('pasa el precio mínimo, los comercios elegibles y la categoría sin signos al repositorio', async () => {
      const { repository, service } = setup([candidate('a', 1000, 4)]);

      await service.searchItems({
        query: 'asado',
        near: false,
        limit: 5,
        minPriceCents: 500,
        merchantIds: ['m1', 'm2'],
        category: 'Postres!',
      });

      expect(repository.findAvailableCandidates).toHaveBeenCalledWith(
        expect.objectContaining({
          minPriceCents: 500,
          merchantIds: ['m1', 'm2'],
          category: 'Postres',
        }),
      );
    });

    it('sin comercios elegibles ni categoría no manda esos filtros', async () => {
      const { repository, service } = setup([candidate('a', 1000, 4)]);

      await service.searchItems({ query: 'asado', near: false, limit: 5 });

      const filters = repository.findAvailableCandidates.mock.calls[0]?.[0] as Record<
        string,
        unknown
      >;
      expect(filters).not.toHaveProperty('merchantIds');
      expect(filters).not.toHaveProperty('category');
      expect(filters).not.toHaveProperty('minPriceCents');
    });

    it('el orden pedido reordena todos los relevantes antes de cortar con el límite', async () => {
      const { service } = setup([
        candidate('caro', 3000, 4.9),
        candidate('medio', 2000, 4.5),
        candidate('barato', 1000, 3.5),
      ]);

      const { results } = await service.searchItems({
        query: 'asado',
        near: false,
        limit: 1,
        sort: 'price_asc',
      });

      expect(results.map((row) => row.menuItemId)).toEqual(['barato']);
    });

    it('rnf09 pasa la ubicación redondeada con near=false y conserva distanceMeters sin filtrar por radio (#279)', async () => {
      const { repository, service } = setup([{ ...candidate('a', 1000, 4), distanceMeters: 780 }]);

      const { results } = await service.searchItems(
        { query: 'asado', near: false, limit: 5 },
        location,
      );

      expect(repository.findAvailableCandidates).toHaveBeenCalledWith(
        expect.objectContaining({
          location: { longitude: -58.835, latitude: -27.467 },
          near: false,
        }),
      );
      expect(results[0]?.distanceMeters).toBe(780);
    });
  });
});

describe('getAvailableByIds (#278)', () => {
  it('rn30 devuelve solo los platos que el repositorio todavía considera visibles', async () => {
    const findAvailableByIds = vi
      .fn()
      .mockResolvedValue([{ menuItemId: 'a', merchantId: 'm', name: 'Milanesa' }]);
    const service = createMenuAssistantService({
      repository: {
        findAvailableCandidates: vi.fn(),
        findAvailableByMerchant: vi.fn(),
        findAvailableByIds,
      },
      embedQuery: vi.fn(),
    });

    await expect(service.getAvailableByIds(['a', 'borrado'])).resolves.toEqual([
      { menuItemId: 'a', merchantId: 'm', name: 'Milanesa' },
    ]);
    expect(findAvailableByIds).toHaveBeenCalledWith(['a', 'borrado']);
  });
});
