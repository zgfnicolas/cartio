import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../../../test/msw-server';
import { expectNoAxeViolations } from '../../../test/axe';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { AdminMerchantForm } from './admin-merchant-form';
import { AdminMerchantList } from './admin-merchant-list';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

it('crea un comercio con coordenadas y horarios sin afirmar que se envió un email', async () => {
  let sent: unknown;
  server.use(
    http.post(apiUrl('/admin/merchants'), async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json(
        {
          id: '22222222-2222-4222-8222-222222222222',
          slug: 'cafe',
          name: 'Café',
          active: true,
          ownerId: '33333333-3333-4333-8333-333333333333',
          stampExpirationDays: 180,
        },
        { status: 201 },
      );
    }),
  );
  const tab = createTab();
  tab.session.setAccessToken('token');
  tab.hint.set();
  const user = userEvent.setup();
  const view = renderWithSession(<AdminMerchantForm />, tab);
  await user.type(screen.getByLabelText('Nombre'), 'Café');
  await user.type(screen.getByLabelText('Dirección'), 'Junín 123');
  await user.type(screen.getByLabelText('Latitud'), '-27.47');
  await user.type(screen.getByLabelText('Longitud'), '-58.83');
  await user.type(screen.getByLabelText('Email del dueño'), 'dueno@example.test');
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/comercios'));
  expect(sent).toMatchObject({
    location: { latitude: -27.47, longitude: -58.83 },
    openingHours: [{ dayOfWeek: 1, opensAt: '09:00', closesAt: '18:00' }],
  });
  server.use(
    http.get(apiUrl('/admin/merchants'), () =>
      HttpResponse.json({ items: [], counts: { active: 0, inactive: 0 }, nextCursor: null }),
    ),
  );
  view.unmount();
  renderWithSession(<AdminMerchantList />, tab);
  expect(
    screen.getByText('Creaste Café. Quedó publicado con un vencimiento de sellos de 180 días.'),
  ).toBeTruthy();
}, 15000);

it('muestra un resumen con enlaces a todos los datos inválidos', async () => {
  const tab = createTab();
  tab.session.setAccessToken('token');
  tab.hint.set();
  const user = userEvent.setup();
  renderWithSession(<AdminMerchantForm />, tab);
  await user.click(screen.getByRole('button', { name: 'Quitar franja 1' }));
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  const summary = await screen.findByRole('alert');
  expect(within(summary).getByText(/Revisá \d+ datos/)).toBeTruthy();
  for (const field of ['name', 'address', 'latitude', 'longitude', 'ownerEmail', 'openingHours']) {
    expect(summary.querySelector(`a[href="#admin-${field}"]`)).toBeTruthy();
    expect(document.getElementById(`admin-${field}`)).toBeTruthy();
  }
  expect(screen.getByLabelText('Nombre').getAttribute('aria-invalid')).toBe('true');
}, 15000);

