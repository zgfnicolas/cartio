import type { UserSession } from '@cartio/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SessionsPage, { metadata } from '../../../app/perfil/sesiones/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';

const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/perfil/sesiones',
}));

beforeEach(() => {
  history.replaceState(null, '', '/perfil/sesiones');
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json(buildProfile())),
    http.get(apiUrl('/me/merchant-memberships'), () => HttpResponse.json({ items: [] })),
  );
});

afterEach(() => {
  router.replace.mockReset();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

function buildSession(overrides: Partial<UserSession> = {}): UserSession {
  return {
    id: 'a75bfaa3-fda9-4873-8377-ef5446611141',
    browser: 'Chrome',
    os: 'Windows',
    startedAt: '2026-12-25T13:00:00.000Z',
    lastActiveAt: '2026-12-26T13:00:00.000Z',
    expiresAt: '2027-01-01T13:00:00.000Z',
    status: 'active',
    current: true,
    ...overrides,
  };
}

const phone = buildSession({
  id: '956d6024-eda4-4f9b-bec7-295b56cf157b',
  browser: 'Safari',
  os: 'iOS',
  current: false,
});

/** `GET /me/sessions` con lo que devuelva `list` en cada pedido. */
function serveSessions(list: () => UserSession[], sharedAccount = false) {
  server.use(
    http.get(apiUrl('/me/sessions'), () => HttpResponse.json({ items: list(), sharedAccount })),
  );
}

function renderSessions() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return { user: userEvent.setup({ delay: null }), ...renderWithSession(<SessionsPage />, tab) };
}

const timeout = { timeout: 15_000 };

describe('/perfil/sesiones', timeout, () => {
  it('no se indexa', () => {
    expect(metadata.robots).toEqual({ index: false });
  });

  it('muestra las activas con la actual marcada y las cerradas sin acción', async () => {
    const closed = buildSession({
      id: '11111111-1111-4111-8111-111111111111',
      browser: 'Firefox',
      os: 'Linux',
      status: 'closed',
      current: false,
    });
    serveSessions(() => [buildSession(), phone, closed]);
    const { container } = renderSessions();

    const active = await screen.findByRole('region', { name: 'Activas' });
    expect(within(active).getAllByRole('listitem')).toHaveLength(2);
    within(active).getByText('Este dispositivo');
    for (const label of ['Abierta el:', 'Última actividad:', 'Vence el:']) {
      expect(within(active).getAllByText(label)).toHaveLength(2);
    }
    expect(within(active).getAllByText('26/12, 10:00')).toHaveLength(2);
    within(active).getByRole('button', { name: 'Cerrar la sesión de Safari en iOS' });
    within(active).getByRole('button', { name: 'Cerrar las demás' });

    const past = screen.getByRole('region', { name: 'Cerradas y vencidas' });
    within(past).getByText('Firefox en Linux');
    within(past).getByText('Cerrada');
    expect(within(past).queryByRole('button')).toBeNull();
    expect(within(past).queryByText('Vence el:')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('con una sola sesión no ofrece cerrar las demás', async () => {
    serveSessions(() => [buildSession()]);
    renderSessions();

    await screen.findByRole('region', { name: 'Activas' });
    expect(screen.queryByRole('button', { name: 'Cerrar las demás' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Cerradas y vencidas' })).toBeNull();
  });

  it('pide confirmación antes de cerrar una sesión y actualiza la lista', async () => {
    let items = [buildSession(), phone];
    serveSessions(() => items);
    const revoked = vi.fn(() => {
      items = [buildSession()];
      return new HttpResponse(null, { status: 204 });
    });
    server.use(http.delete(apiUrl(`/me/sessions/${phone.id}`), revoked));
    const { user, container } = renderSessions();

    await user.click(
      await screen.findByRole('button', { name: 'Cerrar la sesión de Safari en iOS' }),
    );
    const dialog = screen.getByRole('dialog', { name: '¿Cerrar esta sesión?' });
    expect(revoked).not.toHaveBeenCalled();
    await expectNoAxeViolations(container.ownerDocument.body);
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar sesión' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.queryByText('Safari en iOS')).toBeNull());
    expect(revoked).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Activas' }));
  });

  it('"Cancelar" no cierra nada', async () => {
    serveSessions(() => [buildSession(), phone]);
    const { user } = renderSessions();

    await user.click(await screen.findByRole('button', { name: 'Cerrar las demás' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    screen.getByText('Safari en iOS');
  });

  it('cierra las demás', async () => {
    let items = [buildSession(), phone];
    serveSessions(() => items);
    server.use(
      http.post(apiUrl('/me/sessions/revoke-others'), () => {
        items = [buildSession()];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = renderSessions();

    await user.click(await screen.findByRole('button', { name: 'Cerrar las demás' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar las demás' }),
    );

    await waitFor(() => expect(screen.queryByText('Safari en iOS')).toBeNull());
  });

  it('cerrar la de este dispositivo cierra la sesión del navegador', async () => {
    serveSessions(() => [buildSession()]);
    server.use(http.post(apiUrl('/auth/logout'), () => new HttpResponse(null, { status: 204 })));
    const { user, tab } = renderSessions();

    await user.click(
      await screen.findByRole('button', { name: 'Cerrar la sesión de Chrome en Windows' }),
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar sesión' }),
    );

    await waitFor(() => expect(tab.session.getAccessToken()).toBeNull());
    expect(tab.posted).toEqual(['logout']);
  });

  it('si cerrar falla, el diálogo queda abierto con el error', async () => {
    serveSessions(() => [buildSession(), phone]);
    server.use(
      http.delete(apiUrl(`/me/sessions/${phone.id}`), () => problem(503, 'service_unavailable')),
    );
    const { user } = renderSessions();

    await user.click(
      await screen.findByRole('button', { name: 'Cerrar la sesión de Safari en iOS' }),
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar sesión' }),
    );

    const alert = await within(screen.getByRole('dialog')).findByRole('alert');
    expect(alert.textContent).toBe('El servicio no está disponible. Probá de nuevo en un momento');
  });

  it('si la sesión ya estaba cerrada, cierra el diálogo y actualiza la lista', async () => {
    let items = [buildSession(), phone];
    serveSessions(() => items);
    server.use(
      http.delete(apiUrl(`/me/sessions/${phone.id}`), () => {
        items = [buildSession()];
        return problem(404, 'not_found');
      }),
    );
    const { user } = renderSessions();

    await user.click(
      await screen.findByRole('button', { name: 'Cerrar la sesión de Safari en iOS' }),
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar sesión' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.queryByText('Safari en iOS')).toBeNull());
  });

  it('en una cuenta de demo explica por qué solo se ve la propia', async () => {
    serveSessions(() => [buildSession()], true);
    renderSessions();

    await screen.findByText('Esta cuenta de demo la comparten varias personas');
  });

  it('si la lista falla, muestra el error y permite reintentar', async () => {
    server.use(http.get(apiUrl('/me/sessions'), () => problem(404, 'not_found')));
    const { user } = renderSessions();

    await screen.findByRole('alert');
    serveSessions(() => [buildSession()]);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    await screen.findByRole('region', { name: 'Activas' });
  });
});
