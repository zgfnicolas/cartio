import { describe, expect, it } from 'vitest';
import { isImagePath } from '../../lib/storage/storage.ts';
import { seedId } from './ids.ts';

describe('seedId', () => {
  it('es determinista: el mismo nombre da siempre el mismo id', () => {
    expect(seedId('merchant:cafe-aurora')).toBe(seedId('merchant:cafe-aurora'));
  });

  it('nombres distintos dan ids distintos', () => {
    expect(seedId('merchant:a')).not.toBe(seedId('merchant:b'));
  });

  it('tiene forma de UUID v4 en hexadecimal minúscula', () => {
    expect(seedId('user:ana-lopez')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('sirve para armar rutas de imagen que la API acepta (RN-17)', () => {
    const owner = seedId('merchant:cafe-aurora');
    expect(isImagePath(`merchants/${owner}/logo/${seedId('image:logo')}.png`)).toBe(true);
    expect(isImagePath(`avatars/${seedId('user:ana')}/${seedId('image:avatar')}.png`)).toBe(true);
  });
});
