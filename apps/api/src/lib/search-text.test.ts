import { describe, expect, it } from 'vitest';
import { normalizeSearchText } from './search-text.ts';

describe('normalizeSearchText', () => {
  it('saca la puntuación y los espacios de más sin tocar letras ni números', () => {
    expect(normalizeSearchText('  ¿Dónde hay   milanesas?! ')).toBe('Dónde hay milanesas');
    expect(normalizeSearchText('pizza 2x1, "barata"')).toBe('pizza 2x1 barata');
  });

  it('no deja operadores de tsquery ni comodines del usuario', () => {
    expect(normalizeSearchText("milanesa & (papas | 'fritas') :* !x")).toBe(
      'milanesa papas fritas x',
    );
  });

  it('devuelve vacío si solo había símbolos', () => {
    expect(normalizeSearchText('?!¿ ...')).toBe('');
  });
});
