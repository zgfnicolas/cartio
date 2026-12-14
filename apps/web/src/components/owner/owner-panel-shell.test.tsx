import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { OwnerPanelShell } from './owner-panel-shell';

const merchantId = '00000000-0000-4000-8000-000000000001';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/panel/00000000-0000-4000-8000-000000000001/empleados',
}));

function setup(role: 'owner' | 'staff', active = true) {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({ items: [{ merchantId, name: 'Café Sur', role, active }] }),
    ),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(
    <OwnerPanelShell merchantId={merchantId}>
      <h1>Pantalla del dueño</h1>
    </OwnerPanelShell>,
    tab,
  );
}

it('muestra al dueño el panel lateral con el destino actual y el acceso a la caja', async () => {
  setup('owner');
  const nav = await screen.findByRole('navigation', { name: 'Panel del dueño' });
  expect(within(nav).getByRole('link', { name: 'Empleados' }).getAttribute('aria-current')).toBe(
    'page',
  );
  expect(screen.getByRole('link', { name: 'Abrir Modo caja' }).getAttribute('href')).toBe(
    `/caja/${merchantId}`,
  );
  expect(screen.getByRole('heading', { name: 'Pantalla del dueño' })).toBeTruthy();
});

it('rn21 no muestra al empleado el panel ni las pantallas del dueño', async () => {
  setup('staff');
  expect(await screen.findByText('No tenés acceso a este comercio.')).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Pantalla del dueño' })).toBeNull();
});

it('rn24 muestra el aviso en lugar del panel si el comercio está desactivado', async () => {
  setup('owner', false);
  expect(await screen.findByText('Este comercio está desactivado.')).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
});
