import { describe, expect, it } from 'vitest';
import {
  applyPlanPatch,
  fallbackPlan,
  needsRefinement,
  parsePlan,
  planToToolCall,
  usableClarification,
} from './assistant-plan.rules.ts';
import {
  searchMenuItemsToolInputSchema,
  searchMerchantsToolInputSchema,
} from './assistant-tools.ts';

const plan = (value: unknown) => {
  const parsed = parsePlan(JSON.stringify(value));
  if (!parsed) throw new Error('el plan de prueba no es válido');
  return parsed;
};

describe('parsePlan', () => {
  it('completa los valores por defecto', () => {
    expect(plan({ intent: 'dish', query: 'milanesa' })).toEqual({
      intent: 'dish',
      query: 'milanesa',
      filters: {},
      sort: 'relevance',
      near: false,
    });
  });

  it('trata los null como campos ausentes', () => {
    expect(
      plan({ intent: 'merchant', query: null, filters: { type: 'cafe', at: null } }),
    ).toMatchObject({
      intent: 'merchant',
      filters: { type: 'cafe' },
    });
  });

  it.each([
    ['no es JSON', 'esto no es json'],
    ['sin intención', JSON.stringify({ query: 'café' })],
    ['intención desconocida', JSON.stringify({ intent: 'hackear' })],
    ['campo desconocido', JSON.stringify({ intent: 'dish', sql: 'drop table' })],
    ['servicio inválido', JSON.stringify({ intent: 'dish', filters: { services: ['jacuzzi'] } })],
    [
      'hora inválida',
      JSON.stringify({ intent: 'dish', filters: { at: { day: 0, time: '25:00' } } }),
    ],
    ['demasiado grande', JSON.stringify({ intent: 'dish', query: 'a'.repeat(3_000) })],
  ])('rechaza un plan %s', (_name, content) => {
    expect(parsePlan(content)).toBeUndefined();
  });

  it('rechaza una respuesta vacía', () => {
    expect(parsePlan(null)).toBeUndefined();
  });
});

describe('planToToolCall', () => {
  it('out_of_scope no ejecuta ninguna herramienta', () => {
    expect(planToToolCall(plan({ intent: 'out_of_scope' }), 'hola')).toBeUndefined();
  });

  it('un plato lleva los filtros del comercio, el precio, la categoría y el orden', () => {
    const call = planToToolCall(
      plan({
        intent: 'dish',
        query: 'pizza',
        filters: {
          maxPriceCents: 1_300_000,
          openNow: true,
          priceRanges: [1, 2],
          services: ['wifi'],
          category: 'pizzas',
        },
        sort: 'score',
        near: true,
      }),
      'la mejor pizza',
    );

    expect(call?.name).toBe('search_menu_items');
    expect(call?.arguments).toEqual({
      query: 'pizza',
      openNow: true,
      priceRanges: [1, 2],
      services: ['wifi'],
      maxPriceCents: 1_300_000,
      category: 'pizzas',
      sort: 'score',
      near: true,
      limit: 5,
    });
    // Los argumentos son válidos para el esquema de la herramienta.
    expect(searchMenuItemsToolInputSchema.safeParse(call?.arguments).success).toBe(true);
  });

  it('un plato sin consulta usa la categoría y, al final, la pregunta', () => {
    expect(
      planToToolCall(plan({ intent: 'dish', filters: { category: 'postres' } }), 'algo dulce')
        ?.arguments,
    ).toMatchObject({ query: 'postres' });
    expect(planToToolCall(plan({ intent: 'dish' }), 'algo rico')?.arguments).toMatchObject({
      query: 'algo rico',
    });
  });

  it('un comercio solo lleva los filtros del comercio, no los de precio del plato', () => {
    const call = planToToolCall(
      plan({
        intent: 'merchant',
        query: 'parrilla',
        filters: {
          type: 'restaurant',
          at: { day: 0, time: '21:00' },
          maxPriceCents: 500,
          category: 'postres',
        },
      }),
      'una parrilla',
    );

    expect(call?.name).toBe('search_merchants');
    expect(call?.arguments).toEqual({
      query: 'parrilla',
      type: 'restaurant',
      at: { day: 0, time: '21:00' },
      near: false,
      limit: 5,
    });
    expect(searchMerchantsToolInputSchema.safeParse(call?.arguments).success).toBe(true);
  });

  it('las reseñas buscan por la consulta o por la pregunta', () => {
    expect(planToToolCall(plan({ intent: 'reviews', query: 'atención' }), 'q')).toEqual({
      name: 'search_reviews',
      arguments: { query: 'atención', limit: 5 },
    });
    expect(
      planToToolCall(plan({ intent: 'reviews' }), 'qué dicen del servicio')?.arguments,
    ).toMatchObject({
      query: 'qué dicen del servicio',
    });
  });

  it('una pregunta por un comercio lo busca por su nombre', () => {
    expect(
      planToToolCall(plan({ intent: 'merchant_info', merchantName: 'Café Aurora' }), 'q'),
    ).toEqual({
      name: 'search_merchants',
      arguments: { query: 'Café Aurora', near: false, limit: 3 },
    });
  });
});

describe('needsRefinement', () => {
  it('no hace falta afinar cuando la búsqueda trajo resultados', () => {
    expect(needsRefinement(plan({ intent: 'dish' }), 3, false)).toBe(false);
  });

  it('hace falta afinar sin resultados, ante un fallo o en una pregunta por un comercio', () => {
    expect(needsRefinement(plan({ intent: 'dish' }), 0, false)).toBe(true);
    expect(needsRefinement(plan({ intent: 'dish' }), 3, true)).toBe(true);
    expect(needsRefinement(plan({ intent: 'merchant_info' }), 3, false)).toBe(true);
  });
});

