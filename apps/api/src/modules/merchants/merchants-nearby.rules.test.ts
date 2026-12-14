import { describe, expect, it } from 'vitest';
import {
  InvalidMerchantNearbyCursorError,
  decodeMerchantNearbyCursor,
  encodeMerchantNearbyCursor,
} from './merchants-nearby.rules.ts';

const id = '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f';

describe('cursor de búsqueda por cercanía', () => {
  it('ida y vuelta conserva la distancia exacta y el id, incluso en 0', () => {
    for (const distanceMetersExact of [0, 342.8172635]) {
      const cursor = { distanceMetersExact, id };
      expect(decodeMerchantNearbyCursor(encodeMerchantNearbyCursor(cursor))).toEqual(cursor);
    }
  });

  it('rechaza cursores manipulados o con otra forma', () => {
    const invalid = [
      'no-es-base64-json',
      Buffer.from(JSON.stringify({ distanceMetersExact: '100', id })).toString('base64url'),
      Buffer.from(JSON.stringify({ distanceMetersExact: 100, id: 'no-es-uuid' })).toString(
        'base64url',
      ),
      Buffer.from(JSON.stringify({ distanceMetersExact: -1, id })).toString('base64url'),
      Buffer.from(JSON.stringify({ distanceMetersExact: 100, id, extra: true })).toString(
        'base64url',
      ),
    ];
    for (const raw of invalid) {
      expect(() => decodeMerchantNearbyCursor(raw), raw).toThrow(InvalidMerchantNearbyCursorError);
    }
  });
});
