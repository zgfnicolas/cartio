import { describe, expect, it } from 'vitest';

import {
  MERCHANT_PRICE_RANGES,
  PRICE_RANGE_REFERENCES,
  formatPriceRange,
  formatPriceRangeLabel,
  formatPriceRangeShort,
  formatPriceRangeText,
} from './merchant-labels';

// Las referencias son las de docs/data_model.md › Rango de precio, que sigue siendo la fuente.
describe('PRICE_RANGE_REFERENCES', () => {
  it('cubre los cuatro rangos con los valores del modelo de datos', () => {
    expect(PRICE_RANGE_REFERENCES[1]).toBe('hasta $8.000');
    expect(PRICE_RANGE_REFERENCES[2]).toBe('hasta $15.000');
    expect(PRICE_RANGE_REFERENCES[3]).toBe('hasta $25.000');
    expect(PRICE_RANGE_REFERENCES[4]).toBe('más de $25.000');
    expect(MERCHANT_PRICE_RANGES.every((range) => range in PRICE_RANGE_REFERENCES)).toBe(true);
  });
});

describe('formatPriceRangeLabel', () => {
  it.each([
    [1, 'Rango de precio: hasta $8.000 por persona'],
    [2, 'Rango de precio: hasta $15.000 por persona'],
    [3, 'Rango de precio: hasta $25.000 por persona'],
    [4, 'Rango de precio: más de $25.000 por persona'],
  ] as const)('el rango %i se lee "%s"', (range, expected) => {
    expect(formatPriceRangeLabel(range)).toBe(expected);
  });

  it('el símbolo visible sigue siendo un $ por nivel', () => {
    expect(formatPriceRange(1)).toBe('$');
    expect(formatPriceRange(4)).toBe('$$$$');
  });
});

describe('formatPriceRangeShort', () => {
  it.each([
    [1, 'Hasta $8.000'],
    [2, 'Hasta $15.000'],
    [3, 'Hasta $25.000'],
    [4, 'Más de $25.000'],
  ] as const)('el rango %i se muestra corto sin signos repetidos', (range, expected) => {
    expect(formatPriceRangeShort(range)).toBe(expected);
  });
});

describe('formatPriceRangeText', () => {
  it.each([
    [1, 'Hasta $8.000 por persona'],
    [4, 'Más de $25.000 por persona'],
  ] as const)('el rango %i se muestra sin signos, con el gasto por persona', (range, expected) => {
    expect(formatPriceRangeText(range)).toBe(expected);
  });
});