describe('repregunta y parches del plan (#278)', () => {
  it('rn30 acepta una repregunta con opciones válidas de su dimensión', () => {
    const parsed = plan({
      intent: 'dish',
      clarification: { dimension: 'service', options: ['dine_in', 'takeaway'] },
    });

    expect(parsed.clarification).toEqual({
      dimension: 'service',
      options: ['dine_in', 'takeaway'],
    });
  });

  it.each([
    ['una sola opción', { dimension: 'sort', options: ['score'] }],
    ['cinco opciones', { dimension: 'price_range', options: [1, 2, 3, 4, 1] }],
    ['opciones repetidas', { dimension: 'sort', options: ['score', 'score'] }],
    ['un valor de otra dimensión', { dimension: 'sort', options: ['score', 'takeaway'] }],
    ['una dimensión inventada', { dimension: 'color', options: ['rojo', 'azul'] }],
    ['texto libre del modelo', { dimension: 'sort', options: ['el más rico', 'score'] }],
  ])('rn30 rechaza el plan con %s', (_name, clarification) => {
    expect(parsePlan(JSON.stringify({ intent: 'dish', clarification }))).toBeUndefined();
  });

  it('rn30 sin ubicación descarta la opción "más cerca" y sin dos opciones no repregunta', () => {
    const clarification = { dimension: 'sort' as const, options: ['score', 'distance'] };

    expect(usableClarification(clarification, true)?.options).toEqual(['score', 'distance']);
    expect(usableClarification(clarification, false)).toBeUndefined();
  });

  it('rn31 aplica la opción elegida y no deja la repregunta en el plan', () => {
    const base = plan({
      intent: 'dish',
      query: 'algo',
      clarification: { dimension: 'sort', options: ['score', 'price_asc'] },
    });

    const patched = applyPlanPatch(base, {
      clarificationAnswer: { dimension: 'sort', value: 'price_asc' },
    });

    expect(patched.sort).toBe('price_asc');
    expect(patched.clarification).toBeUndefined();
    expect(base.sort).toBe('relevance'); // no muta el plan original
  });

  it.each([
    [{ dimension: 'service', value: 'takeaway' }, { services: ['takeaway'] }],
    [{ dimension: 'type', value: 'cafe' }, { type: 'cafe' }],
    [{ dimension: 'moment', value: 'open_now' }, { openNow: true }],
    [{ dimension: 'price_range', value: 3 }, { priceRanges: [3] }],
  ] as const)('rn31 cada dimensión (%j) toca solo su filtro', (answer, expected) => {
    const patched = applyPlanPatch(plan({ intent: 'dish' }), { clarificationAnswer: answer });

    expect(patched.filters).toEqual(expected);
  });

  it('rn31 "para comer ahí" y "cuando sea" quitan el filtro en vez de agregarlo', () => {
    const base = plan({
      intent: 'dish',
      filters: { services: ['delivery'], openNow: true },
    });

    expect(
      applyPlanPatch(base, { clarificationAnswer: { dimension: 'service', value: 'dine_in' } })
        .filters.services,
    ).toBeUndefined();
    expect(
      applyPlanPatch(base, { clarificationAnswer: { dimension: 'moment', value: 'any_time' } })
        .filters.openNow,
    ).toBeUndefined();
  });

  it('rn31 ordenar por precio una búsqueda de comercios pasa a buscar el plato', () => {
    const patched = applyPlanPatch(plan({ intent: 'merchant', query: 'algo para comer' }), {
      clarificationAnswer: { dimension: 'sort', value: 'price_asc' },
    });

    expect(patched).toMatchObject({ intent: 'dish', sort: 'price_asc', query: 'algo para comer' });
    // Ordenar por puntaje sí se puede con comercios: no cambia la intención.
    expect(
      applyPlanPatch(plan({ intent: 'merchant' }), {
        clarificationAnswer: { dimension: 'sort', value: 'score' },
      }).intent,
    ).toBe('merchant');
  });

  it('rn31 ordenar por distancia activa la cercanía', () => {
    const patched = applyPlanPatch(plan({ intent: 'dish' }), {
      clarificationAnswer: { dimension: 'sort', value: 'distance' },
    });

    expect(patched).toMatchObject({ sort: 'distance', near: true });
  });

  it('rn31 "más barato" ordena un plato por precio y limita un comercio a los rangos 1 y 2', () => {
    expect(applyPlanPatch(plan({ intent: 'dish' }), { refine: 'cheaper' }).sort).toBe('price_asc');
    expect(
      applyPlanPatch(plan({ intent: 'merchant' }), { refine: 'cheaper' }).filters.priceRanges,
    ).toEqual([1, 2]);
  });

  it('rn31 "abierto ahora" y "cerca mío" ponen su filtro', () => {
    const base = plan({ intent: 'dish', filters: { at: { day: 0, time: '21:00' } } });

    const open = applyPlanPatch(base, { refine: 'open_now' });
    expect(open.filters).toMatchObject({ openNow: true });
    expect(open.filters.at).toBeUndefined();
    expect(applyPlanPatch(base, { refine: 'near' }).near).toBe(true);
  });

  it('rn31 el plan mínimo busca un plato con la pregunta', () => {
    expect(fallbackPlan('una milanesa')).toMatchObject({ intent: 'dish', query: 'una milanesa' });
  });
});
