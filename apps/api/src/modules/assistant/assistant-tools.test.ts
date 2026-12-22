import { ASSISTANT_TOOL_NAMES, STATIC_AGENT_VOCABULARY } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import { createAssistantTools, type AssistantToolServices } from './assistant-tools.ts';

const MERCHANT_ID_1 = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const MERCHANT_ID_2 = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const merchantLocation = { longitude: -58.83, latitude: -27.47 };

function setup() {
  const mocks: AssistantToolServices = {
    searchDishes: vi.fn<AssistantToolServices['searchDishes']>().mockResolvedValue({ results: [] }),
    searchMerchants: vi
      .fn<AssistantToolServices['searchMerchants']>()
      .mockResolvedValue({ results: [] }),
    searchReviewInsights: vi
      .fn<AssistantToolServices['searchReviewInsights']>()
      .mockResolvedValue({ results: [] }),
    getMerchantDetails: vi
      .fn<AssistantToolServices['getMerchantDetails']>()
      .mockResolvedValue(null),
    getMenu: vi.fn<AssistantToolServices['getMenu']>().mockResolvedValue(null),
    compareMerchants: vi
      .fn<AssistantToolServices['compareMerchants']>()
      .mockResolvedValue({ merchants: [], truncated: false }),
    findRewards: vi.fn<AssistantToolServices['findRewards']>().mockResolvedValue({ results: [] }),
    resolvePlace: vi.fn<AssistantToolServices['resolvePlace']>().mockResolvedValue({ matches: [] }),
    listVocabulary: vi.fn<AssistantToolServices['listVocabulary']>().mockResolvedValue({
      vocabulary: { ...STATIC_AGENT_VOCABULARY, menuCategories: [], places: [] },
      truncated: false,
    }),
  };
  return { mocks, tools: createAssistantTools(mocks) };
}

