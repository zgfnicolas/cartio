import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '@/lib/routes';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import {
  apiUrl,
  createTab,
  fakeAccessToken,
  heldPost,
  renderWithSession,
} from '../../../test/session';
import { AccountMenu } from './account-menu';

const navigation = vi.hoisted(() => ({ pathname: '/perfil' }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

beforeEach(() => {
  navigation.pathname = '/perfil';
});

afterEach(() => {
  localStorage.clear();
});

describe('AccountMenu', () => {
  it('abre como disclosure accesible (sin role=menu), pasa axe abierto, navega con flechas y cierra afuera o con Escape', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div>
        <button type="button">Afuera</button>
        <AccountMenu
          user={{ name: 'Ana Gómez', photoUrl: null, emailVerified: true, role: 'customer' }}
          current
          sessionRole="customer"
        />
      </div>,
    );

    const trigger = screen.getByRole('button', { name: 'Cuenta de Ana Gómez' });
    expect(trigger.getAttribute('aria-haspopup')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    await user.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const panelId = trigger.getAttribute('aria-controls');
    expect(panelId).toBeTruthy();
    expect(document.getElementById(panelId!)).not.toBeNull();
    expect(screen.queryByRole('menu')).toBeNull();

    // Auditoría axe con el panel abierto.
    await expectNoAxeViolations(container);

    // Navegación con flechas y wrap-around.
    const profileLink = screen.getByRole('link', { name: 'Mi perfil' });
    const sessionsLink = screen.getByRole('link', { name: 'Sesiones' });
    profileLink.focus();
    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(sessionsLink);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(profileLink);

    // Cierre al hacer foco afuera.
    act(() => {
      screen.getByRole('button', { name: 'Afuera' }).focus();
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    // Reapertura con ArrowDown y cierre con pointerdown afuera.
    act(() => {
      trigger.focus();
    });
    await user.keyboard('{ArrowDown}');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    await user.pointer({
      target: screen.getByRole('button', { name: 'Afuera' }),
      keys: '[MouseLeft]',
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    // Cierre con Escape devolviendo el foco al trigger.
    await user.click(trigger);
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(trigger);
  });

  it('en /favoritos marca Favoritos con aria-current="page" y no Mi perfil', async () => {
    navigation.pathname = '/favoritos';
    const user = userEvent.setup();
    render(
      <AccountMenu
        user={{ name: 'Ana Gómez', photoUrl: null, emailVerified: true, role: 'customer' }}
        current
        sessionRole="customer"
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Cuenta de Ana Gómez' }));
    expect(screen.getByRole('link', { name: 'Favoritos' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(screen.getByRole('link', { name: 'Mi perfil' }).hasAttribute('aria-current')).toBe(
      false,
    );
  });

  it('rn22 y rn27 falla cerrado sin role/sessionRole, oculta Mis reseñas sin verificar y muestra accesos de owner/staff/admin', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(
      <AccountMenu user={{ name: 'Ana', photoUrl: null, emailVerified: false }} current={false} />,
    );
    await user.click(screen.getByRole('button', { name: 'Cuenta de Ana' }));
    expect(screen.queryByRole('link', { name: 'Mis reseñas' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Favoritos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Escanear QR' })).toBeNull();
    // Sin sessionRole no se renderiza RoleBadge.
    expect(screen.queryByText(/Cliente|Dueño|Empleado|Admin/)).toBeNull();

    // Cliente sin email verificado: no ve Mis reseñas, sí Favoritos y Escanear QR.
    rerender(
      <AccountMenu
        user={{ name: 'Ana', photoUrl: null, emailVerified: false, role: 'customer' }}
        current={false}
        sessionRole="customer"
      />,
    );
    expect(screen.queryByRole('link', { name: 'Mis reseñas' })).toBeNull();
    screen.getByRole('link', { name: 'Favoritos' });
    screen.getByRole('link', { name: 'Escanear QR' });

    // Owner: ve RoleBadge sin subrayado debajo del nombre, Panel del dueño y Modo caja.
    rerender(
      <AccountMenu
        user={{ name: 'Ana', photoUrl: null, emailVerified: true, role: 'customer' }}
        current={false}
        sessionRole="owner"
      />,
    );
    const ownerBadgeLink = screen.getByRole('link', { name: 'Dueño: ir al panel del dueño' });
    expect(ownerBadgeLink.classList).toContain('no-underline');
    screen.getByRole('link', { name: 'Mi QR' });
    screen.getByRole('link', { name: 'Mis reseñas' });
    expect(screen.getByRole('link', { name: 'Panel del dueño' }).getAttribute('href')).toBe(
      routes.ownerPanel,
    );
    expect(screen.getByRole('link', { name: 'Modo caja' }).getAttribute('href')).toBe(
      routes.cashier,
    );
    await expectNoAxeViolations(container);

    // Teclado ArrowDown/ArrowUp recorre los ítems del menú en modo owner.
    const profileLink = screen.getByRole('link', { name: 'Mi perfil' });
    const sessionsLink = screen.getByRole('link', { name: 'Sesiones' });
    profileLink.focus();
    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(sessionsLink);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(profileLink);

    // Hacer clic en RoleBadge cierra el menú desplegable.
    await user.click(ownerBadgeLink);
    expect(
      screen.getByRole('button', { name: 'Cuenta de Ana' }).getAttribute('aria-expanded'),
    ).toBe('false');
    await user.click(screen.getByRole('button', { name: 'Cuenta de Ana' }));

    // Staff: solo Modo caja (sin Panel del dueño).
    rerender(
      <AccountMenu
        user={{ name: 'Ana', photoUrl: null, emailVerified: true, role: 'customer' }}
        current={false}
        sessionRole="staff"
      />,
    );
    expect(screen.queryByRole('link', { name: 'Panel del dueño' })).toBeNull();
    screen.getByRole('link', { name: 'Modo caja' });

    // Admin: sin enlaces de cliente, con Panel comercios y Denuncias.
    rerender(
      <AccountMenu
        user={{ name: 'Admin', photoUrl: null, emailVerified: true, role: 'admin' }}
        current={false}
        sessionRole="admin"
      />,
    );
    expect(screen.queryByRole('link', { name: 'Mis reseñas' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Favoritos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Escanear QR' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Denuncias' }).getAttribute('href')).toBe(
      routes.adminFlags,
    );
  });

  it('cierra sesión con SessionProvider: muestra error sin cerrar en 500, evita doble clic y cierra al confirmar 204', async () => {
    const user = userEvent.setup();
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('u1'));
    tab.hint.set();

    server.use(http.post(apiUrl('/auth/logout'), () => problem(500, 'internal_error')));
    renderWithSession(
      <AccountMenu
        user={{ name: 'Ana Gómez', photoUrl: null, emailVerified: true, role: 'customer' }}
        current={false}
        sessionRole="customer"
      />,
      tab,
    );

    const trigger = screen.getByRole('button', { name: 'Cuenta de Ana Gómez' });
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Segundo intento: retenemos la respuesta para verificar estado deshabilitado contra doble clic.
    const held = heldPost('/auth/logout', () => new HttpResponse(null, { status: 204 }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    const busyButton = await screen.findByRole<HTMLButtonElement>('button', {
      name: 'Cerrando sesión…',
    });
    expect(busyButton.disabled).toBe(true);
    held.release();

    await screen.findByRole('button', { name: 'Cuenta de Ana Gómez' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
