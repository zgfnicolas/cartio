import { describe, expect, it } from 'vitest';
import {
  InvalidMerchantListCursorError,
  decodeMerchantListCursor,
  encodeMerchantListCursor,
} from './merchants-listing.rules.ts';

const id = '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f';

describe('cursor del listado de comercios', () => {
  it('ida y vuelta conserva el puntaje exacto y el id', () => {
    const cursor = { adjustedScore: 4.123456789012345, id };
    expect(decodeMerchantListCursor(encodeMerchantListCursor(cursor))).toEqual(cursor);
  });

  it('rechaza cursores manipulados o con otra forma', () => {
    const invalid = [
      'no-es-base64-json',
      Buffer.from('{"adjustedScore":"4","id":"x"}').toString('base64url'),
      Buffer.from(JSON.stringify({ adjustedScore: 9, id })).toString('base64url'),
      Buffer.from(JSON.stringify({ adjustedScore: 4, id, extra: true })).toString('base64url'),
    ];
    for (const raw of invalid)
      expect(() => decodeMerchantListCursor(raw), raw).toThrow(InvalidMerchantListCursorError);
  });
});
