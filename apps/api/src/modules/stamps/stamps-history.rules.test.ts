import { describe, expect, it } from 'vitest';
import { toShortName } from './stamps-history.rules.ts';

describe('nombre corto del historial del comercio', () => {
  it.each([
    ['Sofía Ramírez', 'Sofía R.'],
    ['  Carla  de la iglesia ', 'Carla I.'],
    ['Ana', 'Ana'],
  ])('abrevia %s como %s', (name, short) => {
    expect(toShortName(name, null)).toBe(short);
  });

  it('rn23 no muestra el nombre de una cuenta dada de baja', () => {
    expect(toShortName('Sofía Ramírez', new Date())).toBe('Usuario dado de baja');
  });
});
