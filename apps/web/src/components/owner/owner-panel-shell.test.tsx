import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { OwnerPanelShell } from './owner-panel-shell';

afterEach(() => {
  localStorage.clear();
});

const merchantId = '00000000-0000-4000-8000-000000000001';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/panel/00000000-0000-4000-8000-000000000001/empleados',
}));

function setup(
  role: 'owner' | 'staff',
  active = true,
  logoUrl: string | null = null,
  profileStatus = 200,
  openNow = false,
) {
  serveProfile(buildProfile({ emailVerified: true }));
  const onOwnerProfile = vi.fn(() => {
    if (profileStatus !== 200) {
      return HttpResponse.json(
        { type: 'about:blank', title: 'Error', status: profileStatus, code: 'internal_error' },
        { status: profileStatus, headers: { 'Content-Type': 'application/problem+json' } },
      );
    }
    return HttpResponse.json({
      id: merchantId,
      slug: 'cafe-sur',
      name: 'Café Sur',
      typeSlug: 'cafe',
      description: null,
      address: 'Calle 123',
      location: { longitude: -58.4, latitude: -34.6 },
      phone: null,
      whatsapp: null,
      socialLinks: {},
      priceRange: 2,
      services: [],
      paymentMethods: [],
      logoUrl,
      coverUrl: null,
      openingHours: [],
      averageScore: null,
      reviewCount: 0,
      isNew: true,
      openNow,
    });
  });
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({ items: [{ merchantId, name: 'Café Sur', role, active }] }),
    ),
    http.get(apiUrl(`/merchants/${merchantId}/owner-profile`), onOwnerProfile),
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
  return { onOwnerProfile };
}

it('rn41 muestra al dueño el panel lateral colapsable con logo, estado, Ver ficha pública y acceso a la caja (#419)', async () => {
  setup('owner');
  const user = userEvent.setup();
  const nav = await screen.findByRole('navigation', { name: 'Panel del dueño' });
  expect(within(nav).getByRole('link', { name: 'Empleados' }).getAttribute('aria-current')).toBe(
    'page',
  );
  expect(screen.queryByText('Panel del dueño')).toBeNull();
  const sidebar = nav.closest('aside')!;
  expect(sidebar.getAttribute('aria-label')).toBe('Barra lateral de Panel del dueño');
  expect(within(sidebar).getByText('Café Sur')).toBeTruthy();
  await within(sidebar).findByText('Cerrado');
  const publicLink = await within(sidebar).findByRole('link', { name: 'Ver ficha pública' });
  expect(publicLink.getAttribute('href')).toBe('/comercios/cafe-sur');
  const switchLink = within(sidebar).getByRole('link', { name: 'Cambiar de comercio' });
  const profileLink = within(sidebar).getByRole('link', { name: 'Volver a mi perfil' });
  expect(switchLink.classList).toContain('no-underline');
  expect(profileLink.classList).toContain('no-underline');
  expect(screen.getByRole('link', { name: 'Abrir Modo caja' }).getAttribute('href')).toBe(
    `/caja/${merchantId}`,
  );
  expect(screen.getByRole('heading', { name: 'Pantalla del dueño' })).toBeTruthy();

  const toggle = within(sidebar).getByRole('button', { name: 'Contraer barra lateral' });
  await user.click(toggle);
  expect(sidebar.getAttribute('data-collapsed')).toBe('true');
  expect(document.activeElement).toBe(toggle);
  expect(within(sidebar).getByText('CS')).toBeTruthy();
  expect(within(sidebar).getByRole('link', { name: 'Abrir Modo caja' }).getAttribute('href')).toBe(
    `/caja/${merchantId}`,
  );
  expect(
    within(sidebar).getByRole('link', { name: 'Ver ficha pública' }).getAttribute('href'),
  ).toBe('/comercios/cafe-sur');
  expect(
    within(sidebar).getByRole('link', { name: 'Cambiar de comercio' }).getAttribute('href'),
  ).toBe('/panel');
  expect(
    within(sidebar).getByRole('link', { name: 'Volver a mi perfil' }).getAttribute('href'),
  ).toBe('/perfil');
  expect(localStorage.getItem('cartio:workspace-sidebar-collapsed')).toBe('true');
  await expectNoAxeViolations(document.body);

  await user.click(toggle);
  expect(sidebar.getAttribute('data-collapsed')).toBe('false');
  expect(localStorage.getItem('cartio:workspace-sidebar-collapsed')).toBe('false');
});

