import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { ProfileWorkspaceShell } from './profile-workspace-shell';

const nav = vi.hoisted(() => ({ pathname: '/perfil' }));

vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

beforeEach(() => {
  nav.pathname = '/perfil';
  server.use(http.get(apiUrl('/me/merchant-memberships'), () => HttpResponse.json({ items: [] })));
});

afterEach(() => {
  localStorage.clear();
});

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

describe('ProfileWorkspaceShell', () => {
  it('abre el diálogo móvil "Tu cuenta", cierra al navegar y no tiene violaciones de axe', async () => {
    const user = userEvent.setup();
    const { container } = renderWithSession(
      <ProfileWorkspaceShell profile={buildProfile()}>
        <p>Contenido</p>
      </ProfileWorkspaceShell>,
      signedInTab(),
    );

    const mobileBar = screen.getByRole('region', { name: 'Cuenta activa' });
    await user.click(within(mobileBar).getByRole('button', { name: 'Menú' }));

    const dialog = within(await screen.findByRole('dialog', { name: 'Tu cuenta' }));
    expect(dialog.getByRole('link', { name: 'Mi perfil' }).getAttribute('aria-current')).toBe(
      'page',
    );
    await expectNoAxeViolations(container);

    await user.click(dialog.getByRole('link', { name: 'Mi perfil' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Tu cuenta' })).toBeNull());
  });

  it('rn27 en modo contraído muestra el error de logout en main y no ofrece Darme de baja al admin', async () => {
    server.use(http.post(apiUrl('/auth/logout'), () => problem(503, 'service_unavailable')));
    const user = userEvent.setup();
    renderWithSession(
      <ProfileWorkspaceShell profile={buildProfile({ role: 'admin' })}>
        <p>Panel</p>
      </ProfileWorkspaceShell>,
      signedInTab(),
    );

    const aside = screen.getByRole('complementary', { name: 'Navegación de tu cuenta' });
    // #423: el sidebar no duplica avatar, nombre ni rol del usuario (ya viven en TopNav).
    expect(within(aside).queryByText('Ana')).toBeNull();
    expect(within(aside).queryByText('Admin')).toBeNull();
    expect(aside.querySelector('img, [data-slot="avatar-initial"]')).toBeNull();
    await user.click(within(aside).getByRole('button', { name: 'Contraer barra lateral' }));

    expect(aside.getAttribute('data-collapsed')).toBe('true');
    expect(aside.querySelector('img, [data-slot="avatar-initial"]')).toBeNull();
    expect(within(aside).queryByRole('link', { name: 'Darme de baja' })).toBeNull();
    await user.click(within(aside).getByRole('button', { name: 'Cerrar sesión' }));

    const main = screen.getByRole('main');
    const alert = await within(main).findByRole('alert');
    expect(alert.textContent).toBe('El servicio no está disponible. Probá de nuevo en un momento');
    expect(within(aside).queryByRole('alert')).toBeNull();
  });

  it('marca el enlace activo según la subruta y oculta el aviso de admin en /perfil/baja', () => {
    nav.pathname = '/perfil/sesiones';
    const { rerender } = renderWithSession(
      <ProfileWorkspaceShell profile={buildProfile({ role: 'admin' })}>
        <p>Sesiones</p>
      </ProfileWorkspaceShell>,
      signedInTab(),
    );

    expect(screen.getByRole('link', { name: 'Sesiones' }).getAttribute('aria-current')).toBe(
      'page',
    );
    screen.getByText('Como administrador, no podés darte de baja desde la web.');

    nav.pathname = '/perfil/baja';
    rerender(
      <ProfileWorkspaceShell profile={buildProfile({ role: 'admin' })}>
        <p>Baja</p>
      </ProfileWorkspaceShell>,
    );
    expect(
      screen.queryByText('Como administrador, no podés darte de baja desde la web.'),
    ).toBeNull();
  });

  it('sin profile prop carga /me y muestra children sin sidebar hasta resolver', async () => {
    const gate = Promise.withResolvers<void>();
    server.use(
      http.get(apiUrl('/me'), async () => {
        await gate.promise;
        return HttpResponse.json(buildProfile());
      }),
    );

    renderWithSession(
      <ProfileWorkspaceShell>
        <p>Contenido interno</p>
      </ProfileWorkspaceShell>,
      signedInTab(),
    );

    screen.getByText('Contenido interno');
    expect(screen.queryByRole('complementary', { name: 'Navegación de tu cuenta' })).toBeNull();

    gate.resolve();
    await screen.findByRole('complementary', { name: 'Navegación de tu cuenta' });
  });
});
