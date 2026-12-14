import { replaceOpeningHoursRequestSchema } from '@cartio/shared';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../../../test/msw-server';
import { problem } from '../../../test/api-responses';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { ProfileScreen } from '../profile/profile-screen';
import { OwnerMerchantPicker } from './owner-merchant-picker';
import { OwnerPanelShell } from './owner-panel-shell';
import { OwnerProfileScreen } from './owner-profile-screen';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/perfil',
  useSearchParams: () => new URLSearchParams(),
}));

const merchantId = '00000000-0000-4000-8000-000000000001';
const path = `/merchants/${merchantId}`;
const profile = {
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
  logoUrl: null,
  coverUrl: null,
  openingHours: [],
  averageScore: null,
  reviewCount: 0,
  isNew: true,
  openNow: false,
};

const panel = (
  <OwnerPanelShell merchantId={merchantId}>
    <OwnerProfileScreen merchantId={merchantId} />
  </OwnerPanelShell>
);

function setup(role: 'owner' | 'staff' = 'owner') {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({
        items: [{ merchantId, name: 'Café Sur', role, active: true }],
      }),
    ),
    http.get(apiUrl(`${path}/owner-profile`), () => HttpResponse.json(profile)),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup();
  renderWithSession(panel, tab);
  return user;
}

it('hu27 guarda los cambios de perfil y horarios mediante sus rutas', async () => {
  const patch = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toMatchObject({ address: 'Calle 456', services: ['wifi'] });
    return HttpResponse.json({ ...profile, address: 'Calle 456', services: ['wifi'] });
  });
  const hours = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({
      openingHours: [{ dayOfWeek: 0, opensAt: '09:00', closesAt: '17:00' }],
    });
    return HttpResponse.json({
      ...profile,
      address: 'Calle 456',
      services: ['wifi'],
      openingHours: [{ dayOfWeek: 0, opensAt: '09:00', closesAt: '17:00' }],
    });
  });
  server.use(http.patch(apiUrl(path), patch), http.put(apiUrl(`${path}/hours`), hours));
  const user = setup();
  const address = await screen.findByLabelText('Dirección');
  await user.clear(address);
  await user.type(address, 'Calle 456');
  await user.click(screen.getByLabelText('Wi-Fi'));
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Guardamos los cambios.')).toBeTruthy();
  expect(patch).toHaveBeenCalledOnce();
  expect(hours).toHaveBeenCalledOnce();
});

it('rn21 rechaza el acceso al empleado', async () => {
  setup('staff');
  expect(await screen.findByText('No tenés acceso a este comercio.')).toBeTruthy();
});

it('rn41 rechaza franjas superpuestas antes de guardar', async () => {
  const save = vi.fn();
  server.use(http.put(apiUrl(`${path}/hours`), save));
  const user = setup();
  await screen.findByLabelText('Dirección');
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Esta franja se superpone con/)).toHaveLength(2);
  expect(save).not.toHaveBeenCalled();
});

it('rn41 guarda horarios nocturnos y franjas de 24 horas', async () => {
  const hours = vi.fn(async ({ request }: { request: Request }) => {
    const body = replaceOpeningHoursRequestSchema.parse(await request.json());
    expect(body).toEqual({
      openingHours: [
        { dayOfWeek: 0, opensAt: '20:00', closesAt: '02:00' },
        { dayOfWeek: 2, opensAt: '00:00', closesAt: '00:00' },
      ],
    });
    return HttpResponse.json({
      ...profile,
      openingHours: body.openingHours,
    });
  });
  server.use(http.put(apiUrl(`${path}/hours`), hours));
  const user = setup();
  await screen.findByLabelText('Dirección');
  const add = screen.getAllByRole('button', { name: 'Agregar franja' });
  await user.click(add[0]!);
  await user.click(add[2]!);
  const opens = screen.getAllByLabelText('Apertura');
  const closes = screen.getAllByLabelText('Cierre');
  fireEvent.change(opens[0]!, { target: { value: '20:00' } });
  fireEvent.change(closes[0]!, { target: { value: '02:00' } });
  fireEvent.change(opens[1]!, { target: { value: '00:00' } });
  fireEvent.change(closes[1]!, { target: { value: '00:00' } });
  expect(screen.getByText('Abierto 24 h')).toBeTruthy();
  expect(screen.getByText('Hasta el Lunes 02:00')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Guardamos los cambios.');
  expect(hours).toHaveBeenCalledOnce();
});

it('conserva el perfil guardado y permite reintentar los horarios', async () => {
  const patch = vi.fn(() => HttpResponse.json({ ...profile, address: 'Calle 456' }));
  const hours = vi
    .fn()
    .mockImplementationOnce(() => problem(500, 'internal_error'))
    .mockImplementationOnce(() =>
      HttpResponse.json({
        ...profile,
        address: 'Calle 456',
        openingHours: [{ dayOfWeek: 0, opensAt: '09:00', closesAt: '17:00' }],
      }),
    );
  server.use(http.patch(apiUrl(path), patch), http.put(apiUrl(`${path}/hours`), hours));
  const user = setup();
  const address = await screen.findByLabelText('Dirección');
  await user.clear(address);
  await user.type(address, 'Calle 456');
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Guardamos el perfil. No pudimos guardar los horarios; reintentá.');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Guardamos los cambios.');
  expect(patch).toHaveBeenCalledOnce();
  expect(hours).toHaveBeenCalledTimes(2);
});

