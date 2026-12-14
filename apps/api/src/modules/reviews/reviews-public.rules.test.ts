import { describe, expect, it } from 'vitest';
import {
  DEACTIVATED_AUTHOR_NAME,
  InvalidReviewListCursorError,
  decodePublicReviewCursor,
  encodePublicReviewCursor,
  toReviewAuthorName,
} from './reviews-public.rules.ts';

describe('reglas de reseñas públicas', () => {
  it('hu04 extrae el nombre de pila de usuarios activos sin exponer apellidos y usa respaldo ante blancos', () => {
    expect(toReviewAuthorName('Facundo Gómez', null)).toBe('Facundo');
    expect(toReviewAuthorName('  María   José Pérez  ', null)).toBe('María');
    expect(toReviewAuthorName('Ana', null)).toBe('Ana');
    expect(toReviewAuthorName('', null)).toBe('Cliente');
    expect(toReviewAuthorName('   ', null)).toBe('Cliente');
  });

  it('rn23 conserva "Usuario dado de baja" completo para autores dados de baja', () => {
    const deactivatedAt = new Date('2026-12-06T12:00:00.000Z');
    expect(toReviewAuthorName('Usuario dado de baja', deactivatedAt)).toBe(DEACTIVATED_AUTHOR_NAME);
    expect(toReviewAuthorName('Facundo Gómez', deactivatedAt)).toBe(DEACTIVATED_AUTHOR_NAME);
    expect(toReviewAuthorName('Usuario dado de baja', null)).toBe(DEACTIVATED_AUTHOR_NAME);
  });

  it('codifica y decodifica el cursor de paginación y rechaza valores manipulados', () => {
    const cursor = {
      createdAt: new Date('2026-12-06T15:30:00.123Z'),
      id: '33333333-3333-4333-8333-333333333333',
    };
    const encoded = encodePublicReviewCursor(cursor);
    expect(decodePublicReviewCursor(encoded)).toEqual(cursor);

    const invalidCursors = [
      '',
      '!!!no-base64url!!!',
      Buffer.from('no-es-json').toString('base64url'),
      Buffer.from(JSON.stringify({ id: cursor.id })).toString('base64url'),
      Buffer.from(JSON.stringify({ createdAt: 'no-es-fecha', id: cursor.id })).toString(
        'base64url',
      ),
      Buffer.from(
        JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: '123' }),
      ).toString('base64url'),
      Buffer.from(
        JSON.stringify({ createdAt: cursor.createdAt.toISOString(), id: cursor.id, extra: 1 }),
      ).toString('base64url'),
    ];
    for (const invalid of invalidCursors) {
      expect(() => decodePublicReviewCursor(invalid)).toThrow(InvalidReviewListCursorError);
    }
  });
});
