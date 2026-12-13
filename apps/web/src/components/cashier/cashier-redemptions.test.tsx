import { onlineManager } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';
import { CashierRedemptions } from './cashier-redemptions';

const merchantId = '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b';
const redemptionId = '7d1e2c3b-4a5f-4e6d-8c7b-9a0f1e2d3c4b';
const path = `/merchants/${merchantId}/redemptions`;
const reward = { id: redemptionId, name: 'Café' };
const found = {
  id: redemptionId,
  code: '000123',
  reward,
  stampCost: 8,
  customerFirstName: 'Ana',
  expiresAt: '2099-01-01T00:00:00.000Z',
};
const delivered = {
  id: redemptionId,
  merchantId,
  reward,
  stampCost: 8,
  customerFirstName: 'Ana',
  status: 'delivered',
  deliveredAt: '2026-01-01T12:00:00.000Z',
  deliveredBy: merchantId,
  consumedStamps: 8,
};

function setup() {
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const onExit = vi.fn();
  const onAccessLost = vi.fn();
  const user = userEvent.setup();
  renderWithSession(
    <CashierRedemptions merchantId={merchantId} onExit={onExit} onAccessLost={onAccessLost} />,
    tab,
  );
  return { user, tab, onExit, onAccessLost };
}

async function enterAndSearch(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Código de canje de 6 dígitos'), '000123');
  await user.click(screen.getByRole('button', { name: 'Buscar canje' }));
}

it('rn07 muestra la vista previa y entrega únicamente al confirmar, conservando ceros iniciales', async () => {
  const preview = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ code: '000123' });
    return HttpResponse.json(found);
  });
  const confirm = vi.fn(() => HttpResponse.json(delivered));
  server.use(
    http.post(apiUrl(`${path}/preview`), preview),
    http.post(apiUrl(`${path}/deliver`), confirm),
  );
  const { user } = setup();
  await enterAndSearch(user);
  expect(await screen.findByRole('heading', { name: 'Café' })).toBeTruthy();
  expect(screen.getByText('Para Ana · 8 sellos')).toBeTruthy();
  expect(confirm).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Marcar como entregado' }));
  expect(await screen.findByRole('heading', { name: 'Canje entregado' })).toBeTruthy();
  expect(confirm).toHaveBeenCalledOnce();
});

it('rn07 muestra pendientes solo para consulta y sin códigos', async () => {
  server.use(
    http.get(apiUrl(`${path}/pending`), () =>
      HttpResponse.json({
        items: [
          {
            id: redemptionId,
            reward,
            stampCost: 8,
            customerFirstName: 'Ana',
            createdAt: '2026-01-01T00:00:00.000Z',
            expiresAt: '2099-01-01T00:00:00.000Z',
          },
        ],
      }),
    ),
  );
  const { user } = setup();
  await user.click(screen.getByRole('button', { name: 'Ver canjes pendientes' }));
  expect(await screen.findByText('Café')).toBeTruthy();
  expect(screen.queryByText('000123')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Marcar como entregado' })).toBeNull();
});

it.each([
  [404, 'redemption_code_invalid', 'Código inválido o vencido.'],
  [409, 'redemption_expired', 'Código inválido o vencido.'],
  [409, 'insufficient_stamps', 'No entregues la recompensa'],
  [409, 'redemption_already_delivered', 'No entregues la recompensa'],
] as const)('muestra el error %s %s', async (status, code, expected) => {
  server.use(
    http.post(apiUrl(`${path}/preview`), () => HttpResponse.json(found)),
    http.post(apiUrl(`${path}/deliver`), () => problem(status, code)),
  );
  const { user } = setup();
  await enterAndSearch(user);
  await user.click(await screen.findByRole('button', { name: 'Marcar como entregado' }));
  expect(await screen.findByText(new RegExp(expected))).toBeTruthy();
});

it('rn07 reintenta con la misma clave cuando el resultado es incierto', async () => {
  const keys: Array<string | null> = [];
  server.use(
    http.post(apiUrl(`${path}/preview`), () => HttpResponse.json(found)),
    http.post(apiUrl(`${path}/deliver`), ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'));
      return keys.length === 1
        ? HttpResponse.json({}, { status: 200 })
        : HttpResponse.json(delivered);
    }),
  );
  const { user } = setup();
  await enterAndSearch(user);
  await user.click(await screen.findByRole('button', { name: 'Marcar como entregado' }));
  await screen.findByText('No pudimos comprobar el resultado. Reintentá la entrega.');
  await user.click(screen.getByRole('button', { name: 'Marcar como entregado' }));
  await screen.findByRole('heading', { name: 'Canje entregado' });
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0]]);
});

it('sin conexión espera una nueva confirmación después de reconectar', async () => {
  const confirm = vi.fn(() => HttpResponse.json(delivered));
  server.use(
    http.post(apiUrl(`${path}/preview`), () => HttpResponse.json(found)),
    http.post(apiUrl(`${path}/deliver`), confirm),
  );
  const { user } = setup();
  await enterAndSearch(user);
  const button = await screen.findByRole('button', { name: 'Marcar como entregado' });
  act(() => onlineManager.setOnline(false));
  try {
    await user.click(button);
    await screen.findByText('Sin conexión. Volvé a conectarte y confirmá de nuevo.');
    expect(confirm).not.toHaveBeenCalled();
  } finally {
    act(() => onlineManager.setOnline(true));
  }
  await flushSession();
  expect(confirm).not.toHaveBeenCalled();
  await user.click(button);
  await screen.findByRole('heading', { name: 'Canje entregado' });
});

it('rn24 bloquea la caja al perder acceso al comercio', async () => {
  server.use(http.post(apiUrl(`${path}/preview`), () => problem(404, 'not_found')));
  const { user, onAccessLost } = setup();
  await enterAndSearch(user);
  await screen.findByText('La caja ya no está disponible.');
  expect(onAccessLost).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Buscar canje' })).toBeNull();
});
