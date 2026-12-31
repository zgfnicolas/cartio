import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import {
  apiUrl,
  createTab,
  flushSession,
  heldPost,
  renderWithSession,
} from '../../../test/session';
import { buildProfile, serveProfile } from '../../../test/profile';
import { CashierRedemptions } from './cashier-redemptions';
import { CashierScreen } from './cashier-screen';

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

it('rn07 impide indicar la entrega cuando vence el código', async () => {
  server.use(
    http.post(apiUrl(`${path}/preview`), () =>
      HttpResponse.json({
        ...found,
        expiresAt: '2020-01-01T00:00:00.000Z',
      }),
    ),
  );
  const { user } = setup();
  await enterAndSearch(user);
  await screen.findByText('Código vencido. No entregues la recompensa.');
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'Marcar como entregado' }).disabled,
  ).toBe(true);
  expect(screen.queryByText(/Entregá la recompensa y después marcala/)).toBeNull();
});

it('rn07 permite recuperar una entrega incierta después de vencer', async () => {
  let currentTime = Date.now();
  const now = vi.spyOn(Date, 'now').mockImplementation(() => currentTime);
  const keys: Array<string | null> = [];
  server.use(
    http.post(apiUrl(`${path}/preview`), () =>
      HttpResponse.json({
        ...found,
        expiresAt: new Date(currentTime + 3000).toISOString(),
      }),
    ),
    http.post(apiUrl(`${path}/deliver`), ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'));
      return keys.length === 1 ? problem(500, 'internal_error') : HttpResponse.json(delivered);
    }),
  );
  try {
    const { user } = setup();
    await enterAndSearch(user);
    await user.click(await screen.findByRole('button', { name: 'Marcar como entregado' }));
    await screen.findByText('No pudimos comprobar el resultado. Reintentá la entrega.');
    currentTime += 5000;
    await user.click(screen.getByRole('button', { name: 'Comprobar entrega' }));
    await screen.findByRole('heading', { name: 'Canje entregado' });
    expect(keys).toEqual([keys[0], keys[0]]);
  } finally {
    now.mockRestore();
  }
});

it('rechaza un código inválido en la vista previa y permite corregirlo', async () => {
  const handler = vi
    .fn()
    .mockImplementationOnce(() => problem(404, 'redemption_code_invalid'))
    .mockImplementationOnce(() => HttpResponse.json(found));
  server.use(http.post(apiUrl(`${path}/preview`), handler));
  const { user } = setup();
  await enterAndSearch(user);
  await screen.findByText(/Código inválido o vencido/);
  const input = screen.getByLabelText('Código de canje de 6 dígitos');
  expect(input.getAttribute('aria-invalid')).toBe('true');
  await user.click(screen.getByRole('button', { name: 'Corregir el código' }));
  expect(document.activeElement).toBe(input);
  await user.clear(input);
  await user.type(input, '000123');
  await user.click(screen.getByRole('button', { name: 'Buscar canje' }));
  const title = await screen.findByRole('heading', { name: 'Canje encontrado' });
  await waitFor(() => expect(document.activeElement).toBe(title));
  expect(handler).toHaveBeenCalledTimes(2);
});

it('bloquea la edición del código durante la búsqueda', async () => {
  const preview = heldPost(`${path}/preview`, () => HttpResponse.json(found));
  const { user } = setup();
  await enterAndSearch(user);
  try {
    await waitFor(() => expect(preview.handler).toHaveBeenCalledOnce());
    expect(screen.getByLabelText<HTMLInputElement>('Código de canje de 6 dígitos').disabled).toBe(
      true,
    );
    expect(screen.getByRole<HTMLButtonElement>('button', { name: '1' }).disabled).toBe(true);
  } finally {
    preview.release();
  }
  await screen.findByRole('heading', { name: 'Canje encontrado' });
});

it('rn07 muestra la barra compacta de entrega en curso sin Salir ni Ir al panel y la quita al completar (#423)', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  let attempts = 0;
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({
        items: [{ merchantId, name: 'Cafetería', role: 'owner', active: true }],
      }),
    ),
    http.post(apiUrl(`${path}/preview`), () => HttpResponse.json(found)),
    http.post(apiUrl(`${path}/deliver`), () => {
      attempts += 1;
      return attempts === 1 ? problem(500, 'internal_error') : HttpResponse.json(delivered);
    }),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup();
  const { container } = renderWithSession(<CashierScreen merchantId={merchantId} />, tab);
  await user.click(await screen.findByRole('button', { name: /^Entregar canje con código/ }));
  expect(screen.queryByText(/Entrega de canje en curso/)).toBeNull();
  expect(screen.getByRole('link', { name: 'Cambiar de comercio' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Ir al panel' })).toBeTruthy();

  await enterAndSearch(user);
  await screen.findByRole('heading', { name: 'Canje encontrado' });
  await user.click(screen.getByRole('button', { name: 'Marcar como entregado' }));
  await screen.findByText('No pudimos comprobar el resultado. Reintentá la entrega.');
  expect(screen.getByText('Modo caja · Entrega de canje en curso')).toBeTruthy();
  expect(screen.getByText('Cafetería')).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Salir' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Cambiar de comercio' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Ir al panel' })).toBeNull();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Volver' }).disabled).toBe(true);
  await expectNoAxeViolations(container);

  await user.click(screen.getByRole('button', { name: 'Comprobar entrega' }));
  await screen.findByRole('heading', { name: 'Canje entregado' });
  expect(screen.queryByText(/Entrega de canje en curso/)).toBeNull();
  expect(screen.getByRole('link', { name: 'Ir al panel' })).toBeTruthy();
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
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Volver' }).disabled).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Comprobar entrega' }));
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