it('rn41 muestra Abierto ahora en el sidebar del dueño y arranca contraído desde localStorage', async () => {
  localStorage.setItem('cartio:workspace-sidebar-collapsed', 'true');
  setup('owner', true, null, 200, true);
  const user = userEvent.setup();
  const nav = await screen.findByRole('navigation', { name: 'Panel del dueño' });
  const sidebar = nav.closest('aside')!;
  expect(sidebar.getAttribute('data-collapsed')).toBe('true');
  await user.click(within(sidebar).getByRole('button', { name: 'Expandir barra lateral' }));
  await within(sidebar).findByText('Abierto ahora');
});

it('muestra el logo del comercio en SideNav y en la franja móvil cuando owner-profile trae logoUrl', async () => {
  const logoUrl = 'https://cdn.cartio.test/logo.png';
  setup('owner', true, logoUrl);
  const nav = await screen.findByRole('navigation', { name: 'Panel del dueño' });
  const sidebar = nav.closest('aside')!;
  const mobileBar = screen.getByRole('region', { name: 'Comercio activo' });

  await screen.findAllByRole('presentation', { hidden: true });
  expect(sidebar.querySelector(`img[src="${logoUrl}"]`)).not.toBeNull();
  expect(mobileBar.querySelector(`img[src="${logoUrl}"]`)).not.toBeNull();
});

it('si GET owner-profile responde 500 mantiene el panel, cae a iniciales y omite Ver ficha pública y estado', async () => {
  const { onOwnerProfile } = setup('owner', true, null, 500);
  const nav = await screen.findByRole('navigation', { name: 'Panel del dueño' });
  const sidebar = nav.closest('aside')!;
  await screen.findByRole('heading', { name: 'Pantalla del dueño' });
  expect(onOwnerProfile).toHaveBeenCalled();
  expect(within(sidebar).getByText('CS')).toBeTruthy();
  expect(sidebar.querySelector('img')).toBeNull();
  expect(within(sidebar).queryByRole('link', { name: 'Ver ficha pública' })).toBeNull();
  expect(within(sidebar).queryByText('Abierto ahora')).toBeNull();
  expect(within(sidebar).queryByText('Cerrado')).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'Más' }));
  const sheet = within(await screen.findByRole('dialog', { name: 'Más del panel' }));
  expect(sheet.queryByRole('link', { name: 'Ver ficha pública' })).toBeNull();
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
  await sheet.findByRole('link', { name: 'Ver ficha pública' });
  expect(sheet.getAllByRole('link').map((link) => link.textContent)).toEqual([
    'Perfil y horarios',
    'Empleados',
    'Reseñas',
    'Métricas y visitas',
    'Ver ficha pública',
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

it('rn21 no muestra al empleado el panel ni las pantallas del dueño ni pide owner-profile', async () => {
  const { onOwnerProfile } = setup('staff');
  expect(await screen.findByText('No tenés acceso a este comercio.')).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(screen.queryByRole('heading', { name: 'Pantalla del dueño' })).toBeNull();
  expect(onOwnerProfile).not.toHaveBeenCalled();
});

it('rn24 muestra el aviso en lugar del panel si el comercio está desactivado sin pedir owner-profile', async () => {
  const { onOwnerProfile } = setup('owner', false);
  expect(await screen.findByText('Este comercio está desactivado.')).toBeTruthy();
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(onOwnerProfile).not.toHaveBeenCalled();
});
