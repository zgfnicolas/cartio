import { describe, expect, it } from 'vitest';
import { DEFAULT_STAMP_EXPIRATION_DAYS, stampExpiresAt } from './stamps.rules.ts';

describe('vencimiento de los sellos', () => {
  const createdAt = new Date('2026-12-06T15:30:00.000Z');

  it('rn06 el plazo por defecto es de 180 días', () => {
    expect(DEFAULT_STAMP_EXPIRATION_DAYS).toBe(180);
    expect(stampExpiresAt(createdAt, DEFAULT_STAMP_EXPIRATION_DAYS)).toEqual(
      new Date('2027-06-04T15:30:00.000Z'),
    );
  });

  it('rn06 suma el plazo a la creación en los bordes de 30 y 365 días', () => {
    expect(stampExpiresAt(createdAt, 30)).toEqual(new Date('2027-01-05T15:30:00.000Z'));
    expect(stampExpiresAt(createdAt, 365)).toEqual(new Date('2027-12-06T15:30:00.000Z'));
  });

  it('rn06 el sello ya creado conserva su vencimiento aunque cambie el plazo', () => {
    const before = stampExpiresAt(createdAt, 180);
    const after = stampExpiresAt(new Date('2026-12-07T15:30:00.000Z'), 30);
    expect(before).toEqual(new Date('2027-06-04T15:30:00.000Z'));
    expect(after).toEqual(new Date('2027-01-06T15:30:00.000Z'));
  });
});
