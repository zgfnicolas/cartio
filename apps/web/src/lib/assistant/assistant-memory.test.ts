import { describe, expect, it } from 'vitest';

import { capitalizeLabel, formatAppliedPreferences } from './assistant-memory';

describe('formatAppliedPreferences (RN-43)', () => {
  it('rn43 dice qué tuvo en cuenta, con el texto del servidor', () => {
    expect(formatAppliedPreferences([{ label: 'sos vegano' }])).toBe(
      'Tuve en cuenta que sos vegano.',
    );
  });

  it('rn43 une varias preferencias con comas y una "y"', () => {
    expect(
      formatAppliedPreferences([
        { label: 'sos vegano' },
        { label: 'evitás maní' },
        { label: 'buscás por nueva cordoba' },
      ]),
    ).toBe('Tuve en cuenta que sos vegano, evitás maní y buscás por nueva cordoba.');
    expect(formatAppliedPreferences([{ label: 'sos vegano' }, { label: 'evitás maní' }])).toBe(
      'Tuve en cuenta que sos vegano y evitás maní.',
    );
  });

  it('rn43 sin preferencias aplicadas no hay línea', () => {
    expect(formatAppliedPreferences(undefined)).toBeUndefined();
    expect(formatAppliedPreferences([])).toBeUndefined();
    expect(formatAppliedPreferences([{ label: '  ' }])).toBeUndefined();
  });
});

describe('capitalizeLabel', () => {
  it('pone la primera letra en mayúscula', () => {
    expect(capitalizeLabel('sos vegano')).toBe('Sos vegano');
    expect(capitalizeLabel('évitás')).toBe('Évitás');
    expect(capitalizeLabel('')).toBe('');
  });
});