it('envía solo los cambios y conserva abierto el diálogo ante un error de transferencia', async () => {
  const id = '22222222-2222-4222-8222-222222222222';
  const url = apiUrl(`/admin/merchants/${id}`);
  const detail = {
    id,
    slug: 'cafe',
    name: 'Café',
    typeSlug: 'cafe',
    description: null,
    address: 'Junín 123',
    location: { latitude: -27.47, longitude: -58.83 },
    phone: null,
    whatsapp: null,
    socialLinks: {},
    priceRange: 1,
    services: [],
    paymentMethods: [],
    logoUrl: null,
    coverUrl: null,
    openingHours: [{ dayOfWeek: 1, opensAt: '09:00', closesAt: '18:00' }],
    active: true,
    stampExpirationDays: 180,
    owner: { id: '33333333-3333-4333-8333-333333333333', name: 'Ana', email: 'ana@example.test' },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  let patch: unknown;
  let transferFails = true;
  server.use(
    http.get(url, () => HttpResponse.json(detail)),
    http.patch(url, async ({ request }) => {
      patch = await request.json();
      if (
        typeof patch === 'object' &&
        patch !== null &&
        'name' in patch &&
        typeof patch.name === 'string'
      )
        detail.name = patch.name;
      return HttpResponse.json(detail);
    }),
    http.post(`${url}/transfer`, () => {
      if (transferFails)
        return HttpResponse.json(
          { type: 'about:blank', title: 'Conflicto', status: 409, code: 'already_merchant_owner' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        );
      detail.owner = {
        id: '44444444-4444-4444-8444-444444444444',
        name: 'Bruno',
        email: 'bruno@example.test',
      };
      return HttpResponse.json(detail);
    }),
    http.post(`${url}/deactivate`, () => {
      detail.active = false;
      return HttpResponse.json(detail);
    }),
    http.post(`${url}/reactivate`, () => {
      detail.active = true;
      return HttpResponse.json(detail);
    }),
  );
  const tab = createTab();
  tab.session.setAccessToken('token');
  tab.hint.set();
  const user = userEvent.setup();
  renderWithSession(<AdminMerchantForm merchantId={id} />, tab);
  const name = await screen.findByLabelText('Nombre');
  await user.clear(name);
  await user.type(name, 'Nuevo nombre');
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Comercio actualizado.')).toBeTruthy();
  expect(patch).toEqual({ name: 'Nuevo nombre' });
  await user.clear(name);
  await user.type(name, 'Café');
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(patch).toEqual({ name: 'Café' }));
  await user.click(screen.getByRole('button', { name: /Transferir Café/ }));
  const dialog = screen.getByRole('dialog');
  await expectNoAxeViolations(dialog);
  await user.type(within(dialog).getByLabelText(/Email del nuevo dueño/), 'ana@example.test');
  await user.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  expect(await within(dialog).findByRole('alert')).toBeTruthy();
  expect(screen.getByRole('dialog')).toBeTruthy();
  transferFails = false;
  const email = within(dialog).getByLabelText(/Email del nuevo dueño/);
  await user.clear(email);
  await user.type(email, 'bruno@example.test');
  await user.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText(/Bruno · bruno@example.test/)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: /Desactivar Café/ }));
  const deactivate = screen.getByRole('dialog');
  expect(within(deactivate).getByText(/se cancelarán los canjes pendientes/i)).toBeTruthy();
  await user.click(within(deactivate).getByRole('button', { name: 'Confirmar' }));
  await user.click(await screen.findByRole('button', { name: /Reactivar Café/ }));
  const reactivate = screen.getByRole('dialog');
  expect(within(reactivate).getByText(/no se restablecen/i)).toBeTruthy();
  await user.click(within(reactivate).getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByRole('button', { name: /Desactivar Café/ })).toBeTruthy();
}, 15000);

it('muestra rango de precios en pesos y esqueleto accesible mientras carga el detalle', async () => {
  const id = '22222222-2222-4222-8222-222222222222';
  const gate = Promise.withResolvers<void>();
  server.use(
    http.get(apiUrl(`/admin/merchants/${id}`), async () => {
      await gate.promise;
      return HttpResponse.json({
        id,
        slug: 'cafe',
        name: 'Café',
        typeSlug: 'cafe',
        description: null,
        address: 'Junín 123',
        location: { latitude: -27.47, longitude: -58.83 },
        phone: null,
        whatsapp: null,
        socialLinks: {},
        priceRange: 2,
        services: [],
        paymentMethods: [],
        logoUrl: null,
        coverUrl: null,
        openingHours: [{ dayOfWeek: 1, opensAt: '09:00', closesAt: '18:00' }],
        active: true,
        stampExpirationDays: 180,
        owner: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      });
    }),
  );
  const tab = createTab();
  tab.session.setAccessToken('token');
  tab.hint.set();
  renderWithSession(<AdminMerchantForm merchantId={id} />, tab);

  const status = screen.getByRole('status');
  expect(status.getAttribute('aria-busy')).toBe('true');
  expect(within(status).getByText('Cargando comercio…').classList).toContain('sr-only');

  gate.resolve();
  const priceSelect = await screen.findByLabelText<HTMLSelectElement>('Rango de precios');
  expect([...priceSelect.options].map((option) => option.textContent)).toEqual([
    'Hasta $8.000 por persona',
    'Hasta $15.000 por persona',
    'Hasta $25.000 por persona',
    'Más de $25.000 por persona',
  ]);
});
