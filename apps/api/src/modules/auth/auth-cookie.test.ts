import { describe, expect, it } from 'vitest';
import { readRefreshCookie, REFRESH_COOKIE_NAME } from './auth-cookie.ts';

const token = 'a'.repeat(43);
const cookie = `${REFRESH_COOKIE_NAME}=${token}`;

describe('cookie de refresh', () => {
  it('lee la cookie por su nombre exacto entre otras cookies', () => {
    expect(readRefreshCookie(`otra=val; ${cookie}; ${REFRESH_COOKIE_NAME}-vieja=otra`)).toBe(token);
    expect(readRefreshCookie(`${REFRESH_COOKIE_NAME}-vieja=${token}`)).toBeUndefined();
    expect(readRefreshCookie(undefined)).toBeUndefined();
  });

  it.each([
    `${cookie}; ${REFRESH_COOKIE_NAME}=${'b'.repeat(43)}`,
    `${REFRESH_COOKIE_NAME}=valor-no-valido`,
    `${REFRESH_COOKIE_NAME}=${token}=extra`,
    REFRESH_COOKIE_NAME,
    `otra=${'a'.repeat(4096)}; ${cookie}`,
  ])('rechaza la cookie inválida con el mismo 401', (header) => {
    expect(() => readRefreshCookie(header)).toThrow(
      expect.objectContaining({
        status: 401,
        code: 'unauthenticated',
        message: 'Iniciá sesión para continuar',
      }),
    );
  });
});
