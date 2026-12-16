import { describe, expect, it } from 'vitest';
import { needsRefinement, parsePlan, planToToolCall } from './assistant-plan.rules.ts';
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
