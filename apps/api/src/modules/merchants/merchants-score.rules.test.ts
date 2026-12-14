import { describe, expect, it } from 'vitest';
import { adjustedScore, globalAverage, toScoreSummary } from './merchants-score.rules.ts';

describe('Puntuación y Puntaje ajustado', () => {
  it('rn14 muestra la Puntuación desde 3 reseñas y antes marca "Nuevo"', () => {
    expect(toScoreSummary(10, 2)).toEqual({ averageScore: null, reviewCount: 2, isNew: true });
    expect(toScoreSummary(14, 3)).toEqual({ averageScore: 4.7, reviewCount: 3, isNew: false });
  });

  it('rn14 redondea a un decimal con la mitad hacia arriba', () => {
    expect(toScoreSummary(87, 20).averageScore).toBe(4.4);
    expect(toScoreSummary(79, 20).averageScore).toBe(4);
    expect(toScoreSummary(77, 20).averageScore).toBe(3.9);
  });

  it('rn15 C es el promedio de todas las reseñas y vale 0 si no hay ninguna', () => {
    expect(globalAverage(0, 0)).toBe(0);
    expect(globalAverage(42, 10)).toBe(4.2);
  });

  it('rn15 sin reseñas el puntaje es C y con muchas tiende a la Puntuación', () => {
    expect(adjustedScore(0, 0, 4.2)).toBe(4.2);
    expect(adjustedScore(9000, 2000, 3)).toBeCloseTo(4.4963, 4);
    expect(adjustedScore(25, 5, 4)).toBe(4.5);
  });

  it('rn15 un "Nuevo" con 5 estrellas no le gana a un comercio con 200 reseñas de 4,6', () => {
    const average = 4.2;
    const brandNew = adjustedScore(10, 2, average);
    const established = adjustedScore(920, 200, average);
    expect(brandNew).toBeLessThan(established);
  });

  it('rn15 m = 5 por defecto', () => {
    expect(adjustedScore(5, 1, 3)).toBe((5 + 5 * 3) / 6);
  });

  it('rn15 los dos C (comercios y productos) se calculan por separado sin mezclarse', () => {
    const merchantC = globalAverage(45, 10);
    const menuItemC = globalAverage(25, 10);
    expect(merchantC).toBe(4.5);
    expect(menuItemC).toBe(2.5);
    expect(adjustedScore(10, 2, merchantC)).toBeGreaterThan(adjustedScore(10, 2, menuItemC));
  });
});
