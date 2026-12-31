import { describe, expect, it } from 'vitest';

import { routes } from '@/lib/routes';

import {
  accountAccessItemsFor,
  adminPanelDestinations,
  clientDestinations,
  isCurrent,
  navigationAudiencesFor,
  navigationFor,
  ownerPanelDestinations,
  panelItems,
  topNavigationFor,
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
    ['/comercios', 'merchants'],
    ['/platos', 'merchants'],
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

describe('topNavigationFor', () => {
  it('rn27 en checking o sin role (GET /me pendiente) falla cerrado mostrando solo Comercios', () => {
    expect(
      topNavigationFor({ status: 'checking', role: undefined, pathname: '/' }).map(
        (item) => item.label,
      ),
    ).toEqual(['Comercios']);
    expect(
      topNavigationFor({ status: 'authenticated', role: undefined, pathname: '/perfil' }).map(
        (item) => item.label,
      ),
    ).toEqual(['Comercios']);
  });

  it('para visitantes devuelve las 4 anclas de portada', () => {
    const items = topNavigationFor({ status: 'visitor', role: undefined, pathname: '/' });
    expect(items.map((item) => [item.href, item.sectionId])).toEqual([
      ['/#explorar', 'explorar'],
      ['/#mejor-puntuados', 'mejor-puntuados'],
      ['/#como-funciona', 'como-funciona'],
      ['/#roles', 'roles'],
    ]);
  });

  it('rn27 admin manda sobre sessionRole operativo, excluye enlaces de cliente y marca rutas hijas', () => {
    const adminOnEdit = topNavigationFor({
      status: 'authenticated',
      role: 'admin',
      sessionRole: 'owner',
      pathname: '/admin/comercios/123/editar',
    });
    expect(adminOnEdit.map((item) => item.label)).toEqual([
      'Comercios',
      'Panel comercios',
      'Denuncias',
      'Nuevo comercio',
    ]);
    expect(adminOnEdit.find((item) => item.id === 'admin-merchants')?.current).toBe(true);
    expect(adminOnEdit.find((item) => item.id === 'admin-new-merchant')?.current).toBe(false);

    const adminOnFlags = topNavigationFor({
      status: 'authenticated',
      role: 'admin',
      pathname: routes.adminFlags,
    });
    expect(adminOnFlags.find((item) => item.id === 'admin-flags')?.current).toBe(true);

    const adminOnNew = topNavigationFor({
      status: 'authenticated',
      role: 'admin',
      pathname: routes.adminNewMerchant,
    });
    expect(adminOnNew.find((item) => item.id === 'admin-new-merchant')?.current).toBe(true);
    expect(adminOnNew.find((item) => item.id === 'admin-merchants')?.current).toBe(false);
  });

  it('cliente, dueño y empleado ven los destinos de cliente (incluido Escanear) y su bloque operativo', () => {
    const customerOnMerchant = topNavigationFor({
      status: 'authenticated',
      role: 'customer',
      sessionRole: 'customer',
      pathname: '/comercios/cafe-sur',
    });
    expect(customerOnMerchant.map((item) => item.label)).toEqual([
      'Comercios',
      'Mis sellos',
      'Escanear',
      'Mi QR',
      'Favoritos',
    ]);
    expect(customerOnMerchant.find((item) => item.id === 'merchants')?.current).toBe(true);

    const ownerItems = topNavigationFor({
      status: 'authenticated',
      role: 'customer',
      sessionRole: 'owner',
      pathname: '/panel',
    });
    expect(ownerItems.map((item) => item.label)).toEqual([
      'Comercios',
      'Mis sellos',
      'Escanear',
      'Mi QR',
      'Favoritos',
      'Panel',
      'Modo caja',
    ]);
    expect(ownerItems.find((item) => item.id === 'owner-panel')?.current).toBe(true);

    const staffItems = topNavigationFor({
      status: 'authenticated',
      role: 'customer',
      sessionRole: 'staff',
      pathname: '/caja',
    });
    expect(staffItems.map((item) => item.label)).toEqual([
      'Comercios',
      'Mis sellos',
      'Escanear',
      'Mi QR',
      'Favoritos',
      'Modo caja',
    ]);
    expect(staffItems.find((item) => item.id === 'cashier')?.current).toBe(true);
  });
});

describe('accountAccessItemsFor', () => {
  it('unifica nombres, orden e íconos entre AccountMenu y /perfil para cliente, dueño y empleado', () => {
    const inMenu = accountAccessItemsFor({
      role: 'customer',
      sessionRole: 'owner',
      emailVerified: true,
      pathname: '/perfil',
      includeProfileLink: true,
    });
    const inProfile = accountAccessItemsFor({
      role: 'customer',
      sessionRole: 'owner',
      emailVerified: true,
      pathname: '/perfil',
      includeProfileLink: false,
    });

    expect(inMenu.map((i) => i.label)).toEqual([
      'Mi perfil',
      'Mi QR',
      'Escanear QR',
      'Mis reseñas',
      'Favoritos',
      'Panel del dueño',
      'Modo caja',
      'Contraseña',
      'Sesiones',
    ]);
    expect(inProfile.map((i) => [i.id, i.label, i.href, i.icon])).toEqual(
      inMenu.slice(1).map((i) => [i.id, i.label, i.href, i.icon]),
    );

    const staff = accountAccessItemsFor({
      role: 'customer',
      sessionRole: 'staff',
      emailVerified: true,
      pathname: '/perfil',
      includeProfileLink: false,
    });
    expect(staff.map((i) => i.label)).toEqual([
      'Mi QR',
      'Escanear QR',
      'Mis reseñas',
      'Favoritos',
      'Modo caja',
      'Contraseña',
      'Sesiones',
    ]);
  });

  it('rn22 oculta Mis reseñas sin email verificado y mantiene Mi QR, Escanear QR, Favoritos y Sesiones', () => {
    const unverified = accountAccessItemsFor({
      role: 'customer',
      sessionRole: 'customer',
      emailVerified: false,
      pathname: '/perfil',
      includeProfileLink: true,
    });
    expect(unverified.map((i) => i.label)).toEqual([
      'Mi perfil',
      'Mi QR',
      'Escanear QR',
      'Favoritos',
      'Contraseña',
      'Sesiones',
    ]);
  });

  it('rn27 admin solo ve sus accesos de gestión y seguridad; sin role ni sessionRole falla cerrado', () => {
    const admin = accountAccessItemsFor({
      role: 'admin',
      sessionRole: 'owner',
      emailVerified: true,
      pathname: '/perfil',
      includeProfileLink: true,
    });
    expect(admin.map((i) => i.label)).toEqual([
      'Mi perfil',
      'Panel comercios',
      'Denuncias',
      'Contraseña',
      'Sesiones',
    ]);

    const unknown = accountAccessItemsFor({
      role: undefined,
      sessionRole: undefined,
      emailVerified: false,
      pathname: '/perfil',
      includeProfileLink: true,
    });
    expect(unknown.map((i) => i.label)).toEqual(['Mi perfil', 'Contraseña', 'Sesiones']);

    // RN-27: sin `role` confirmado por `GET /me`, aunque llegue `sessionRole`, falla cerrado.
    const unknownWithSessionRole = accountAccessItemsFor({
      role: undefined,
      sessionRole: 'owner',
      emailVerified: true,
      pathname: '/perfil',
      includeProfileLink: true,
    });
    expect(unknownWithSessionRole.map((i) => i.label)).toEqual([
      'Mi perfil',
      'Contraseña',
      'Sesiones',
    ]);

    // RN-27: estado contradictorio (`role: 'customer'` + `sessionRole: 'admin'`) falla cerrado.
    const contradictory = accountAccessItemsFor({
      role: 'customer',
      sessionRole: 'admin',
      emailVerified: true,
      pathname: '/perfil',
      includeProfileLink: true,
    });
    expect(contradictory.map((i) => i.label)).toEqual(['Mi perfil', 'Contraseña', 'Sesiones']);
  });

  it('rn22 oculta accesos operativos de dueño si el email no está verificado y marca current y section', () => {
    const unverifiedOwner = accountAccessItemsFor({
      role: 'customer',
      sessionRole: 'owner',
      emailVerified: false,
      pathname: '/favoritos',
      includeProfileLink: true,
    });
    expect(unverifiedOwner.map((i) => i.label)).toEqual([
      'Mi perfil',
      'Mi QR',
      'Escanear QR',
      'Favoritos',
      'Contraseña',
      'Sesiones',
    ]);
    expect(unverifiedOwner.find((i) => i.id === 'favorites')?.current).toBe(true);
    expect(unverifiedOwner.find((i) => i.id === 'profile')?.current).toBe(false);

    const pureCustomer = accountAccessItemsFor({
      role: 'customer',
      sessionRole: 'customer',
      emailVerified: true,
      pathname: '/perfil/sesiones',
      includeProfileLink: true,
    });
    expect(pureCustomer.filter((i) => i.section === 'operational')).toEqual([]);
    expect(pureCustomer.find((i) => i.id === 'sessions')?.current).toBe(true);
    expect(pureCustomer.find((i) => i.id === 'sessions')?.section).toBe('security');

    const ownerOnPanel = accountAccessItemsFor({
      role: 'customer',
      sessionRole: 'owner',
      emailVerified: true,
      pathname: '/panel/123',
      includeProfileLink: true,
    });
    expect(ownerOnPanel.find((i) => i.id === 'owner-panel')?.current).toBe(true);
    expect(ownerOnPanel.find((i) => i.id === 'owner-panel')?.section).toBe('operational');

    const adminOnFlags = accountAccessItemsFor({
      role: 'admin',
      sessionRole: 'admin',
      emailVerified: true,
      pathname: '/admin/denuncias',
      includeProfileLink: true,
    });
    expect(adminOnFlags.find((i) => i.id === 'admin-flags')?.current).toBe(true);
    expect(adminOnFlags.find((i) => i.id === 'admin-flags')?.section).toBe('operational');
    expect(adminOnFlags.find((i) => i.id === 'admin-merchants')?.current).toBe(false);
  });
});