it('sube y confirma el logo antes de indicar que se guardó', async () => {
  const confirm = vi.fn(() =>
    HttpResponse.json({ logoUrl: 'https://storage.example/logo.png', coverUrl: null }),
  );
  server.use(
    http.post(apiUrl(`${path}/images/logo/upload-url`), () =>
      HttpResponse.json(
        {
          path: 'merchants/logo.png',
          uploadUrl: 'https://storage.example/signed',
          token: 'token',
        },
        { status: 201 },
      ),
    ),
    http.put('https://storage.example/signed', () => new HttpResponse(null, { status: 200 })),
    http.put(apiUrl(`${path}/images/logo`), confirm),
  );
  const user = setup();
  const input = await screen.findByLabelText('Logo');
  await user.upload(input, new File(['imagen'], 'logo.png', { type: 'image/png' }));
  await screen.findByText('Guardamos la imagen.');
  expect(confirm).toHaveBeenCalledOnce();
});

it('mantiene los cambios si una actualización en segundo plano falla', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({ items: [{ merchantId, name: 'Café Sur', role: 'owner', active: true }] }),
    ),
    http.get(apiUrl(`${path}/owner-profile`), () => HttpResponse.json(profile)),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup();
  renderWithSession(panel, tab);
  const input = await screen.findByLabelText('Dirección');
  await user.clear(input);
  await user.type(input, 'Cambio sin guardar');
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  server.use(
    http.get(apiUrl('/me'), () => problem(500, 'internal_error')),
    http.get(apiUrl('/me/merchant-memberships'), () => problem(500, 'internal_error')),
    http.get(apiUrl(`${path}/owner-profile`), () => problem(500, 'internal_error')),
  );
  await act(() =>
    Promise.all([
      tab.queryClient.refetchQueries({ queryKey: ['me'] }),
      tab.queryClient.refetchQueries({ queryKey: ['owner-profile', merchantId] }),
    ]),
  );
  expect(screen.getByLabelText<HTMLInputElement>('Dirección').value).toBe('Cambio sin guardar');
  expect(screen.getByLabelText<HTMLInputElement>('Apertura').value).toBe('09:00');
});

it('bloquea el panel cuando la lectura confirma pérdida de acceso', async () => {
  const user = setup();
  await screen.findByLabelText('Dirección');
  server.use(http.patch(apiUrl(path), () => problem(404, 'not_found')));
  await user.clear(screen.getByLabelText('Dirección'));
  await user.type(screen.getByLabelText('Dirección'), 'Nueva dirección');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Ya no tenés acceso a este comercio.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
});

it('mantiene el error del logo al subir y reintentar la portada', async () => {
  let coverAttempts = 0;
  server.use(
    http.post(apiUrl(`${path}/images/logo/upload-url`), () => problem(500, 'internal_error')),
    http.post(apiUrl(`${path}/images/cover/upload-url`), () => {
      coverAttempts++;
      return HttpResponse.json(
        { path: 'merchants/cover.png', uploadUrl: 'https://storage.example/cover', token: 'token' },
        { status: 201 },
      );
    }),
    http.put('https://storage.example/cover', () =>
      coverAttempts === 1
        ? new HttpResponse(null, { status: 500 })
        : new HttpResponse(null, { status: 200 }),
    ),
    http.put(apiUrl(`${path}/images/cover`), () =>
      HttpResponse.json({ logoUrl: null, coverUrl: 'https://storage.example/cover.png' }),
    ),
  );
  const user = setup();
  await user.upload(
    await screen.findByLabelText('Logo'),
    new File(['logo'], 'logo.png', { type: 'image/png' }),
  );
  await screen.findByRole('alert');
  const logoError = screen.getByRole('alert').textContent;
  await user.upload(
    screen.getByLabelText('Portada'),
    new File(['cover'], 'cover.png', { type: 'image/png' }),
  );
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  expect(screen.getAllByText('Vista previa sin confirmar').length).toBeGreaterThan(0);
  await user.upload(
    screen.getByLabelText('Portada'),
    new File(['cover'], 'cover.png', { type: 'image/png' }),
  );
  await screen.findByText('Guardamos la imagen.');
  expect(screen.getByRole('alert').textContent).toBe(logoError);
  expect(coverAttempts).toBe(2);
});

