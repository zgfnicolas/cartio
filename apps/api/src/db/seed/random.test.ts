import { describe, expect, it } from 'vitest';
import { createRng } from './random.ts';

describe('createRng', () => {
  it('con la misma semilla da siempre la misma secuencia', () => {
    const first = createRng(7);
    const second = createRng(7);
    const run = (rng: ReturnType<typeof createRng>) => Array.from({ length: 20 }, () => rng.next());
    expect(run(first)).toEqual(run(second));
  });

  it('con otra semilla da otra secuencia', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });

  it('int devuelve enteros dentro del rango, con los dos extremos', () => {
    const rng = createRng(3);
    const values = new Set(Array.from({ length: 500 }, () => rng.int(2, 5)));
    expect([...values].sort((a, b) => a - b)).toEqual([2, 3, 4, 5]);
  });

  it('int con un solo valor posible lo devuelve, y con mínimo mayor que máximo falla', () => {
    const rng = createRng(3);
    expect(rng.int(7, 7)).toBe(7);
    expect(() => rng.int(5, 2)).toThrow(/no puede ser mayor/);
  });

  it('sample con más elementos pedidos que los que hay devuelve todos, sin repetir', () => {
    const picked = createRng(4).sample([1, 2, 3], 10);
    expect([...picked].sort((a, b) => a - b)).toEqual([1, 2, 3]);
  });

  it('weighted con todos los pesos en cero elige alguno en vez de fallar, y con lista vacía falla', () => {
    const rng = createRng(5);
    expect(['a', 'b']).toContain(rng.weighted(['a', 'b'], () => 0));
    expect(() => rng.weighted([], () => 1)).toThrow(/vacía/);
  });

  it('sample no repite elementos y respeta la cantidad', () => {
    const picked = createRng(4).sample([1, 2, 3, 4, 5, 6], 4);
    expect(picked).toHaveLength(4);
    expect(new Set(picked).size).toBe(4);
  });

  it('weighted nunca elige un elemento de peso cero', () => {
    const rng = createRng(5);
    for (let index = 0; index < 200; index += 1) {
      expect(rng.weighted(['a', 'b'], (item) => (item === 'a' ? 0 : 1))).toBe('b');
    }
  });

  it('fork da un generador independiente: usar uno no corre al otro', () => {
    const base = createRng(9);
    const untouched = createRng(9);
    const child = base.fork('visitas');
    for (let index = 0; index < 50; index += 1) child.next();
    expect(base.next()).toBe(untouched.next());
  });

  it('fork con distinto nombre da distinta secuencia', () => {
    const rng = createRng(11);
    expect(rng.fork('a').next()).not.toBe(rng.fork('b').next());
  });

  it('pick falla con una lista vacía en vez de devolver undefined', () => {
    expect(() => createRng(1).pick([])).toThrow();
  });
});
