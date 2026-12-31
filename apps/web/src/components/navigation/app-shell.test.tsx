import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useNavigationLock } from '@/lib/navigation/navigation-lock';
import { cashierPath, routes } from '@/lib/routes';

import { expectNoAxeViolations } from '../../../test/axe';
import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import {
  apiUrl,
  createTab,
  fakeAccessToken,
  flushSession,
  renderWithSession,
  sessionResponse,
} from '../../../test/session';
import { AppShell, hasFooter, hasNavigation, isFlowRoute } from './app-shell';
import { bottomNavOffsetClass } from './bottom-nav';

const navigation = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

function renderAt(pathname: string) {
  navigation.pathname = pathname;
  return renderWithSession(
    <AppShell>
      <main>
        <h1>Contenido</h1>
      </main>
    </AppShell>,
  );
}

/** Una pestaña con sesión: el refresh devuelve un access token y `GET /me` el perfil. */
function renderSignedInAt(pathname: string, profile = buildProfile()) {
  server.use(http.post(apiUrl('/auth/refresh'), () => sessionResponse(fakeAccessToken('u1'))));
  serveProfile(profile);
  const tab = createTab();
  tab.hint.set();
  navigation.pathname = pathname;
  return renderWithSession(
    <AppShell>
      <main>
        <h1>Contenido</h1>
      </main>
    </AppShell>,
    tab,
  );
}

beforeEach(() => {
  navigation.pathname = '/';
  server.use(
    http.post(apiUrl('/auth/refresh'), () => problem(401, 'unauthenticated')),
    // La etiqueta de rol (#369) pide las membresías de un cliente verificado.
    http.get(apiUrl('/me/merchant-memberships'), () => HttpResponse.json({ items: [] })),
  );
});

afterEach(() => {
  localStorage.clear();
});

