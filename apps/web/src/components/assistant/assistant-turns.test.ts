import { describe, expect, it } from 'vitest';

import { addStatus, phaseMessage, searchSummary } from './assistant-turns';

const empty = { steps: [], tools: [] };

describe('addStatus', () => {
  it('suma un paso por cada herramienta o fase nueva, con el texto del servidor', () => {
    const first = addStatus(empty, { phase: 'searching', tool: 'search_menu_items' });
    const second = addStatus(first, { phase: 'generating' });

    expect(second.steps.map((step) => step.label)).toEqual([
      'Buscando platos en los menús…',
      'Preparando una respuesta con esos resultados…',
    ]);
    expect(second.tools).toEqual(['search_menu_items']);
  });

  it('no repite un paso igual al anterior', () => {
    let trace = addStatus(empty, { phase: 'searching', tool: 'search_reviews' });
    trace = addStatus(trace, { phase: 'searching', tool: 'search_reviews' });

    expect(trace.steps).toHaveLength(1);
  });

  it('una herramienta que vuelve sin ser consecutiva es otro paso pero no repite la fuente', () => {
    let trace = addStatus(empty, { phase: 'searching', tool: 'search_menu_items' });
    trace = addStatus(trace, { phase: 'searching', tool: 'search_reviews' });
    trace = addStatus(trace, { phase: 'searching', tool: 'search_menu_items' });

    expect(trace.steps).toHaveLength(3);
    expect(trace.tools).toEqual(['search_menu_items', 'search_reviews']);
  });

  it('una búsqueda sin herramienta usa el texto genérico y no suma fuentes', () => {
    const trace = addStatus(empty, { phase: 'searching' });

    expect(trace.steps).toEqual([
      { key: 'searching', label: 'Buscando en comercios, platos y reseñas de Cartio…' },
    ]);
    expect(trace.tools).toEqual([]);
  });
});

describe('searchSummary', () => {
  it.each([
    [[], 'Buscó en Cartio'],
    [['search_menu_items'], 'Buscó en menús'],
    [['search_menu_items', 'search_reviews'], 'Buscó en menús y reseñas'],
    [
      ['search_menu_items', 'search_reviews', 'search_merchants'],
      'Buscó en menús, reseñas y comercios',
    ],
    [['get_merchant'], 'Buscó en fichas de comercios'],
  ] as const)('con %j dice "%s"', (tools, expected) => {
    expect(searchSummary(tools)).toBe(expected);
  });
});

describe('phaseMessage', () => {
  it('sin fase dice que está conectando y la herramienta solo se informa al buscar', () => {
    expect(phaseMessage(undefined)).toBe('Conectando con el asistente…');
    expect(phaseMessage('generating', 'search_reviews')).toBe(
      'Preparando una respuesta con esos resultados…',
    );
  });
});
