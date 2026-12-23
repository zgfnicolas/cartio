import { ASSISTANT_TOOL_NAMES, STATIC_AGENT_VOCABULARY } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import { createAssistantTools, type AssistantToolServices } from './assistant-tools.ts';

const MERCHANT_ID_1 = 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1';
const MERCHANT_ID_2 = 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2';
const merchantLocation = { longitude: -58.83, latitude: -27.47 };

function setup() {
  const mocks = {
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
    listMyMerchantIds: vi.fn<AssistantToolServices['listMyMerchantIds']>().mockResolvedValue([]),
    listMyFavorites: vi
      .fn<AssistantToolServices['listMyFavorites']>()
      .mockResolvedValue({ results: [] }),
    listMyStamps: vi.fn<AssistantToolServices['listMyStamps']>().mockResolvedValue({ results: [] }),
    listVocabulary: vi.fn<AssistantToolServices['listVocabulary']>().mockResolvedValue({
      vocabulary: { ...STATIC_AGENT_VOCABULARY, menuCategories: [], places: [] },
      truncated: false,
    }),
  } satisfies AssistantToolServices;
  return { mocks, tools: createAssistantTools(mocks) };
}

describe('createAssistantTools (#332)', () => {
  it('expone exactamente las once herramientas del catálogo del agente', () => {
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

  describe('herramientas personales (#334, RN-30)', () => {
    const SESSION_CUSTOMER = 'c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1';
    const OTHER_CUSTOMER = 'd2d2d2d2-d2d2-4d2d-8d2d-d2d2d2d2d2d2';

    it('rn30 rechaza un customerId en los argumentos y no consulta ningún servicio', async () => {
      const { mocks, tools } = setup();
      const context = { customerId: SESSION_CUSTOMER };

      for (const [name, args] of [
        ['my_favorites', { customerId: OTHER_CUSTOMER }],
        ['my_stamps', { customerId: OTHER_CUSTOMER }],
        ['search_dishes', { query: 'vegano', customerId: OTHER_CUSTOMER }],
        ['search_merchants', { customerId: OTHER_CUSTOMER, scope: 'mine' }],
      ] as const) {
        await expect(tools.execute(name, args, context)).resolves.toEqual({
          ok: false,
          error: 'invalid_arguments',
        });
      }
      expect(mocks.listMyFavorites).not.toHaveBeenCalled();
      expect(mocks.listMyStamps).not.toHaveBeenCalled();
      expect(mocks.listMyMerchantIds).not.toHaveBeenCalled();
      expect(mocks.searchDishes).not.toHaveBeenCalled();
      expect(mocks.searchMerchants).not.toHaveBeenCalled();
    });

    it('rn30 sin cliente en la sesión no consulta datos personales', async () => {
      const { mocks, tools } = setup();

      for (const [name, args] of [
        ['my_favorites', {}],
        ['my_stamps', {}],
        ['search_dishes', { query: 'vegano', scope: 'mine' }],
        ['search_merchants', { scope: 'mine' }],
      ] as const) {
        await expect(tools.execute(name, args, {})).resolves.toEqual({
          ok: false,
          error: 'personal_data_unavailable',
        });
      }
      expect(mocks.listMyFavorites).not.toHaveBeenCalled();
      expect(mocks.listMyStamps).not.toHaveBeenCalled();
      expect(mocks.listMyMerchantIds).not.toHaveBeenCalled();
      expect(mocks.searchDishes).not.toHaveBeenCalled();
      expect(mocks.searchMerchants).not.toHaveBeenCalled();
    });

    it('rn30 usa el cliente de la sesión y aplica los valores por defecto', async () => {
      const { mocks, tools } = setup();
      mocks.listMyMerchantIds.mockResolvedValue([MERCHANT_ID_1]);
      const context = { customerId: SESSION_CUSTOMER };

      await expect(tools.execute('my_stamps', {}, context)).resolves.toEqual({
        ok: true,
        tool: 'my_stamps',
        result: { results: [] },
      });
      expect(mocks.listMyStamps).toHaveBeenCalledWith(SESSION_CUSTOMER, {
        expiringWithinDays: 30,
        limit: 5,
      });

      await tools.execute('my_favorites', { openNow: true }, context);
      expect(mocks.listMyFavorites).toHaveBeenCalledWith(
        SESSION_CUSTOMER,
        { openNow: true, limit: 5 },
        undefined,
      );
    });

    it('rn30 scope mine resuelve los comercios con la sesión y scope all no cambia nada', async () => {
      const { mocks, tools } = setup();
      mocks.listMyMerchantIds.mockResolvedValue([MERCHANT_ID_1, MERCHANT_ID_2]);
      const context = { customerId: SESSION_CUSTOMER };

      await tools.execute('search_merchants', { scope: 'mine' }, context);
      expect(mocks.listMyMerchantIds).toHaveBeenCalledWith(SESSION_CUSTOMER);
      expect(mocks.searchMerchants).toHaveBeenLastCalledWith(
        expect.objectContaining({ scope: 'mine' }),
        undefined,
        [MERCHANT_ID_1, MERCHANT_ID_2],
      );

      await tools.execute('search_dishes', { query: 'vegano', scope: 'mine' }, context);
      expect(mocks.searchDishes).toHaveBeenLastCalledWith(
        expect.objectContaining({ scope: 'mine' }),
        undefined,
        [MERCHANT_ID_1, MERCHANT_ID_2],
      );

      mocks.listMyMerchantIds.mockClear();
      await tools.execute('search_merchants', { scope: 'all' }, context);
      await tools.execute('search_merchants', {}, context);
      expect(mocks.listMyMerchantIds).not.toHaveBeenCalled();
      expect(mocks.searchMerchants).toHaveBeenLastCalledWith(expect.anything(), undefined);
    });

    it('rn30 sin favoritos ni sellos no busca y responde no_personal_data', async () => {
      const { mocks, tools } = setup();
      mocks.listMyMerchantIds.mockResolvedValue([]);
      const context = { customerId: SESSION_CUSTOMER };
      const expected = { ok: false, error: 'no_personal_data' };

      await expect(tools.execute('search_merchants', { scope: 'mine' }, context)).resolves.toEqual(
        expected,
      );
      await expect(
        tools.execute('search_dishes', { query: 'vegano', scope: 'mine' }, context),
      ).resolves.toEqual(expected);
      await expect(tools.execute('my_favorites', {}, context)).resolves.toEqual(expected);
      await expect(tools.execute('my_stamps', {}, context)).resolves.toEqual(expected);
      expect(mocks.searchMerchants).not.toHaveBeenCalled();
      expect(mocks.searchDishes).not.toHaveBeenCalled();
    });

    it('rn30 con favoritos pero sin coincidencias devuelve vacío, no no_personal_data', async () => {
      const { mocks, tools } = setup();
      mocks.listMyMerchantIds.mockResolvedValue([MERCHANT_ID_1]);

      await expect(
        tools.execute('my_favorites', { openNow: true }, { customerId: SESSION_CUSTOMER }),
      ).resolves.toEqual({ ok: true, tool: 'my_favorites', result: { results: [] } });
    });

    it('rn30 un my_stamps con comercio sin sellos pero con otros comercios del cliente da vacío', async () => {
      const { mocks, tools } = setup();
      mocks.listMyMerchantIds.mockResolvedValue([MERCHANT_ID_1]);

      await expect(
        tools.execute('my_stamps', { merchantId: MERCHANT_ID_2 }, { customerId: SESSION_CUSTOMER }),
      ).resolves.toEqual({ ok: true, tool: 'my_stamps', result: { results: [] } });
    });

    it('rechaza un scope que no sea all ni mine y no lee datos personales', async () => {
      const { mocks, tools } = setup();
      await expect(
        tools.execute('search_merchants', { scope: 'todos' }, { customerId: SESSION_CUSTOMER }),
      ).resolves.toEqual({ ok: false, error: 'invalid_arguments' });
      expect(mocks.listMyMerchantIds).not.toHaveBeenCalled();
      expect(mocks.searchMerchants).not.toHaveBeenCalled();
    });
  });
});
