import { describe, expect, it, vi } from 'vitest';
import { createAssistantTools, type AssistantToolServices } from './assistant-tools.ts';

const merchantLocation = { longitude: -58.83, latitude: -27.47 };

function setup() {
  const mocks = {
    searchMenuItems: vi.fn().mockResolvedValue({ results: [] }),
    searchMerchants: vi.fn().mockResolvedValue({ results: [] }),
    searchReviews: vi.fn().mockResolvedValue({ results: [] }),
    getMerchantProfile: vi.fn().mockResolvedValue(null),
    getMerchantMenu: vi.fn().mockResolvedValue({ menuItems: [], menuTruncated: false }),
  };
  const services: AssistantToolServices = mocks;
  return { mocks, services, tools: createAssistantTools(services) };
}

describe('createAssistantTools', () => {
  it('expone solo los cuatro nombres del catálogo acordado', () => {
    const { tools } = setup();

    expect(tools.definitions.map(({ name }) => name)).toEqual([
      'search_menu_items',
      'search_merchants',
      'search_reviews',
      'get_merchant',
    ]);
  });

  it('valida argumentos, aplica defaults y devuelve resultados vacíos explícitos', async () => {
    const { mocks, tools } = setup();

    await expect(tools.execute('search_menu_items', { query: 'asado' })).resolves.toEqual({
      ok: true,
      tool: 'search_menu_items',
      result: { results: [] },
    });
    expect(mocks.searchMenuItems).toHaveBeenCalledWith(
      { query: 'asado', limit: 5, near: false, openNow: false, sort: 'relevance' },
      undefined,
    );
  });

  it('rechaza campos extra o argumentos inválidos antes de llamar al servicio', async () => {
    const { mocks, tools } = setup();

    await expect(
      tools.execute('search_reviews', { query: 'atención', customerId: 'no compartir' }),
    ).resolves.toEqual({ ok: false, error: 'invalid_arguments' });
    await expect(tools.execute('search_menu_items', { query: 'x' })).resolves.toEqual({
      ok: false,
      error: 'invalid_arguments',
    });
    await expect(tools.execute('search_merchants', { type: 'ice_cream_soup' })).resolves.toEqual({
      ok: false,
      error: 'invalid_arguments',
    });
    expect(mocks.searchReviews).not.toHaveBeenCalled();
    expect(mocks.searchMenuItems).not.toHaveBeenCalled();
    expect(mocks.searchMerchants).not.toHaveBeenCalled();
  });

  it('rechaza una búsqueda de cercanía si no hay ubicación confiable', async () => {
    const { mocks, tools } = setup();

    await expect(tools.execute('search_merchants', { near: true }, {})).resolves.toEqual({
      ok: false,
      error: 'location_unavailable',
    });
    await expect(
      tools.execute('search_menu_items', { query: 'asado', near: true }, {}),
    ).resolves.toEqual({
      ok: false,
      error: 'location_unavailable',
    });
    await expect(
      tools.execute('search_menu_items', { query: 'asado', sort: 'distance' }, {}),
    ).resolves.toEqual({
      ok: false,
      error: 'location_unavailable',
    });
    expect(mocks.searchMerchants).not.toHaveBeenCalled();
    expect(mocks.searchMenuItems).not.toHaveBeenCalled();
  });

  it('pasa la ubicación aunque near sea false para calcular la distancia en las tarjetas (#279)', async () => {
    const { mocks, tools } = setup();

    await tools.execute('search_menu_items', { query: 'milanesa' }, { location: merchantLocation });
    await tools.execute('search_merchants', { query: 'café' }, { location: merchantLocation });

    expect(mocks.searchMenuItems).toHaveBeenCalledWith(
      { query: 'milanesa', limit: 5, near: false, openNow: false, sort: 'relevance' },
      merchantLocation,
    );
    expect(mocks.searchMerchants).toHaveBeenCalledWith(
      { query: 'café', limit: 5, near: false, openNow: false },
      merchantLocation,
    );
  });

  it('combina la ficha pública con su menú solo si el comercio está activo', async () => {
    const { mocks, tools } = setup();
    vi.mocked(mocks.getMerchantProfile).mockResolvedValueOnce({
      merchantId: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
      slug: 'cafe',
      name: 'Café',
      typeSlug: 'cafe',
      averageScore: 4.5,
      reviewCount: 8,
      isNew: false,
      adjustedScore: 4.3,
      openNow: true,
      description: null,
      address: 'Junín 1250',
      priceRange: 2,
      services: [],
      paymentMethods: [],
      openingHours: [],
    });
    vi.mocked(mocks.getMerchantMenu).mockResolvedValueOnce({
      menuItems: [],
      menuTruncated: false,
    });

    await expect(
      tools.execute('get_merchant', {
        merchantId: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
      }),
    ).resolves.toMatchObject({
      ok: true,
      tool: 'get_merchant',
      result: { result: { name: 'Café', menuItems: [], menuTruncated: false } },
    });
    expect(mocks.getMerchantMenu).toHaveBeenCalledOnce();
  });

  it('no consulta el menú cuando no encuentra un comercio activo', async () => {
    const { mocks, tools } = setup();

    await expect(
      tools.execute('get_merchant', {
        merchantId: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
      }),
    ).resolves.toEqual({ ok: true, tool: 'get_merchant', result: { result: null } });
    expect(mocks.getMerchantMenu).not.toHaveBeenCalled();
  });

  it('pasa la ubicación solo como contexto confiable, no como argumento de la herramienta', async () => {
    const { mocks, tools } = setup();

    await tools.execute(
      'search_menu_items',
      { query: 'sin TACC', near: true },
      { location: merchantLocation },
    );

    expect(mocks.searchMenuItems).toHaveBeenCalledWith(
      { query: 'sin TACC', limit: 5, near: true, openNow: false, sort: 'relevance' },
      merchantLocation,
    );
  });

  it('rechaza nombres de herramienta desconocidos sin invocar servicios', async () => {
    const { mocks, tools } = setup();

    await expect(tools.execute('delete_review', {}, {})).resolves.toEqual({
      ok: false,
      error: 'unknown_tool',
    });
    expect(mocks.searchMenuItems).not.toHaveBeenCalled();
    expect(mocks.searchMerchants).not.toHaveBeenCalled();
    expect(mocks.searchReviews).not.toHaveBeenCalled();
    expect(mocks.getMerchantProfile).not.toHaveBeenCalled();
    expect(mocks.getMerchantMenu).not.toHaveBeenCalled();
  });

  it('no devuelve errores internos de la base en el resultado de la herramienta', async () => {
    const { mocks, services } = setup();
    const internalError = new Error('SELECT * FROM reviews');
    vi.mocked(mocks.searchMenuItems).mockRejectedValueOnce(internalError);
    const onToolError = vi.fn();
    const tools = createAssistantTools(services, { onToolError });

    await expect(tools.execute('search_menu_items', { query: 'asado' })).resolves.toEqual({
      ok: false,
      error: 'tool_unavailable',
    });
    expect(onToolError).toHaveBeenCalledWith('search_menu_items', internalError);
  });
});
