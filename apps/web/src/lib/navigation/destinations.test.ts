import { describe, expect, it } from 'vitest';

import {
  adminPanelDestinations,
  clientDestinations,
  isCurrent,
  navigationAudiencesFor,
  navigationFor,
  ownerPanelDestinations,
  panelItems,
  type Destination,
  type PanelDestination,
} from './destinations';

const ids = (items: { id: string }[]) => items.map((item) => item.id);

/** Todos los destinos de cliente ya encendidos: así la regla por rol se prueba sin el `ready`. */
const allReady: Destination[] = clientDestinations.map((destination) => ({
  ...destination,
  ready: true,
}));

/** Destinos que solo ve un cliente: los que el admin nunca puede ver (RN-27). */
const customerOnlyIds = allReady
  .filter((destination) => !destination.audience.includes('admin'))
  .map((destination) => destination.id);

describe('navigationFor', () => {
  it('al visitante le muestra Comercios y ofrece ingresar volviendo a la ruta actual', () => {
    const navigation = navigationFor({ status: 'visitor', role: undefined, pathname: '/' });

    expect(ids(navigation.bottom)).toEqual(['merchants']);
    expect(ids(navigation.top)).toEqual(['merchants']);
    expect(navigation.account).toEqual({ kind: 'visitor', href: '/ingresar?next=%2F' });
  });

  it('al cliente le muestra sus destinos listos y la cuenta lleva al perfil', () => {
    const navigation = navigationFor({ status: 'authenticated', role: 'customer', pathname: '/' });

    expect(ids(navigation.bottom)).toEqual(['merchants', 'stamp-cards']);
    expect(navigation.account).toEqual({ kind: 'user', href: '/perfil', current: false });
  });

  it('#220 el cliente llega a sumar sello por Mis sellos: la barra inferior no lleva Escanear ni Mi QR', () => {
    const customer = navigationFor({
      status: 'authenticated',
      role: 'customer',
      pathname: '/mi-qr',
    });
    const stamps = navigationFor({
      status: 'authenticated',
      role: 'customer',
      pathname: '/mis-sellos',
    });
    const visitor = navigationFor({ status: 'visitor', role: undefined, pathname: '/' });

    expect(ids(customer.top)).toEqual(['merchants', 'stamp-cards', 'my-qr']);
    expect(customer.top.find((item) => item.id === 'my-qr')?.current).toBe(true);
    expect(ids(customer.bottom)).toEqual(['merchants', 'stamp-cards']);
    expect(stamps.bottom.find((item) => item.id === 'stamp-cards')?.current).toBe(true);
    expect(stamps.top.find((item) => item.id === 'stamp-cards')?.current).toBe(true);
    expect(ids(visitor.top)).toEqual(['merchants']);
    expect(ids(visitor.bottom)).toEqual(['merchants']);
  });

  it('con todos los destinos encendidos, el cliente ve los suyos y Mi QR solo arriba', () => {
    const navigation = navigationFor(
      { status: 'authenticated', role: 'customer', pathname: '/' },
      allReady,
    );
    expect(ids(navigation.bottom)).toEqual(['home', 'merchants', 'stamp-cards']);
    expect(ids(navigation.top)).toEqual(['home', 'merchants', 'stamp-cards', 'my-qr']);
  });

  it('#258 la barra inferior no pasa de 4 lugares contando la cuenta', () => {
    for (const status of ['visitor', 'authenticated'] as const) {
      const role = status === 'authenticated' ? 'customer' : undefined;
      const navigation = navigationFor({ status, role, pathname: '/' });
      expect(navigation.bottom.length + 1).toBeLessThanOrEqual(4);
    }
  });

  it.todo('#258 con Inicio encendido serían 5 lugares: falta decidir si se fusiona con Comercios');

  it('rn27 el admin no ve destinos de cliente', () => {
    const navigation = navigationFor(
      { status: 'authenticated', role: 'admin', pathname: '/' },
      allReady,
    );

    expect(customerOnlyIds.length).toBeGreaterThan(0);
    for (const id of customerOnlyIds) {
      expect(ids(navigation.bottom)).not.toContain(id);
      expect(ids(navigation.top)).not.toContain(id);
    }
    expect(ids(navigation.bottom)).toEqual(['merchants']);
    expect(navigation.account.kind).toBe('user');
  });

  it('rn27 sin el rol todavía no muestra destinos que el admin no puede ver', () => {
    const navigation = navigationFor(
      { status: 'authenticated', role: undefined, pathname: '/' },
      allReady,
    );

    for (const id of customerOnlyIds) expect(ids(navigation.bottom)).not.toContain(id);
  });

  it('mientras recupera la sesión deja la cuenta pendiente', () => {
    const navigation = navigationFor({ status: 'checking', role: undefined, pathname: '/' });

    expect(navigation.account).toEqual({ kind: 'checking' });
    expect(ids(navigation.bottom)).toEqual(['merchants']);
  });

  it('no muestra los destinos que todavía no tienen pantalla', () => {
    const navigation = navigationFor({ status: 'authenticated', role: 'customer', pathname: '/' });
    const notReady = clientDestinations.filter((d) => !d.ready).map((d) => d.id);

    expect(notReady.length).toBeGreaterThan(0);
    for (const id of notReady) {
      expect(ids(navigation.bottom)).not.toContain(id);
      expect(ids(navigation.top)).not.toContain(id);
    }
  });

  it.each([
    ['/', 'merchants'],
    ['/comercios/cafe-anden', 'merchants'],
    ['/mis-sellos', 'stamp-cards'],
  ])('en %s marca %s como actual', (pathname, id) => {
    const navigation = navigationFor({ status: 'authenticated', role: 'customer', pathname });

    expect(navigation.bottom.find((item) => item.current)?.id).toBe(id);
    expect(navigation.top.find((item) => item.current)?.id).toBe(id);
  });

  it.each(['/perfil', '/perfil/baja', '/favoritos'])(
    'en %s marca la cuenta y ningún destino',
    (pathname) => {
      const navigation = navigationFor({ status: 'authenticated', role: 'customer', pathname });

      expect(navigation.account).toMatchObject({ kind: 'user', current: true });
      expect(navigation.bottom.some((item) => item.current)).toBe(false);
    },
  );
});