describe('createAssistantTools (#332)', () => {
  it('expone exactamente las nueve herramientas del catálogo del agente', () => {
    const { tools } = setup();
    expect(tools.definitions.map(({ name }) => name)).toEqual([...ASSISTANT_TOOL_NAMES]);
  });

  it('valida argumentos, aplica defaults y devuelve resultados vacíos explícitos', async () => {
    const { mocks, tools } = setup();

    await expect(tools.execute('search_dishes', { query: 'asado' })).resolves.toEqual({
      ok: true,
      tool: 'search_dishes',
      result: { results: [] },
    });
    expect(mocks.searchDishes).toHaveBeenCalledWith(
      { query: 'asado', limit: 5, near: false, openNow: false },
      undefined,
    );
  });

  it('rechaza campos extra o argumentos inválidos antes de llamar al servicio', async () => {
    const { mocks, tools } = setup();

    await expect(
      tools.execute('search_review_insights', { query: 'atención', customerId: 'no compartir' }),
    ).resolves.toEqual({ ok: false, error: 'invalid_arguments' });
    await expect(tools.execute('search_dishes', { query: 'x' })).resolves.toEqual({
      ok: false,
      error: 'invalid_arguments',
    });
    await expect(tools.execute('search_merchants', { types: ['ice_cream_soup'] })).resolves.toEqual(
      {
        ok: false,
        error: 'invalid_arguments',
      },
    );
    await expect(
      tools.execute('compare_merchants', { merchantIds: [MERCHANT_ID_1, MERCHANT_ID_1] }),
    ).resolves.toEqual({
      ok: false,
      error: 'invalid_arguments',
    });

    expect(mocks.searchReviewInsights).not.toHaveBeenCalled();
    expect(mocks.searchDishes).not.toHaveBeenCalled();
    expect(mocks.searchMerchants).not.toHaveBeenCalled();
    expect(mocks.compareMerchants).not.toHaveBeenCalled();
  });

  it('rechaza búsqueda por cercanía sin ubicación confiable salvo cuando usa placeSlug', async () => {
    const { mocks, tools } = setup();

    await expect(tools.execute('search_merchants', { near: true }, {})).resolves.toEqual({
      ok: false,
      error: 'location_unavailable',
    });
    await expect(
      tools.execute('search_dishes', { query: 'asado', near: true }, {}),
    ).resolves.toEqual({
      ok: false,
      error: 'location_unavailable',
    });
    await expect(
      tools.execute(
        'search_dishes',
        { query: 'asado', sort: [{ by: 'distance', direction: 'asc' }] },
        {},
      ),
    ).resolves.toEqual({
      ok: false,
      error: 'location_unavailable',
    });

    await expect(
      tools.execute('search_merchants', { near: true, placeSlug: 'costanera' }, {}),
    ).resolves.toEqual({
      ok: true,
      tool: 'search_merchants',
      result: { results: [] },
    });

    expect(mocks.searchDishes).not.toHaveBeenCalled();
    expect(mocks.searchMerchants).toHaveBeenCalledOnce();
  });

  it('ejecuta las nuevas herramientas de ficha, menú, comparación, premios, lugares y vocabulario', async () => {
    const { mocks, tools } = setup();

    await expect(
      tools.execute('get_merchant_details', { merchantId: MERCHANT_ID_1 }),
    ).resolves.toEqual({
      ok: true,
      tool: 'get_merchant_details',
      result: { result: null },
    });
    await expect(
      tools.execute('get_menu', { merchantId: MERCHANT_ID_1, category: 'Postres' }),
    ).resolves.toEqual({
      ok: true,
      tool: 'get_menu',
      result: { result: null },
    });
    await expect(
      tools.execute('compare_merchants', { merchantIds: [MERCHANT_ID_1, MERCHANT_ID_2] }),
    ).resolves.toEqual({
      ok: true,
      tool: 'compare_merchants',
      result: { merchants: [], truncated: false },
    });
    await expect(tools.execute('find_rewards', { maxStampCost: 5 })).resolves.toEqual({
      ok: true,
      tool: 'find_rewards',
      result: { results: [] },
    });
    await expect(tools.execute('resolve_place', { name: 'costanera' })).resolves.toEqual({
      ok: true,
      tool: 'resolve_place',
      result: { matches: [] },
    });
    await expect(tools.execute('list_vocabulary', {})).resolves.toMatchObject({
      ok: true,
      tool: 'list_vocabulary',
    });

    expect(mocks.getMerchantDetails).toHaveBeenCalledWith(MERCHANT_ID_1);
    expect(mocks.getMenu).toHaveBeenCalledWith({ merchantId: MERCHANT_ID_1, category: 'Postres' });
    expect(mocks.compareMerchants).toHaveBeenCalledWith({
      merchantIds: [MERCHANT_ID_1, MERCHANT_ID_2],
    });
    expect(mocks.findRewards).toHaveBeenCalledWith({ maxStampCost: 5, limit: 5 });
    expect(mocks.resolvePlace).toHaveBeenCalledWith('costanera');
    expect(mocks.listVocabulary).toHaveBeenCalledOnce();
  });

  it('pasa la ubicación confiable y no filtra errores internos al fallar un servicio', async () => {
    const { mocks } = setup();
    const internalError = new Error('SELECT * FROM reviews');
    vi.mocked(mocks.searchDishes).mockRejectedValueOnce(internalError);
    const onToolError = vi.fn();
    const tools = createAssistantTools(mocks, { onToolError });

    await expect(
      tools.execute('search_dishes', { query: 'asado' }, { location: merchantLocation }),
    ).resolves.toEqual({
      ok: false,
      error: 'tool_unavailable',
    });
    expect(mocks.searchDishes).toHaveBeenCalledWith(
      { query: 'asado', limit: 5, near: false, openNow: false },
      merchantLocation,
    );
    expect(onToolError).toHaveBeenCalledWith('search_dishes', internalError);

    await expect(
      tools.execute('search_dishes', { query: 'asado', maxPriceCents: 2_500_000_000 }),
    ).resolves.toEqual({
      ok: false,
      error: 'invalid_arguments',
    });
    await expect(
      tools.execute('search_merchants', { maxSpendPerPersonCents: 100_000_001 }),
    ).resolves.toEqual({
      ok: false,
      error: 'invalid_arguments',
    });
    await expect(tools.execute('delete_review', {}, {})).resolves.toEqual({
      ok: false,
      error: 'unknown_tool',
    });
  });
});
