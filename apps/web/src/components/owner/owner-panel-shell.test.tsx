import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../../test/axe';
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

it('en el celular lleva Menú, Sellos y Caja, y el resto en "Más"', async () => {
  setup('owner');
  const bar = await screen.findByRole('navigation', { name: 'Principal, barra inferior' });
  expect(
    within(bar)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['Menú', 'Sellos', 'Caja']);
  const more = within(bar).getByRole('button', { name: 'Más' });
  // La pantalla actual es Empleados, que vive dentro de "Más".
  expect(more.classList.contains('bg-blue-soft')).toBe(true);
  await userEvent.click(more);
  const sheet = within(await screen.findByRole('dialog', { name: 'Más del panel' }));
  expect(sheet.getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Perfil y horarios',
    'Reseñas',
    'Empleados',
    'Métricas y visitas',
    'Cambiar de comercio',
    'Volver a mi perfil',
  ]);
  expect(sheet.getByRole('link', { name: 'Empleados' }).getAttribute('aria-current')).toBe('page');
});

it('no tiene violaciones de accesibilidad, tampoco con "Más" abierto', async () => {
  setup('owner');
  const more = await screen.findByRole('button', { name: 'Más' });
  await expectNoAxeViolations(document.body);
  await userEvent.click(more);
  await screen.findByRole('dialog', { name: 'Más del panel' });
  await expectNoAxeViolations(document.body);
}, 15_000);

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
