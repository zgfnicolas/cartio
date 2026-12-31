import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Store } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UserLocationProvider } from '@/lib/merchants/user-location-context';
import { VISITOR_LANDING_SECTIONS } from '@/lib/navigation/destinations';
import { routes } from '@/lib/routes';

import { expectNoAxeViolations } from '../../../test/axe';
import { TopNav } from './top-nav';

const navigation = vi.hoisted(() => ({ pathname: '/', push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push }),
}));

vi.mock('./area-picker-canvas', () => ({
  AreaPickerCanvas: () => <div data-testid="mock-area-canvas" />,
}));

const baseItems = [
  { id: 'merchants', label: 'Comercios', href: routes.home, icon: Store, current: true },
];

const originalIntersectionObserver = globalThis.IntersectionObserver;

afterEach(() => {
  navigation.pathname = '/';
  globalThis.IntersectionObserver = originalIntersectionObserver;
  vi.unstubAllEnvs();
});

describe('TopNav', () => {
  it('para visitantes muestra píldora de zona e Ingresar, sin Crear cuenta, Probar demo ni Sumá tu comercio', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    const { container, rerender } = render(
      <TopNav
        items={baseItems}
        account={{ kind: 'visitor', href: routes.login }}
        user={undefined}
      />,
    );

    screen.getByRole('button', {
      name: 'Zona de búsqueda: Corrientes · Elegir zona. Cambiar zona',
    });
    expect(screen.queryByRole('link', { name: 'Sumá tu comercio' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(routes.login);
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    await expectNoAxeViolations(container);

    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    rerender(
      <TopNav
        items={baseItems}
        account={{ kind: 'visitor', href: routes.login }}
        user={undefined}
      />,
    );
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(routes.login);
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('con sesión iniciada muestra menú de cuenta desplegable accesible (axe abierto) y oculta accesos de visitante', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    const user = userEvent.setup();
    const { container } = render(
      <TopNav
        items={baseItems}
        account={{ kind: 'user', href: routes.profile, current: false }}
        user={{ name: 'Ana Gómez', photoUrl: null, emailVerified: true, role: 'customer' }}
        sessionRole="customer"
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Cuenta de Ana Gómez' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.getAttribute('aria-haspopup')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Sumá tu comercio' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).toBeNull();

    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const profileLink = screen.getByRole('link', { name: 'Mi perfil' });
    expect(profileLink.getAttribute('href')).toBe(routes.profile);
    screen.getByRole('link', { name: 'Mi QR' });
    screen.getByRole('link', { name: 'Escanear QR' });
    screen.getByRole('link', { name: 'Mis reseñas' });
    screen.getByRole('link', { name: 'Favoritos' });
    screen.getByRole('link', { name: 'Sesiones' });
    expect(screen.queryByRole('link', { name: 'Panel del dueño' })).toBeNull();
    await expectNoAxeViolations(container);

    // Cierre con Escape devolviendo el foco al botón de cuenta.
    await user.keyboard('{Escape}');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });

  it('rn22 y rn27 oculta Mis reseñas sin email verificado y en admin solo ofrece gestión', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <TopNav
        items={baseItems}
        account={{ kind: 'user', href: routes.profile, current: false }}
        user={{
          name: 'Cliente Sin Verificar',
          photoUrl: null,
          emailVerified: false,
          role: 'customer',
        }}
        sessionRole="customer"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Cuenta de Cliente Sin Verificar' }));
    expect(screen.queryByRole('link', { name: 'Mis reseñas' })).toBeNull();
    screen.getByRole('link', { name: 'Favoritos' });

    rerender(
      <TopNav
        items={baseItems}
        account={{ kind: 'user', href: routes.profile, current: false }}
        user={{ name: 'Admin Cartio', photoUrl: null, emailVerified: true, role: 'admin' }}
        sessionRole="admin"
      />,
    );
    screen.getByRole('link', { name: 'Mi perfil' });
    screen.getByRole('link', { name: 'Sesiones' });
    screen.getByRole('link', { name: 'Panel comercios' });
    screen.getByRole('link', { name: 'Denuncias' });
    expect(screen.queryByRole('link', { name: 'Mis reseñas' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Favoritos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Escanear QR' })).toBeNull();
  });

  it('abre AreaSelectorDialog desde la píldora, actualiza la etiqueta a bg-orange-soft y cambia sombra al scrollear', async () => {
    const user = userEvent.setup();
    render(
      <UserLocationProvider>
        <TopNav
          items={baseItems}
          account={{ kind: 'visitor', href: routes.login }}
          user={undefined}
        />
      </UserLocationProvider>,
    );

    const header = screen.getByRole('banner');
    expect(header.classList).toContain('bg-cream');
    expect(header.classList).toContain('shadow-sm');
    act(() => {
      Object.defineProperty(window, 'scrollY', { configurable: true, value: 40 });
      window.dispatchEvent(new Event('scroll'));
    });
    expect(header.classList).toContain('shadow-md');
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });

    const pill = screen.getByRole('button', {
      name: 'Zona de búsqueda: Corrientes · Elegir zona. Cambiar zona',
    });
    await user.click(pill);
    const dialog = await screen.findByRole('dialog', { name: '¿Por qué zona querés explorar?' });
    await user.click(within(dialog).getByRole('button', { name: 'Costanera Norte' }));
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar zona' }));

    const updatedPill = screen.getByRole('button', {
      name: 'Zona de búsqueda: Costanera Norte · 2 km. Cambiar zona',
    });
    expect(updatedPill.classList).toContain('bg-orange-soft');
    // RN-47: la portada no ordena por zona, así que elegirla lleva al catálogo.
    expect(navigation.push).toHaveBeenCalledWith('/comercios');
  });

  it('en la portada, ubicarse por GPS también lleva al catálogo', async () => {
    navigation.push.mockClear();
    const original = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) =>
          success({ coords: { longitude: -58.83, latitude: -27.47 } } as GeolocationPosition),
      },
    });
    const user = userEvent.setup();
    render(
      <UserLocationProvider>
        <TopNav
          items={baseItems}
          account={{ kind: 'visitor', href: routes.login }}
          user={undefined}
        />
      </UserLocationProvider>,
    );

    await user.click(screen.getByRole('button', { name: /Zona de búsqueda/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Usar mi ubicación aproximada' }));

    expect(navigation.push).toHaveBeenCalledWith('/comercios');
    if (original) Object.defineProperty(navigator, 'geolocation', original);
    else Reflect.deleteProperty(navigator, 'geolocation');
  });

  it('en la portada, cerrar el selector sin aplicar no cambia de pantalla', async () => {
    navigation.push.mockClear();
    const user = userEvent.setup();
    render(
      <UserLocationProvider>
        <TopNav
          items={baseItems}
          account={{ kind: 'visitor', href: routes.login }}
          user={undefined}
        />
      </UserLocationProvider>,
    );

    await user.click(screen.getByRole('button', { name: /Zona de búsqueda/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Costanera Norte' }));
    await user.keyboard('{Escape}');

    expect(navigation.push).not.toHaveBeenCalled();
  });

  it('fuera de la portada, elegir una zona no cambia de pantalla', async () => {
    navigation.pathname = '/comercios';
    navigation.push.mockClear();
    const user = userEvent.setup();
    render(
      <UserLocationProvider>
        <TopNav
          items={baseItems}
          account={{ kind: 'visitor', href: routes.login }}
          user={undefined}
        />
      </UserLocationProvider>,
    );

    await user.click(screen.getByRole('button', { name: /Zona de búsqueda/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Costanera Norte' }));
    await user.click(within(dialog).getByRole('button', { name: 'Aplicar zona' }));

    expect(navigation.push).not.toHaveBeenCalled();
  });

  it('scroll-spy marca aria-current="location" en /, limpia al salir al hero y usa Link fuera de /', () => {
    const sectionItems = VISITOR_LANDING_SECTIONS.map((s) => ({
      ...s,
      current: false,
      kind: 'primary' as const,
    }));

    const sections = VISITOR_LANDING_SECTIONS.map((s) => {
      const el = document.createElement('section');
      el.id = s.sectionId;
      document.body.appendChild(el);
      return el;
    });

    let callback: IntersectionObserverCallback | undefined;
    const disconnect = vi.fn();
    globalThis.IntersectionObserver = vi.fn(function (
      this: IntersectionObserver,
      cb: IntersectionObserverCallback,
    ) {
      callback = cb;
      this.observe = vi.fn();
      this.unobserve = vi.fn();
      this.disconnect = disconnect;
    }) as unknown as typeof IntersectionObserver;

    const { rerender, unmount } = render(
      <TopNav
        items={sectionItems}
        account={{ kind: 'visitor', href: routes.login }}
        user={undefined}
      />,
    );

    // En `/` usa hash directo (#...)
    const rolesLink = screen.getByRole('link', { name: 'Roles' });
    expect(rolesLink.getAttribute('href')).toBe('#roles');

    act(() => {
      callback?.(
        [{ target: sections[3]!, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(rolesLink.getAttribute('aria-current')).toBe('location');

    // Al volver al hero (deja de intersecar) limpia aria-current.
    act(() => {
      callback?.(
        [{ target: sections[3]!, isIntersecting: false } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });
    expect(rolesLink.hasAttribute('aria-current')).toBe(false);

    // Fuera de `/` renderiza /#roles para navegar con Link sin recargar.
    navigation.pathname = '/quienes-somos';
    rerender(
      <TopNav
        items={sectionItems}
        account={{ kind: 'visitor', href: routes.login }}
        user={undefined}
      />,
    );
    expect(screen.getByRole('link', { name: 'Roles' }).getAttribute('href')).toBe('/#roles');

    unmount();
    expect(disconnect).toHaveBeenCalled();
    for (const el of sections) el.remove();
  });

  it('muestra la etiqueta del rol dentro de AccountMenu (no en la barra horizontal) y los accesos operativos >= 44px', async () => {
    const userEventInstance = userEvent.setup();
    const account = { kind: 'user', href: routes.profile, current: false } as const;
    const user = {
      name: 'Carla Medina',
      photoUrl: null,
      emailVerified: true,
      role: 'customer' as const,
    };
    const { container, rerender } = render(
      <TopNav items={baseItems} account={account} user={user} sessionRole="customer" />,
    );
    // Con el menú cerrado, el rol no aparece en la barra horizontal.
    expect(screen.queryByText('Cliente')).toBeNull();
    expect(screen.queryByText('Dueño')).toBeNull();
    expect(screen.queryByText('Empleado')).toBeNull();
    expect(screen.queryByText('Admin')).toBeNull();
    await userEventInstance.click(screen.getByRole('button', { name: 'Cuenta de Carla Medina' }));
    screen.getByText('Cliente');
    expect(screen.queryByRole('link', { name: /ir al/ })).toBeNull();

    // Con el menú abierto vemos el rol; al cerrarlo no debe aparecer en la barra horizontal.
    await userEventInstance.click(screen.getByRole('button', { name: 'Cuenta de Carla Medina' }));
    rerender(<TopNav items={baseItems} account={account} user={user} sessionRole="owner" />);
    expect(screen.queryByText('Dueño')).toBeNull();
    await userEventInstance.click(screen.getByRole('button', { name: 'Cuenta de Carla Medina' }));
    rerender(
      <TopNav
        items={[
          ...baseItems,
          {
            id: 'owner-panel',
            label: 'Panel',
            href: routes.ownerPanel,
            icon: Store,
            current: false,
            kind: 'operational',
          },
        ]}
        account={account}
        user={user}
        sessionRole="owner"
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    const panelNavLink = within(nav).getByRole('link', { name: 'Panel' });
    expect(panelNavLink.getAttribute('href')).toBe(routes.ownerPanel);
    expect(panelNavLink.classList).toContain('min-h-11');
    const panel = screen.getByRole('link', { name: 'Dueño: ir al panel del dueño' });
    expect(panel.getAttribute('href')).toBe(routes.ownerPanel);
    expect(panel.classList).toContain('no-underline');
    await expectNoAxeViolations(container);

    // Cerramos el menú para confirmar que Admin y Empleado tampoco se muestran en la barra horizontal.
    await userEventInstance.keyboard('{Escape}');
    rerender(
      <TopNav
        items={baseItems}
        account={account}
        user={{ ...user, role: 'admin' }}
        sessionRole="admin"
      />,
    );
    expect(screen.queryByText('Admin')).toBeNull();
    rerender(<TopNav items={baseItems} account={account} user={user} sessionRole="staff" />);
    expect(screen.queryByText('Empleado')).toBeNull();
    await userEventInstance.click(screen.getByRole('button', { name: 'Cuenta de Carla Medina' }));
    const cashier = screen.getByRole('link', { name: 'Empleado: ir al Modo caja' });
    expect(cashier.getAttribute('href')).toBe(routes.cashier);

    rerender(<TopNav items={baseItems} account={account} user={user} />);
    expect(screen.queryByText(/Cliente|Dueño|Empleado|Admin/)).toBeNull();
  });
});
