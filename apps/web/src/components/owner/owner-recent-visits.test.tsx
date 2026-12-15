import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../../../test/msw-server';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { OwnerRecentVisits } from './owner-recent-visits';
import { OwnerMetrics } from './owner-metrics';

const merchantId = '00000000-0000-4000-8000-000000000001';
const visitsUrl = apiUrl(`/merchants/${merchantId}/visits`);
const metricsUrl = apiUrl(`/merchants/${merchantId}/metrics`);
const metricsDates = Array.from({ length: 30 }, (_, index) =>
  new Date(Date.UTC(2026, 10, 15 + index)).toISOString().slice(0, 10),
);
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

function setup(initial: ReturnType<typeof visit>[], showMetrics = false) {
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
      {showMetrics && <OwnerMetrics merchantId={merchantId} />}
      <OwnerRecentVisits merchantId={merchantId} />
    </main>,
    tab,
  );
  return { user, state };
}

it('hu19 muestra visitas, canjes y las dos puntuaciones bajo sus etiquetas', async () => {
  server.use(
    http.get(metricsUrl, () =>
      HttpResponse.json({
        period: { from: metricsDates[0], to: metricsDates[29], days: 30 },
        visits: { total: 30, byDay: metricsDates.map((date) => ({ date, count: 1 })) },
        redemptions: { deliveredCount: 7 },
        reviews: {
          periodAverageScore: 4.2,
          periodReviewCount: 3,
          cumulativeAverageScore: 4.6,
          cumulativeReviewCount: 15,
          isNew: false,
        },
      }),
    ),
  );
  setup([], true);
  const metrics = within(await screen.findByRole('region', { name: 'Últimos 30 días' }));
  for (const [label, value] of [
    ['Visitas', '30'],
    ['Canjes entregados', '7'],
    ['Promedio de 30 días', '4,2'],
    ['Puntuación acumulada', '4,6'],
  ] as const) {
    const term = await metrics.findByText(label, { selector: 'dt' });
    expect(term.nextElementSibling?.textContent).toBe(value);
  }
});

it('hu19 y rn25 actualiza las métricas al anular y muestra los estados sin visitas ni reseñas', async () => {
  let total = 1;
  server.use(
    http.get(metricsUrl, () =>
      HttpResponse.json({
        period: { from: metricsDates[0], to: metricsDates[29], days: 30 },
        visits: {
          total,
          byDay: metricsDates.map((date, index) => ({ date, count: index === 29 ? total : 0 })),
        },
        redemptions: { deliveredCount: 3 },
        reviews: {
          periodAverageScore: null,
          periodReviewCount: 0,
          cumulativeAverageScore: null,
          cumulativeReviewCount: 0,
          isNew: true,
        },
      }),
    ),
    http.post(`${visitsUrl}/${visit(1).visitId}/void`, () => {
      total = 0;
      return HttpResponse.json({ visitId: visit(1).visitId, voidedAt: new Date().toISOString() });
    }),
  );
  const { user } = setup([visit(1)], true);
  const metrics = within(await screen.findByRole('region', { name: 'Últimos 30 días' }));
  expect(await metrics.findByText('Promedio de 0,0 por día')).toBeTruthy();
  expect(metrics.getByText('Sin reseñas')).toBeTruthy();
  expect(metrics.getByText('Nuevo')).toBeTruthy();
  await user.click(metrics.getByText('Visitas por día'));
  const table = within(metrics.getByRole('table'));
  expect(table.getAllByRole('row')).toHaveLength(31);
  expect(within(table.getAllByRole('row').at(-1)!).getByRole('cell').textContent).toBe('1');
  await user.click(await screen.findByRole('button', { name: /^Anular la visita/ }));
  const dialog = within(screen.getByRole('dialog'));
  await user.type(dialog.getByLabelText('Motivo'), 'No compró nada');
  await user.click(dialog.getByRole('button', { name: 'Anular visita' }));
  await waitFor(() =>
    expect(within(table.getAllByRole('row').at(-1)!).getByRole('cell').textContent).toBe('0'),
  );
  await expectNoAxeViolations(metrics.getByRole('table'));
}, 15000);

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
