import { describe, expect, it } from 'vitest';

import { fakeAccessToken } from '../../../test/session';
import { tokenSubject } from './token-subject';

describe('tokenSubject', () => {
  it('lee el sub de un JWT sin verificar la firma', () => {
    expect(tokenSubject(fakeAccessToken('usuario-1'))).toBe('usuario-1');
  });

  it('decodifica base64url: los caracteres - y _ del payload', () => {
    const sub = '>>>???';
    const token = fakeAccessToken(sub);

    // Sin pasar - y _ a + y /, atob fallaría con este payload.
    expect(token.split('.')[1]).toMatch(/-/);
    expect(token.split('.')[1]).toMatch(/_/);
    expect(tokenSubject(token)).toBe(sub);
  });

  it('lee el sub de un token con las claims de la API', () => {
    const sub = '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b';
    const claims = {
      sub,
      role: 'customer',
      ev: true,
      sid: '6f1d2c3b-4a5e-4f60-8a71-92b3c4d5e6f7',
      jti: 'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
      iss: 'cartio-api',
      aud: 'cartio-web',
      iat: 1_796_000_000,
      exp: 1_796_000_900,
    };
    const payload = btoa(JSON.stringify(claims))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    expect(tokenSubject(`cabecera.${payload}.firma`)).toBe(sub);
  });

  it('dos tokens del mismo usuario dan el mismo sub', () => {
    expect(tokenSubject(fakeAccessToken('usuario-1', 'a'))).toBe(
      tokenSubject(fakeAccessToken('usuario-1', 'b')),
    );
  });

  it.each([
    ['sin token', null],
    ['un token que no es JWT', 'token-opaco'],
    ['un payload que no es JSON', 'a.no-es-json.c'],
    ['un payload sin sub', `a.${btoa(JSON.stringify({ jti: '1' }))}.c`],
    ['un sub que no es texto', `a.${btoa(JSON.stringify({ sub: 42 }))}.c`],
  ])('con %s da null', (_, token) => {
    expect(tokenSubject(token)).toBeNull();
  });
});