describe('navigationAudiencesFor', () => {
  it('rn27 restringe el pie a destinos comunes mientras se resuelve sesión o rol', () => {
    expect(navigationAudiencesFor('checking', undefined)).toEqual(['visitor', 'customer', 'admin']);
    expect(navigationAudiencesFor('authenticated', undefined)).toEqual(['customer', 'admin']);
    expect(navigationAudiencesFor('authenticated', 'admin')).toEqual(['admin']);
    expect(navigationAudiencesFor('visitor', undefined)).toEqual(['visitor']);
  });
});

describe('isCurrent', () => {
  it('la raíz solo es actual en la raíz', () => {
    expect(isCurrent('/', { href: '/' })).toBe(true);
    expect(isCurrent('/perfil', { href: '/' })).toBe(false);
  });

  it('no confunde una ruta con otra que empieza igual', () => {
    expect(isCurrent('/perfil/baja', { href: '/perfil' })).toBe(true);
    expect(isCurrent('/perfiles', { href: '/perfil' })).toBe(false);
  });
});

describe('panelItems', () => {
  it('muestra Comercios, Nuevo comercio y Denuncias en el panel administrador', () => {
    expect(panelItems(adminPanelDestinations, '/admin/comercios').map((item) => item.id)).toEqual([
      'admin-merchants',
      'admin-new-merchant',
      'admin-flags',
    ]);
  });

  it('arma el panel del dueño con el comercio de la URL y solo las pantallas que existen', () => {
    const items = panelItems(ownerPanelDestinations('abc'), '/panel/abc/empleados');

    expect(items.map(({ label, href, current }) => [label, href, current])).toEqual([
      ['Perfil y horarios', '/panel/abc', false],
      ['Menú', '/panel/abc/menu', false],
      ['Programa de sellos', '/panel/abc/programa', false],
      ['Empleados', '/panel/abc/empleados', true],
      ['Reseñas', '/panel/abc/resenas', false],
      ['Métricas y visitas', '/panel/abc/metricas', false],
    ]);
  });

  it('marca el destino más específico cuando uno está debajo de otro', () => {
    const ready: PanelDestination[] = adminPanelDestinations.map((d) => ({ ...d, ready: true }));

    const items = panelItems(ready, '/admin/comercios/nuevo');

    expect(items.filter((item) => item.current).map((item) => item.id)).toEqual([
      'admin-new-merchant',
    ]);
  });
});