it('ofrece el panel desde el perfil a quien es dueño', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({
        items: [{ merchantId, name: 'Café Sur', role: 'owner', active: true }],
      }),
    ),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(<ProfileScreen />, tab);
  const link = await screen.findByRole<HTMLAnchorElement>('link', { name: 'Panel del dueño' });
  expect(link.getAttribute('href')).toBe('/panel');
});

it('permite seleccionar solo comercios activos del dueño', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({
        items: [
          { merchantId, name: 'Café Sur', role: 'owner', active: true },
          {
            merchantId: '00000000-0000-4000-8000-000000000002',
            name: 'Otro café',
            role: 'owner',
            active: false,
          },
          {
            merchantId: '00000000-0000-4000-8000-000000000003',
            name: 'Empleado',
            role: 'staff',
            active: true,
          },
        ],
      }),
    ),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(<OwnerMerchantPicker />, tab);
  expect(
    (await screen.findByRole<HTMLAnchorElement>('link', { name: 'Café Sur' })).getAttribute('href'),
  ).toBe(`/panel/${merchantId}`);
  expect(screen.getByText('Otro café · Comercio desactivado')).toBeTruthy();
  expect(screen.queryByText('Empleado')).toBeNull();
});

it('permite reintentar la portada si falla su confirmación', async () => {
  const confirm = vi
    .fn()
    .mockImplementationOnce(() => problem(500, 'internal_error'))
    .mockImplementationOnce(() =>
      HttpResponse.json({ logoUrl: null, coverUrl: 'https://storage.example/cover.png' }),
    );
  server.use(
    http.post(apiUrl(`${path}/images/cover/upload-url`), () =>
      HttpResponse.json(
        {
          path: 'merchants/cover.png',
          uploadUrl: 'https://storage.example/signed-cover',
          token: 'token',
        },
        { status: 201 },
      ),
    ),
    http.put('https://storage.example/signed-cover', () => new HttpResponse(null, { status: 200 })),
    http.put(apiUrl(`${path}/images/cover`), confirm),
  );
  const user = setup();
  const input = await screen.findByLabelText('Portada');
  const file = new File(['cover'], 'cover.png', { type: 'image/png' });
  await user.upload(input, file);
  await screen.findByRole('alert');
  expect(screen.getByText('Vista previa sin confirmar')).toBeTruthy();
  await user.upload(input, file);
  await screen.findByText('Guardamos la imagen.');
  expect(confirm).toHaveBeenCalledTimes(2);
});

it('rn41 identifica la franja que se superpone entre sábado y domingo', async () => {
  const user = setup();
  await screen.findByLabelText('Dirección');
  const buttons = screen.getAllByRole('button', { name: 'Agregar franja' });
  await user.click(buttons[6]!);
  await user.click(buttons[0]!);
  const opens = screen.getAllByLabelText('Apertura');
  const closes = screen.getAllByLabelText('Cierre');
  fireEvent.change(opens[1]!, { target: { value: '20:00' } });
  fireEvent.change(closes[1]!, { target: { value: '02:00' } });
  fireEvent.change(opens[0]!, { target: { value: '01:00' } });
  fireEvent.change(closes[0]!, { target: { value: '03:00' } });
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findAllByText(/Esta franja se superpone con/)).toHaveLength(2);
  expect(screen.getByText(/20:00 a 02:00 del Sábado/)).toBeTruthy();
});

it('rn41 al quitar una franja conserva y guarda la siguiente', async () => {
  const hours = vi.fn(async ({ request }: { request: Request }) => {
    const body = replaceOpeningHoursRequestSchema.parse(await request.json());
    expect(body.openingHours).toEqual([{ dayOfWeek: 0, opensAt: '18:00', closesAt: '22:00' }]);
    return HttpResponse.json({ ...profile, openingHours: body.openingHours });
  });
  server.use(http.put(apiUrl(`${path}/hours`), hours));
  const user = setup();
  await screen.findByLabelText('Dirección');
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  fireEvent.change(screen.getAllByLabelText('Apertura')[1]!, { target: { value: '18:00' } });
  fireEvent.change(screen.getAllByLabelText('Cierre')[1]!, { target: { value: '22:00' } });
  await user.click(screen.getAllByRole('button', { name: 'Quitar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Guardamos los cambios.');
  expect(hours).toHaveBeenCalledOnce();
});
