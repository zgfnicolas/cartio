import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../../../test/msw-server';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { OwnerRecentVisits } from './owner-recent-visits';

const merchantId = '00000000-0000-4000-8000-000000000001';
const visitsUrl = apiUrl(`/merchants/${merchantId}/visits`);
const visit = (id: number, over: Record<string, unknown> = {}) => ({
  visitId: `00000000-0000-4000-8000-00000000001${id}`,
  createdAt: new Date().toISOString(),
  businessDate: '2026-12-14',
  voided: false,
  customerName: 'Sofía R.',
  method: 'customer_scans',
  staffName: 'Carla I.',
  hasReview: false,
  stampRedeemed: false,
  voidReason: null,
  ...over,
});

function setup(initial: ReturnType<typeof visit>[]) {
  const state = { items: initial, nextCursor: null };
  const list = vi.fn(({ request }: { request: Request }) => {
    expect(new URL(request.url).searchParams.get('window')).toBe('24h');
    return HttpResponse.json(state);
  });
  server.use(http.get(visitsUrl, list));
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup();
  // El `main` lo pone `OwnerPanelShell`.
  renderWithSession(
    <main>
      <OwnerRecentVisits merchantId={merchantId} />
    </main>,
    tab,
  );
  return { user, state };
}

it('rn25 muestra método y estado, y solo ofrece anular lo que se puede', async () => {
  setup([
    visit(1, { hasReview: true }),
    visit(2, { customerName: 'Diego M.', method: 'customer_shows' }),
    visit(3, { customerName: 'Ana P.', stampRedeemed: true }),
    visit(4, { customerName: 'Leo B.', voided: true, voidReason: 'sumó dos veces por error' }),
  ]);
  const row = async (name: string) => within((await screen.findByText(name)).closest('tr')!);

  expect((await row('Sofía R.')).getByText('Con reseña')).toBeTruthy();
  expect((await row('Sofía R.')).getByText('QR del comercio')).toBeTruthy();
  expect((await row('Diego M.')).getByText('QR del cliente · Carla I.')).toBeTruthy();
  expect((await row('Diego M.')).getByText('Sello en el cartón')).toBeTruthy();
  expect((await row('Ana P.')).getByText(/el sello ya se usó en un canje/)).toBeTruthy();
  expect((await row('Ana P.')).queryByRole('button')).toBeNull();
  expect((await row('Leo B.')).getByText('Motivo: sumó dos veces por error')).toBeTruthy();
  expect((await row('Leo B.')).queryByRole('button')).toBeNull();
});

it('rn25 anula con un motivo, avisando que la reseña queda denunciada', async () => {
  const { user, state } = setup([visit(1, { hasReview: true })]);
  const post = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ reason: 'No compró nada' });
    state.items = [visit(1, { voided: true, voidReason: 'No compró nada' })];
    return HttpResponse.json({
      visitId: visit(1).visitId,
      voidedAt: new Date().toISOString(),
    });
  });
  server.use(http.post(`${visitsUrl}/${visit(1).visitId}/void`, post));

  await user.click(await screen.findByRole('button', { name: /^Anular la visita de Sofía R/ }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('Esta visita ya tiene una reseña')).toBeTruthy();
  await user.type(dialog.getByLabelText('Motivo'), 'No');
  await user.click(dialog.getByRole('button', { name: 'Anular visita' }));
  expect(dialog.getByText('Ingresá un motivo de entre 5 y 500 caracteres')).toBeTruthy();
  expect(post).not.toHaveBeenCalled();

  await user.clear(dialog.getByLabelText('Motivo'));
  await user.type(dialog.getByLabelText('Motivo'), 'No compró nada');
  await user.click(dialog.getByRole('button', { name: 'Anular visita' }));
  expect(await screen.findByText('Motivo: No compró nada')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('status').textContent).toBe('Anulaste la visita de Sofía R.');
  expect(post).toHaveBeenCalledOnce();
});

it('rn02 y rn40 no dice que una visita de ayer ocupa el día de hoy', async () => {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { user } = setup([visit(1, { createdAt: dayAgo })]);
  expect(await screen.findByText(/^Ayer /)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: /^Anular la visita/ }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByRole('heading', { name: /de ayer a las/ })).toBeTruthy();
  expect(dialog.getByText(/no se puede volver a sumar por ese día\./)).toBeTruthy();
});

it('rn25 muestra en el diálogo el rechazo de la API', async () => {
  const { user } = setup([visit(1)]);
  server.use(
    http.post(`${visitsUrl}/${visit(1).visitId}/void`, () =>
      problem(409, 'stamp_already_consumed'),
    ),
  );
  await user.click(await screen.findByRole('button', { name: /^Anular la visita/ }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.queryByText('Esta visita ya tiene una reseña')).toBeNull();
  await user.type(dialog.getByLabelText('Motivo'), 'No compró nada');
  await user.click(dialog.getByRole('button', { name: 'Anular visita' }));
  expect(await dialog.findByText('El sello de esta visita ya se usó en un canje')).toBeTruthy();
});

it('avisa si no hubo visitas', async () => {
  setup([]);
  expect(await screen.findByText('No hubo visitas en las últimas 24 h.')).toBeTruthy();
});

it('no tiene violaciones de accesibilidad en la tabla ni en el diálogo', async () => {
  const { user } = setup([visit(1, { hasReview: true })]);
  const button = await screen.findByRole('button', { name: /^Anular la visita/ });
  await expectNoAxeViolations(document.body);
  await user.click(button);
  await expectNoAxeViolations(document.body);
}, 15_000);
