import { describe, expect, it } from 'vitest';

import {
  adminPanelDestinations,
  clientDestinations,
  isCurrent,
  navigationFor,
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

    expect(ids(navigation.bottom)).toEqual(['merchants', 'scan', 'stamp-cards', 'my-qr']);
    expect(navigation.account).toEqual({ kind: 'user', href: '/perfil', current: false });
  });

  it('Mi QR y Mis sellos ya existen: los ve el cliente en las dos barras y el visitante no', () => {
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
    expect(ids(customer.bottom)).toEqual(['merchants', 'scan', 'stamp-cards', 'my-qr']);
    expect(customer.bottom.find((item) => item.id === 'my-qr')?.current).toBe(true);
    expect(stamps.bottom.find((item) => item.id === 'stamp-cards')?.current).toBe(true);
    expect(stamps.top.find((item) => item.id === 'stamp-cards')?.current).toBe(true);
    expect(ids(visitor.top)).toEqual(['merchants']);
    expect(ids(visitor.bottom)).toEqual(['merchants']);
  });

  // Destino provisorio de #208: se saca cuando #81 encienda el Inicio con sus botones.
  it('rn27 Escanear es solo del cliente con sesión y solo del celular', () => {
    const customer = navigationFor({
      status: 'authenticated',
      role: 'customer',
      pathname: '/escanear',
    });
    const visitor = navigationFor({ status: 'visitor', role: undefined, pathname: '/escanear' });
    const admin = navigationFor({ status: 'authenticated', role: 'admin', pathname: '/escanear' });
    const checking = navigationFor({ status: 'checking', role: undefined, pathname: '/escanear' });

    expect(customer.bottom.map((item) => item.label)).toEqual([
      'Comercios',
      'Escanear',
      'Mis sellos',
      'Mi QR',
    ]);
    expect(customer.bottom.find((item) => item.id === 'scan')).toMatchObject({
      href: '/escanear',
      current: true,
    });
    expect(ids(customer.top)).not.toContain('scan');
    for (const navigation of [visitor, admin, checking]) {
      expect(ids(navigation.bottom)).not.toContain('scan');
      expect(ids(navigation.top)).not.toContain('scan');
    }
  });

  it('con todos los destinos encendidos, el cliente ve los suyos y Mi QR en las dos barras', () => {
    const navigation = navigationFor(
      { status: 'authenticated', role: 'customer', pathname: '/' },
      allReady,
    );
    expect(ids(navigation.bottom)).toEqual([
      'home',
      'merchants',
      'scan',
      'assistant',
      'stamp-cards',
      'my-qr',
    ]);
    expect(ids(navigation.top)).toEqual(['home', 'merchants', 'assistant', 'stamp-cards', 'my-qr']);
  });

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
  it('no muestra destinos del panel mientras no existen sus pantallas', () => {
    expect(panelItems(adminPanelDestinations, '/admin/comercios')).toEqual([]);
  });

  it('marca el destino más específico cuando uno está debajo de otro', () => {
    const ready: PanelDestination[] = adminPanelDestinations.map((d) => ({ ...d, ready: true }));

    const items = panelItems(ready, '/admin/comercios/nuevo');

    expect(items.filter((item) => item.current).map((item) => item.id)).toEqual([
      'admin-new-merchant',
    ]);
  });
});
