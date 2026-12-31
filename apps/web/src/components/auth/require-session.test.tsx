import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import {
  createTab,
  flushSession,
  heldPost,
  renderWithSession,
  sessionResponse,
} from '../../../test/session';
import { RequireSession } from './require-session';

const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => {
  history.replaceState(null, '', '/perfil');
});

afterEach(() => {
  router.replace.mockReset();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

const content = (
  <RequireSession>
    <p>datos del usuario</p>
  </RequireSession>
);

describe('RequireSession', () => {
  it('mientras recupera la sesión muestra el esqueleto con aria-busy', async () => {
    const tab = createTab();
    tab.hint.set();
    const { handler, release } = heldPost('/auth/refresh', () => sessionResponse('repuesto'));

    const { container } = renderWithSession(content, tab);
    await waitFor(() => expect(handler).toHaveBeenCalled());

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    screen.getByRole('heading', { level: 1, name: 'Cargando…' });
    expect(screen.queryByText('datos del usuario')).toBeNull();
    await expectNoAxeViolations(container);
    expect(router.replace).not.toHaveBeenCalled();

    release();
    await screen.findByText('datos del usuario');
  });

  it('sin sesión lleva al login con la ruta actual en next', async () => {
    renderWithSession(content);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/ingresar?next=%2Fperfil'));
    expect(screen.queryByText('datos del usuario')).toBeNull();
  });

  it('conserva el query de la ruta actual', async () => {
    history.replaceState(null, '', '/perfil?pestaña=resenas');
    renderWithSession(content);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        `/ingresar?next=${encodeURIComponent('/perfil?pesta%C3%B1a=resenas')}`,
      ),
    );
  });

  it('con sesión muestra los hijos', async () => {
    const tab = createTab();
    tab.session.setAccessToken('token-actual');

    renderWithSession(content, tab);

    screen.getByText('datos del usuario');
    await flushSession();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
