import { describe, expect, it } from 'vitest';

import { loginPath, merchantPath, redemptionPath, routes, safeNextPath } from './routes';

const origin = 'https://cartio.example';

describe('routes', () => {
  it('suma las rutas de los mails a las propias de la web', () => {
    expect(routes).toMatchObject({
      home: '/',
      login: '/ingresar',
      register: '/registrarse',
      terms: '/terminos-y-privacidad',
      merchantOnboarding: '/sumar-comercio',
      profile: '/perfil',
      myQr: '/mi-qr',
      scan: '/escanear',
      stamps: '/mis-sellos',
      resetPassword: '/recuperar-contrasena',
      setPassword: '/definir-contrasena',
      verifyEmail: '/verificar-email',
    });
  });

  it('loginPath codifica la ruta de vuelta en next', () => {
    expect(loginPath('/perfil')).toBe('/ingresar?next=%2Fperfil');
    expect(loginPath('/perfil?x=1&y=2')).toBe('/ingresar?next=%2Fperfil%3Fx%3D1%26y%3D2');
  });

  it('merchantPath arma la ruta pública codificando el slug', () => {
    expect(merchantPath('cafe-sur')).toBe('/comercios/cafe-sur');
    expect(merchantPath('cafe sur')).toBe('/comercios/cafe%20sur');
  });

  it('redemptionPath arma la ruta privada del canje codificando el id', () => {
    expect(redemptionPath('00000000-0000-4000-8000-000000000001')).toBe(
      '/canjes/00000000-0000-4000-8000-000000000001',
    );
    expect(redemptionPath('id con espacio')).toBe('/canjes/id%20con%20espacio');
  });
});

describe('safeNextPath', () => {
  it.each([
    ['/perfil', '/perfil'],
    ['/perfil?x=1#y', '/perfil?x=1#y'],
    ['/comercios/la-esquina', '/comercios/la-esquina'],
  ])('acepta la ruta del mismo sitio %s', (next, expected) => {
    expect(safeNextPath(next, origin)).toBe(expected);
  });

  it.each([
    ['//evil.com'],
    ['/\\evil.com'],
    ['/\t/evil.com'],
    // Segmentos de punto que `URL` resuelve a `//evil.com`.
    ['/.//evil.com'],
    ['/..//evil.com'],
    ['/a/..//evil.com'],
    ['/a/../\\/evil.com'],
    ['/./\\/evil.com'],
    ['/%2e//evil.com'],
    ['https://evil.com'],
    ['javascript:alert(1)'],
    ['perfil'],
    [''],
    [null],
    [undefined],
  ])('con %j vuelve al inicio', (next) => {
    expect(safeNextPath(next, origin)).toBe('/');
  });

  it('por defecto compara con el origen de la página', () => {
    expect(safeNextPath('/perfil')).toBe('/perfil');
    expect(safeNextPath('//evil.com')).toBe('/');
  });
});
