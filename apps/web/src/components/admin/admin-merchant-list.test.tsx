import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { server } from '../../../test/msw-server';
import { expectNoAxeViolations } from '../../../test/axe';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { AdminMerchantList } from './admin-merchant-list';

it('muestra los totales del servidor y reinicia el cursor al cambiar el filtro', async () => {
  const requests: string[] = [];
  server.use(
    http.get(apiUrl('/admin/merchants'), ({ request }) => {
      const url = new URL(request.url);
      requests.push(url.search);
      return HttpResponse.json({
        items: [],
        counts: { active: 12, inactive: 3 },
        nextCursor: url.searchParams.has('cursor') ? null : 'siguiente',
      });
    }),
  );
  const tab = createTab();
  tab.session.setAccessToken('token');
  tab.hint.set();
  const user = userEvent.setup();
  const { container } = renderWithSession(
    <main>
      <AdminMerchantList />
    </main>,
    tab,
  );
  expect(await screen.findByRole('button', { name: 'Activos · 12' })).toBeTruthy();
  const summary = screen.getByRole('region', { name: 'Resumen de comercios' });
  expect(within(summary).getByText('Total').closest('[data-slot="card"]')?.textContent).toContain(
    '15',
  );
  expect(within(summary).getByText('Activos').closest('[data-slot="card"]')?.textContent).toContain(
    '12',
  );
  expect(
    within(summary).getByText('Desactivados').closest('[data-slot="card"]')?.textContent,
  ).toContain('3');
  await expectNoAxeViolations(container);
  await user.click(screen.getByRole('button', { name: 'Siguiente' }));
  await waitFor(() =>
    expect(requests.some((request) => request.includes('cursor=siguiente'))).toBe(true),
  );
  await user.click(screen.getByRole('button', { name: 'Desactivados · 3' }));
  await waitFor(() => expect(requests.at(-1)).toContain('active=false'));
  expect(requests.at(-1)).not.toContain('cursor=');
});

it('muestra acciones en la fila y conserva el aviso al desaparecer del filtro', async () => {
  const id = '22222222-2222-4222-8222-222222222222';
  let active = true;
  const summary = {
    id,
    slug: 'cafe',
    name: 'Café',
    typeSlug: 'cafe',
    address: 'Junín 123',
    priceRange: 1,
    active: true,
    owner: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const detail = {
    ...summary,
    active: false,
    description: null,
    location: { latitude: -27, longitude: -58 },
    phone: null,
    whatsapp: null,
    socialLinks: {},
    services: [],
    paymentMethods: [],
    logoUrl: null,
    coverUrl: null,
    openingHours: [],
    stampExpirationDays: 180,
  };
  server.use(
    http.get(apiUrl('/admin/merchants'), ({ request }) =>
      HttpResponse.json({
        items:
          active || !new URL(request.url).searchParams.has('active')
            ? [{ ...summary, active }]
            : [],
        nextCursor: null,
        counts: { active: Number(active), inactive: Number(!active) },
      }),
    ),
    http.post(apiUrl(`/admin/merchants/${id}/deactivate`), () => {
      active = false;
      return HttpResponse.json(detail);
    }),
  );
  const tab = createTab();
  tab.session.setAccessToken('token');
  tab.hint.set();
  const user = userEvent.setup();
  renderWithSession(
    <main>
      <AdminMerchantList />
    </main>,
    tab,
  );
  await user.click(await screen.findByRole('button', { name: 'Activos · 1' }));
  const row = await screen.findByRole('row', { name: /Café/ });
  within(row).getByText('Activo');
  expect(row.querySelector('.cartio-pulse-dot')).toBeNull();
  await user.click(within(row).getByRole('button', { name: 'Desactivar Café' }));
  const dialog = screen.getByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText('Desactivaste Café.')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('row', { name: /Café/ })).toBeNull());
  expect(screen.getByText('Desactivaste Café.')).toBeTruthy();
}, 15000);