describe('AppShell', () => {
  it('el visitante ve Comercios e Ingresar con el login de retorno, y el botón del asistente', async () => {
    const { container } = renderAt('/favoritos');
    await flushSession();

    const nav = await screen.findByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    const links = within(nav).getAllByRole('link', { hidden: true });
    expect(links.map((link) => link.textContent)).toEqual(['Comercios', 'Ingresar']);
    expect(links[1]?.getAttribute('href')).toBe('/ingresar?next=%2Ffavoritos');
    expect(await screen.findByRole('button', { name: 'Preguntar al asistente' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Contenido' })).toBeTruthy();
    const header = screen.getByRole('banner', { hidden: true });
    expect(header.classList).toContain('sticky');
    expect(header.classList).toContain('top-0');
    expect(header.parentElement?.classList).toContain('min-h-dvh');
    await expectNoAxeViolations(container);
  });

  it('rnf05 ofrece saltar al contenido antes que cualquier otro control', async () => {
    const { container } = renderAt('/favoritos');
    await flushSession();

    const skip = screen.getByRole('link', { name: 'Saltar al contenido' });
    expect(container.querySelector('a, button')).toBe(skip);
    expect(container.querySelector(skip.getAttribute('href')!)).not.toBeNull();
  });

  it('con sesión de cliente ve sus destinos y Perfil, y no ve destinos del admin', async () => {
    const { container } = renderSignedInAt('/comercios/cafe-anden');

    await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
    const bottom = screen.getByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    expect(
      within(bottom)
        .getAllByRole('link', { hidden: true })
        .map((link) => link.textContent),
    ).toEqual(['Comercios', 'Mis sellos', 'Perfil']);
    const current = within(bottom).getByRole('link', { name: 'Comercios', hidden: true });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('link', { name: /admin/i, hidden: true })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn27 el admin ve la barra pública y gestión de admin, sin destinos de cliente', async () => {
    renderSignedInAt('/', buildProfile({ role: 'admin' }));

    await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
    const bottom = screen.getByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    const labels = within(bottom)
      .getAllByRole('link', { hidden: true })
      .map((link) => link.textContent);
    expect(labels).toEqual(['Comercios', 'Perfil']);
    expect(screen.queryByRole('button', { name: 'Preguntar al asistente' })).toBeNull();
    for (const clientOnly of ['Inicio', 'Asistente', 'Mis sellos', 'Mi QR', 'Escanear']) {
      expect(screen.queryByRole('link', { name: clientOnly, hidden: true })).toBeNull();
    }
  });

  it('rn27 el admin ve sus destinos operativos y no ve Mi QR ni Favoritos en la barra superior', async () => {
    renderSignedInAt('/', buildProfile({ role: 'admin' }));

    await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
    const top = screen.getByRole('navigation', {
      name: 'Principal',
      hidden: true,
    });
    expect(within(top).queryByRole('link', { name: 'Mis sellos', hidden: true })).toBeNull();
    expect(within(top).queryByRole('link', { name: 'Escanear', hidden: true })).toBeNull();
    expect(within(top).queryByRole('link', { name: 'Mi QR', hidden: true })).toBeNull();
    expect(within(top).queryByRole('link', { name: 'Favoritos', hidden: true })).toBeNull();
    within(top).getByRole('link', { name: 'Panel comercios', hidden: true });
    within(top).getByRole('link', { name: 'Denuncias', hidden: true });
    within(top).getByRole('link', { name: 'Nuevo comercio', hidden: true });
  });

  it('mientras se recupera la sesión muestra las barras con la cuenta en esqueleto', () => {
    server.use(
      // No responde nunca: la sesión queda recuperándose.
      http.post(apiUrl('/auth/refresh'), () => new Promise<Response>(() => undefined)),
    );
    const tab = createTab();
    tab.hint.set();
    navigation.pathname = '/';
    renderWithSession(
      <AppShell>
        <main>
          <h1>Contenido</h1>
        </main>
      </AppShell>,
      tab,
    );

    const bottom = screen.getByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    expect(within(bottom).getByText('Cargando tu sesión…')).toBeTruthy();
    expect(within(bottom).getByRole('link', { name: 'Comercios', hidden: true })).toBeTruthy();
  });

  it('muestra TopNav global en ingreso, pasos de cuenta, caja y paneles, ocultando BottomNav y asistente', () => {
    for (const path of [
      '/ingresar',
      '/demo',
      '/sumar-comercio',
      '/registrarse',
      '/recuperar-contrasena',
      '/definir-contrasena',
      '/verificar-email',
      '/caja',
      '/panel/11111111-1111-4111-8111-111111111111',
    ]) {
      navigation.pathname = path;
      const { unmount } = renderWithSession(
        <AppShell>
          <main>
            <h1>Contenido</h1>
          </main>
        </AppShell>,
      );
      expect(screen.getByRole('banner', { hidden: true }), path).toBeTruthy();
      expect(
        screen.queryByRole('navigation', { name: 'Principal, barra inferior', hidden: true }),
        path,
      ).toBeNull();
      // El asistente (#269) tampoco: el ingreso, el Modo caja y el panel del dueño van de corrido.
      expect(screen.queryByRole('button', { name: 'Preguntar al asistente' }), path).toBeNull();
      expect(screen.getByRole('heading', { name: 'Contenido' })).toBeTruthy();
      unmount();
    }
  });

  it('rn22 muestra el aviso de verificación debajo del encabezado, salvo donde la pantalla ya lo explica o en pasos de cuenta', async () => {
    const unverified = buildProfile({ emailVerified: false });
    const first = renderSignedInAt('/favoritos', unverified);
    await screen.findByRole('region', { name: 'Verificación del email' });
    first.unmount();

    const second = renderSignedInAt('/mi-qr', unverified);
    await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
    expect(screen.queryByRole('region', { name: 'Verificación del email' })).toBeNull();
    second.unmount();

    for (const authPath of [routes.login, routes.merchantOnboarding]) {
      const view = renderSignedInAt(authPath, unverified);
      await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
      expect(screen.queryByRole('region', { name: 'Verificación del email' })).toBeNull();
      view.unmount();
    }
  });

  it('reserva bottomNavOffsetClass en /panel/:id y lo omite en /panel, /admin/comercios, /caja e /ingresar', () => {
    const withOffset = renderAt('/panel/123');
    const panelFrame = screen.getByRole('main').parentElement!.parentElement!;
    expect(panelFrame.className).toContain(bottomNavOffsetClass);
    withOffset.unmount();

    for (const path of [routes.ownerPanel, '/admin/comercios', routes.cashier, routes.login]) {
      const view = renderAt(path);
      const frame = screen.getByRole('main').parentElement!.parentElement!;
      expect(frame.className, path).not.toContain(bottomNavOffsetClass);
      view.unmount();
    }
  });

  it('con cliente autenticado oculta BottomNav y asistente en caja, paneles y pasos de cuenta', async () => {
    for (const path of [routes.cashier, routes.ownerPanel, '/admin/comercios', routes.login]) {
      const view = renderSignedInAt(path);
      await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
      expect(
        screen.queryByRole('navigation', { name: 'Principal, barra inferior', hidden: true }),
        path,
      ).toBeNull();
      expect(screen.queryByRole('button', { name: 'Preguntar al asistente' }), path).toBeNull();
      view.unmount();
    }
  });

  it('rn07 en /caja/:id oculta TopNav mientras el bloqueo de navegación está activo', async () => {
    function LockToggle() {
      const { locked, setLocked } = useNavigationLock();
      return (
        <main>
          <button type="button" onClick={() => setLocked(!locked)}>
            {locked ? 'Desbloquear' : 'Bloquear'}
          </button>
        </main>
      );
    }

    const user = userEvent.setup();
    navigation.pathname = cashierPath('cafe-anden');
    renderWithSession(
      <AppShell>
        <LockToggle />
      </AppShell>,
    );
    await flushSession();

    screen.getByRole('banner', { hidden: true });
    await user.click(screen.getByRole('button', { name: 'Bloquear' }));
    expect(screen.queryByRole('banner', { hidden: true })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Desbloquear' }));
    screen.getByRole('banner', { hidden: true });
  });

  it.each(['/escanear', '/mi-qr'])(
    'en %s, el flujo del "✕", no hay barras en el celular y la superior queda en escritorio',
    async (pathname) => {
      const { container } = renderSignedInAt(pathname);

      await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
      expect(
        screen.queryByRole('navigation', { name: 'Principal, barra inferior', hidden: true }),
      ).toBeNull();
      const topBar = screen.getByRole('banner', { hidden: true });
      expect([...topBar.classList]).toEqual(expect.arrayContaining(['hidden', 'md:block']));
      const frame = screen.getByRole('main').parentElement!.parentElement!;
      expect(frame.className).not.toContain(bottomNavOffsetClass);
      expect(screen.queryByRole('button', { name: 'Preguntar al asistente' })).toBeNull();
      await expectNoAxeViolations(container);
    },
  );

  it('#269 el cliente tiene el asistente en un botón flotante, enganchado a globals.css', async () => {
    renderSignedInAt('/comercios/cafe-anden');

    const launcher = await screen.findByRole('button', { name: 'Preguntar al asistente' });
    // La clase la usa `globals.css` para ocultarlo con el teclado abierto y subirlo sobre el mapa.
    expect(launcher.classList).toContain('assistant-launcher');
    expect(launcher.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link', { name: 'Asistente', hidden: true })).toBeNull();
  });

  it('fuera de los flujos la barra superior se ve siempre y la inferior se monta', async () => {
    renderSignedInAt('/favoritos');

    await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
    // La clase es el enganche con `globals.css`, que la corre mientras se escribe (#258).
    expect(
      screen.getByRole('navigation', { name: 'Principal, barra inferior', hidden: true }).classList,
    ).toContain('bottom-nav');
    expect(screen.getByRole('banner', { hidden: true }).parentElement!.className).not.toContain(
      'hidden',
    );
  });

  it('si GET /me falla, la cuenta queda como un enlace al perfil y no como esqueleto', async () => {
    server.use(http.post(apiUrl('/auth/refresh'), () => sessionResponse(fakeAccessToken('u1'))));
    server.use(http.get(apiUrl('/me'), () => problem(500, 'internal_error')));
    const tab = createTab();
    tab.hint.set();
    navigation.pathname = '/';
    renderWithSession(
      <AppShell>
        <main>
          <h1>Contenido</h1>
        </main>
      </AppShell>,
      tab,
    );

    await waitFor(() => {
      const perfil = screen.getAllByRole('link', { name: 'Perfil', hidden: true });
      // Uno en la barra superior y otro en la inferior.
      expect(perfil.map((link) => link.getAttribute('href'))).toEqual(['/perfil', '/perfil']);
    });
  });

  it('reserva el alto de la barra inferior para que no tape el contenido', () => {
    renderAt('/');

    const frame = screen.getByRole('main').parentElement!.parentElement!;
    expect(frame.className).toContain(bottomNavOffsetClass);
  });

  it('muestra el footer en todas las pantallas salvo Modo caja y flujos de QR', async () => {
    for (const path of [
      '/',
      '/comercios/cafe-anden',
      '/perfil',
      routes.terms,
      routes.login,
      routes.register,
      routes.demo,
      routes.merchantOnboarding,
      routes.resetPassword,
      routes.setPassword,
      routes.verifyEmail,
      routes.ownerPanel,
      '/admin/comercios',
    ]) {
      const { unmount } = renderAt(path);
      await flushSession();

      const header = screen.getByRole('banner', { hidden: true });
      const footer = screen.getByRole('contentinfo');
      expect(header.classList).toContain('no-print');
      expect(footer.classList).toContain('no-print');
      const termsLink = within(footer).getByRole('link', { name: 'Términos y privacidad' });
      expect(termsLink.getAttribute('aria-current')).toBe(path === routes.terms ? 'page' : null);
      unmount();
    }
  });

  it('no muestra el footer en el Modo caja ni en los flujos a pantalla completa', () => {
    for (const path of [routes.cashier, cashierPath('cafe-anden')]) {
      navigation.pathname = path;
      const { unmount } = renderWithSession(
        <AppShell>
          <main>
            <h1>Contenido</h1>
          </main>
        </AppShell>,
      );
      expect(screen.queryByRole('contentinfo', { hidden: true }), path).toBeNull();
      unmount();
    }
  });

  it.each([routes.myQr, routes.scan])(
    'no muestra el footer en los flujos a pantalla completa (%s)',
    async (pathname) => {
      renderSignedInAt(pathname);

      await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
      expect(screen.queryByRole('contentinfo', { hidden: true })).toBeNull();
    },
  );

  it('el footer queda dentro del espacio reservado para la barra inferior', async () => {
    renderAt('/');
    await flushSession();

    const footer = screen.getByRole('contentinfo');
    const frame = footer.parentElement!;
    expect(frame.className).toContain(bottomNavOffsetClass);
    expect(frame.contains(screen.getByRole('main'))).toBe(true);
    expect(
      Boolean(
        screen.getByRole('main').compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    const bottom = screen.getByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    expect(frame.contains(bottom)).toBe(false);
    expect(Boolean(footer.compareDocumentPosition(bottom) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
      true,
    );
  });

  it('en un flujo la barra superior de escritorio marca Mi QR para el cliente', async () => {
    renderSignedInAt('/mi-qr');

    const nav = await screen.findByRole('navigation', { name: 'Principal', hidden: true });
    await waitFor(() => {
      const current = within(nav).getByRole('link', { name: 'Mi QR', hidden: true });
      expect(current.getAttribute('aria-current')).toBe('page');
    });
  });
});

describe('AppShell: rol de la sesión (#369)', () => {
  function spyMemberships(items: { role: 'owner' | 'staff' }[] = []) {
    const spy = vi.fn(() =>
      HttpResponse.json({
        items: items.map(({ role }) => ({
          merchantId: '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b',
          name: 'Café Aurora',
          role,
          active: true,
        })),
      }),
    );
    server.use(http.get(apiUrl('/me/merchant-memberships'), spy));
    return spy;
  }

  it('el rol de las membresías llega a AccountMenu: el dueño tiene el acceso al panel', async () => {
    const user = userEvent.setup();
    spyMemberships([{ role: 'owner' }]);
    renderSignedInAt('/');

    const trigger = await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
    await user.click(trigger);
    const link = await screen.findByRole('link', {
      name: 'Dueño: ir al panel del dueño',
      hidden: true,
    });
    expect(link.getAttribute('href')).toBe('/panel');
  });

  it('rn27 el admin se etiqueta como Admin dentro de AccountMenu y no se le piden las membresías', async () => {
    const user = userEvent.setup();
    const spy = spyMemberships();
    renderSignedInAt('/', buildProfile({ role: 'admin' }));

    const trigger = await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
    await user.click(trigger);
    expect(await screen.findByText('Admin')).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
  });

  it('rn22 a un cliente sin verificar no se le piden las membresías y se etiqueta como Cliente', async () => {
    const user = userEvent.setup();
    const spy = spyMemberships();
    renderSignedInAt('/', buildProfile({ emailVerified: false }));

    const trigger = await screen.findByRole('button', { name: 'Cuenta de Ana', hidden: true });
    await user.click(trigger);
    expect(await screen.findByText('Cliente')).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('isFlowRoute', () => {
  it('es verdadero en Escanear y Mi QR, y en lo que cuelga de ellos', () => {
    expect(isFlowRoute('/escanear')).toBe(true);
    expect(isFlowRoute('/mi-qr')).toBe(true);
    expect(isFlowRoute('/mi-qr/algo')).toBe(true);
    expect(isFlowRoute('/')).toBe(false);
    expect(isFlowRoute('/escanear-algo')).toBe(false);
    expect(isFlowRoute('/perfil')).toBe(false);
  });
});

describe('hasNavigation y hasFooter', () => {
  it('TopNav es global en todas las rutas y el footer solo se omite en caja y flujos de QR', () => {
    expect(hasNavigation('/')).toBe(true);
    expect(hasNavigation('/perfil')).toBe(true);
    expect(hasNavigation('/comercios/cafe-anden')).toBe(true);
    expect(hasNavigation('/ingresar')).toBe(true);
    expect(hasNavigation('/sumar-comercio')).toBe(true);
    expect(hasNavigation('/verificar-email')).toBe(true);
    expect(hasNavigation('/caja')).toBe(true);
    expect(hasNavigation('/panel')).toBe(true);

    expect(hasFooter('/')).toBe(true);
    expect(hasFooter('/ingresar')).toBe(true);
    expect(hasFooter('/panel')).toBe(true);
    expect(hasFooter('/admin/comercios')).toBe(true);
    expect(hasFooter('/caja')).toBe(false);
    expect(hasFooter('/caja/cafe-anden')).toBe(false);
    expect(hasFooter('/caja/id/detalle')).toBe(false);
    expect(hasFooter('/cajaa')).toBe(true);
    expect(hasFooter('/escanear')).toBe(false);
    expect(hasFooter('/escanear/paso')).toBe(false);
    expect(hasFooter('/mi-qr')).toBe(false);
  });
});
