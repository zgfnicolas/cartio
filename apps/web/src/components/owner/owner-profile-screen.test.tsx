import { replaceOpeningHoursRequestSchema } from '@cartio/shared';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../../../test/msw-server';
import { problem } from '../../../test/api-responses';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { OwnerProfileScreen } from './owner-profile-screen';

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
  renderWithSession(<OwnerProfileScreen merchantId={merchantId} />, tab);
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
  expect(await screen.findByRole('alert')).toBeTruthy();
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
  expect(screen.getByText('Hasta el día siguiente')).toBeTruthy();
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
