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

function setup(
  role: 'owner' | 'staff',
  active = true,
  logoUrl: string | null = null,
  profileStatus = 200,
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
      openNow: false,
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

it('muestra al dueño el panel lateral con logo y nombre del comercio sin texto "Panel del dueño", enlaces secundarios estilizados y acceso a la caja', async () => {
  setup('owner');
  const nav = await screen.findByRole('navigation', { name: 'Panel del dueño' });
  expect(within(nav).getByRole('link', { name: 'Empleados' }).getAttribute('aria-current')).toBe(
    'page',
  );
  expect(screen.queryByText('Panel del dueño')).toBeNull();
  const sidebar = nav.closest('aside')!;
  expect(within(sidebar).getByText('Café Sur')).toBeTruthy();
  const switchLink = within(sidebar).getByRole('link', { name: 'Cambiar de comercio' });
  const profileLink = within(sidebar).getByRole('link', { name: 'Volver a mi perfil' });
  expect(switchLink.classList).toContain('no-underline');
  expect(profileLink.classList).toContain('no-underline');
  expect(screen.getByRole('link', { name: 'Abrir Modo caja' }).getAttribute('href')).toBe(
    `/caja/${merchantId}`,
  );
  expect(screen.getByRole('heading', { name: 'Pantalla del dueño' })).toBeTruthy();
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

it('si GET owner-profile responde 500 mantiene el panel y cae a las iniciales del comercio', async () => {
  const { onOwnerProfile } = setup('owner', true, null, 500);
  const nav = await screen.findByRole('navigation', { name: 'Panel del dueño' });
  const sidebar = nav.closest('aside')!;
  await screen.findByRole('heading', { name: 'Pantalla del dueño' });
  expect(onOwnerProfile).toHaveBeenCalled();
  expect(within(sidebar).getByText('CS')).toBeTruthy();
  expect(sidebar.querySelector('img')).toBeNull();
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
    'Empleados',
    'Reseñas',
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
