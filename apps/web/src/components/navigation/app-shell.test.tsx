import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
import { AppShell, hasNavigation } from './app-shell';
import { bottomNavOffsetClass } from './bottom-nav';

const navigation = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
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
  server.use(http.post(apiUrl('/auth/refresh'), () => problem(401, 'unauthenticated')));
});

afterEach(() => {
  localStorage.clear();
});

describe('AppShell', () => {
  it('el visitante ve Comercios e Ingresar con el login que vuelve a la pantalla', async () => {
    const { container } = renderAt('/favoritos');
    await flushSession();

    const nav = await screen.findByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    const links = within(nav).getAllByRole('link', { hidden: true });
    expect(links.map((link) => link.textContent)).toEqual(['Comercios', 'Ingresar']);
    expect(links[1]?.getAttribute('href')).toBe('/ingresar?next=%2Ffavoritos');
    expect(screen.getByRole('heading', { name: 'Contenido' })).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it('con sesión de cliente ve Comercios, Mis sellos y Perfil, y no ve destinos del admin', async () => {
    const { container } = renderSignedInAt('/comercios/cafe-anden');

    const profile = await screen.findAllByRole('link', { name: /Perfil|Tu perfil/, hidden: true });
    expect(profile.length).toBeGreaterThan(0);
    const bottom = screen.getByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    expect(
      within(bottom)
        .getAllByRole('link', { hidden: true })
        .map((link) => link.textContent),
    ).toEqual(['Comercios', 'Mis sellos', 'Mi QR', 'Perfil']);
    const current = within(bottom).getByRole('link', { name: 'Comercios', hidden: true });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('link', { name: /admin/i, hidden: true })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn27 el admin ve la barra pública y ningún destino de cliente', async () => {
    renderSignedInAt('/', buildProfile({ role: 'admin' }));

    await screen.findAllByRole('link', { name: /Tu perfil: Ana/, hidden: true });
    const bottom = screen.getByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    const labels = within(bottom)
      .getAllByRole('link', { hidden: true })
      .map((link) => link.textContent);
    expect(labels).toEqual(['Comercios', 'Perfil']);
    for (const clientOnly of ['Inicio', 'Asistente', 'Mis sellos', 'Mi QR']) {
      expect(screen.queryByRole('link', { name: clientOnly, hidden: true })).toBeNull();
    }
  });

  it('rn27 el admin no ve Mi QR en la barra inferior', async () => {
    renderSignedInAt('/', buildProfile({ role: 'admin' }));

    await screen.findAllByRole('link', { name: /Tu perfil: Ana/, hidden: true });
    const bottom = screen.getByRole('navigation', {
      name: 'Principal, barra inferior',
      hidden: true,
    });
    expect(within(bottom).queryByRole('link', { name: 'Mi QR', hidden: true })).toBeNull();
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

  it('no muestra navegación en el ingreso ni en los pasos de la cuenta', () => {
    for (const path of [
      '/ingresar',
      '/registrarse',
      '/recuperar-contrasena',
      '/definir-contrasena',
      '/verificar-email',
    ]) {
      navigation.pathname = path;
      const { unmount } = renderWithSession(
        <AppShell>
          <main>
            <h1>Contenido</h1>
          </main>
        </AppShell>,
      );
      expect(screen.queryByRole('navigation', { hidden: true }), path).toBeNull();
      expect(screen.getByRole('heading', { name: 'Contenido' })).toBeTruthy();
      unmount();
    }
  });

  it('rn22 muestra el aviso de verificación debajo del encabezado, salvo donde la pantalla ya lo explica', async () => {
    const unverified = buildProfile({ emailVerified: false });
    const first = renderSignedInAt('/favoritos', unverified);
    await screen.findByRole('region', { name: 'Verificación del email' });
    first.unmount();

    renderSignedInAt('/mi-qr', unverified);
    await screen.findAllByRole('link', { name: /Tu perfil: Ana/, hidden: true });
    expect(screen.queryByRole('region', { name: 'Verificación del email' })).toBeNull();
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

    const content = screen.getByRole('main').parentElement!;
    expect(content.className).toContain(bottomNavOffsetClass);
  });

  it('en una pantalla común muestra la barra superior con el logo y la barra inferior', () => {
    renderAt('/');

    const top = screen.getByRole('link', { name: 'Cartio, inicio', hidden: true });
    expect(top.closest('header')?.parentElement?.className).not.toContain('max-md:hidden');
    expect(
      screen.getByRole('navigation', { name: 'Principal, barra inferior', hidden: true }),
    ).toBeTruthy();
  });

  it.each(['/mi-qr', '/escanear'])(
    'en %s no muestra el logo ni la barra inferior en el celular y reserva todo el alto',
    (pathname) => {
      renderAt(pathname);

      // Sin CSS en jsdom los dos siguen en el DOM: se prueba la clase que los oculta debajo de `md`.
      const header = screen
        .getByRole('link', { name: 'Cartio, inicio', hidden: true })
        .closest('header');
      expect(header?.parentElement?.className).toContain('max-md:hidden');
      // La barra superior de escritorio sigue ahí: la oculta solo el celular.
      expect(screen.getByRole('navigation', { name: 'Principal', hidden: true })).toBeTruthy();
      expect(
        screen.queryByRole('navigation', { name: 'Principal, barra inferior', hidden: true }),
      ).toBeNull();
      const content = screen.getByRole('main').parentElement!;
      expect(content.className).not.toContain(bottomNavOffsetClass);
    },
  );

  it('en un flujo la barra superior de escritorio marca Mi QR para el cliente', async () => {
    renderSignedInAt('/mi-qr');

    const nav = await screen.findByRole('navigation', { name: 'Principal', hidden: true });
    await waitFor(() => {
      const current = within(nav).getByRole('link', { name: 'Mi QR', hidden: true });
      expect(current.getAttribute('aria-current')).toBe('page');
    });
  });
});

describe('hasNavigation', () => {
  it('es falso solo en las rutas de ingreso y de cuentas', () => {
    expect(hasNavigation('/')).toBe(true);
    expect(hasNavigation('/perfil')).toBe(true);
    expect(hasNavigation('/comercios/cafe-anden')).toBe(true);
    expect(hasNavigation('/ingresar')).toBe(false);
    expect(hasNavigation('/verificar-email')).toBe(false);
  });
});
