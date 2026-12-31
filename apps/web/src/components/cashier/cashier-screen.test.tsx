import { checkoutQrRequestSchema } from '@cartio/shared';
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, expect, it, vi } from 'vitest';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import {
  apiUrl,
  createTab,
  flushSession,
  heldPost,
  renderWithSession,
} from '../../../test/session';
import {
  MERCHANT_QR_POLL_MS,
  MERCHANT_QR_REFRESH_MS,
  MERCHANT_QR_TTL_MS,
} from '@/lib/cashier/use-merchant-qr';
import type { QrCameraScannerProps } from '../stamps/qr-camera-scanner';
import { CashierScreen } from './cashier-screen';

const BASE_TIME = Date.UTC(2026, 11, 13, 16, 0, 0);
const expiresAtFromNow = () => new Date(Date.now() + MERCHANT_QR_TTL_MS).toISOString();

afterEach(() => {
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

const merchantId = '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b';
const inactiveId = '7d1e2c3b-4a5f-4e6d-8c7b-9a0f1e2d3c4b';
const visits = `/merchants/${merchantId}/visits`;
const merchantQrPath = `/merchants/${merchantId}/qr`;
const jti1 = '11111111-1111-4111-8111-111111111111';
const jti2 = '22222222-2222-4222-8222-222222222222';
const membershipsPath = '/me/merchant-memberships';
const merchant = { merchantId, name: 'Cafetería Andén', role: 'staff', active: true };
const inactive = { merchantId: inactiveId, name: 'Cafetería Sur', role: 'owner', active: false };
const savedVisit = {
  visitId: merchantId,
  stampId: inactiveId,
  businessDate: '2026-01-05',
  stampExpiresAt: '2026-07-05T12:00:00.000Z',
};

function TestScanner({ onDetect, onCameraError }: QrCameraScannerProps) {
  return (
    <>
      <button
        onClick={() => {
          onDetect('qr-del-cliente');
          onDetect('qr-del-cliente');
        }}
      >
        Leer QR de prueba
      </button>
      <button onClick={() => onCameraError('denied')}>Simular cámara denegada</button>
    </>
  );
}

function setup(selectedId?: string, emailVerified = true) {
  serveProfile(buildProfile({ emailVerified }));
  const memberships = vi.fn(() => HttpResponse.json({ items: [merchant, inactive] }));
  server.use(http.get(apiUrl(membershipsPath), memberships));
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup();
  const view = renderWithSession(
    <CashierScreen {...(selectedId ? { merchantId: selectedId } : {})} Scanner={TestScanner} />,
    tab,
  );
  return { memberships, user, ...view };
}

it('rn24 enlaza solo comercios activos con rol Dueño/Empleado, badge Activo y botón Abrir caja sin duplicar banda negra (#423)', async () => {
  const ownerMerchantId = '22222222-2222-4222-8222-222222222222';
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl(membershipsPath), () =>
      HttpResponse.json({
        items: [
          merchant,
          { merchantId: ownerMerchantId, name: 'Panadería Sol', role: 'owner', active: true },
          inactive,
        ],
      }),
    ),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const { container } = renderWithSession(<CashierScreen Scanner={TestScanner} />, tab);
  const heading = await screen.findByRole('heading', { level: 1, name: 'Modo caja' });
  expect(heading).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Salir' })).toBeNull();
  expect(screen.queryByText(/Entrega de canje en curso/)).toBeNull();

  const staffCard = screen.getByRole('link', { name: merchant.name }).closest('li')!;
  expect(within(staffCard).getByText('Empleado')).toBeTruthy();
  expect(within(staffCard).getByText('Activo')).toBeTruthy();
  expect(
    within(staffCard)
      .getByRole('link', { name: `Abrir caja de ${merchant.name}` })
      .getAttribute('href'),
  ).toBe(`/caja/${merchantId}`);

  const ownerCard = screen.getByRole('link', { name: 'Panadería Sol' }).closest('li')!;
  expect(within(ownerCard).getByText('Dueño')).toBeTruthy();
  expect(within(ownerCard).getByText('Activo')).toBeTruthy();
  expect(screen.getByText('Comercio desactivado')).toBeTruthy();
  expect(screen.queryByRole('link', { name: inactive.name })).toBeNull();
  await expectNoAxeViolations(container);
});

it('muestra cabecera operativa y 3 tarjetas táctiles para empleado sin Ir al panel (#423)', async () => {
  const { container } = setup(merchantId);
  await screen.findByRole('heading', { name: '¿Qué querés hacer?' });
  expect(screen.queryByRole('link', { name: 'Salir' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Ir al panel' })).toBeNull();
  expect(screen.queryByText(/Entrega de canje en curso/)).toBeNull();
  expect(screen.getByText(merchant.name)).toBeTruthy();
  expect(screen.getByText(`En caja · ${buildProfile().name}`)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Cambiar de comercio' }).getAttribute('href')).toBe(
    '/caja',
  );
  const charge = screen.getByRole('button', { name: /^Cobrar con sello/ });
  const scan = screen.getByRole('button', { name: /^Escanear QR del cliente/ });
  const redeem = screen.getByRole('button', { name: /^Entregar canje con código/ });
  expect(charge.classList).toContain('bg-orange');
  expect(scan.classList).toContain('bg-paper');
  expect(redeem.classList).toContain('bg-paper');
  // WCAG 2.5.3: el nombre accesible es el texto visible, así que incluye la descripción.
  for (const btn of [charge, scan, redeem]) {
    expect(btn.getAttribute('aria-label')).toBeNull();
  }
  expect(charge.textContent).toContain('QR rotativo');
  await expectNoAxeViolations(container);
});

it('muestra Ir al panel en mostrador activo cuando el usuario es dueño (#423)', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl(membershipsPath), () =>
      HttpResponse.json({
        items: [{ merchantId, name: 'Cafetería Andén', role: 'owner', active: true }],
      }),
    ),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(<CashierScreen merchantId={merchantId} Scanner={TestScanner} />, tab);
  expect((await screen.findByRole('link', { name: 'Ir al panel' })).getAttribute('href')).toBe(
    `/panel/${merchantId}`,
  );
});

it('rn24 bloquea el escaneo al entrar directamente en un comercio desactivado', async () => {
  setup(inactiveId);
  expect(await screen.findByText('Este comercio está desactivado.')).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Escanear QR del cliente/ })).toBeNull();
});

it('rn22 pide verificar el email sin consultar ni abrir la cámara', async () => {
  const { memberships } = setup(merchantId, false);
  expect(await screen.findByText('Verificá tu email para usar el Modo caja.')).toBeTruthy();
  expect(memberships).not.toHaveBeenCalled();
});

it('rn01 previsualiza una sola vez, muestra el nombre de pila y confirma con idempotencia', async () => {
  const preview = vi.fn(async ({ request }: { request: Request }) => {
    expect(request.headers.get('Authorization')).toBe('Bearer token-operador');
    expect(checkoutQrRequestSchema.parse(await request.json())).toEqual({
      token: 'qr-del-cliente',
    });
    return HttpResponse.json({ firstName: 'Ana' });
  });
  const confirm = vi.fn(async ({ request }: { request: Request }) => {
    expect(request.headers.get('Idempotency-Key')).toBeTruthy();
    expect(checkoutQrRequestSchema.parse(await request.json())).toEqual({
      token: 'qr-del-cliente',
    });
    return HttpResponse.json(savedVisit, { status: 201 });
  });
  server.use(http.post(apiUrl(`${visits}/preview`), preview), http.post(apiUrl(visits), confirm));
  const { user, container } = setup(merchantId);
  await user.click(await screen.findByRole('button', { name: /^Escanear QR del cliente/ }));
  await user.click(screen.getByRole('button', { name: 'Leer QR de prueba' }));
  expect(await screen.findByRole('heading', { name: 'Ana' })).toBeTruthy();
  expect(container.querySelector('[data-slot="avatar-initial"]')?.textContent).toBe('A');
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Confirmá la visita' }));
  expect(preview).toHaveBeenCalledTimes(1);
  expect(confirm).not.toHaveBeenCalled();
  await expectNoAxeViolations(container);
  await user.click(screen.getByRole('button', { name: 'Confirmar visita' }));
  expect(await screen.findByRole('heading', { name: 'Sello sumado a Ana' })).toBeTruthy();
  expect(container.querySelector('time')?.getAttribute('datetime')).toBe(savedVisit.businessDate);
  expect(screen.getByText(/Registrado por/).textContent).toContain(buildProfile().name);
  expect(confirm).toHaveBeenCalledTimes(1);
});

it.each([
  [409, 'already_visited_today', 'Este cliente ya sumó el sello de hoy'],
  [400, 'invalid_qr', 'Ese QR ya no sirve'],
  [403, 'member_cannot_earn', 'No se puede sumar este sello'],
] as const)('muestra el mensaje de caja para %s %s', async (status, code, title) => {
  server.use(http.post(apiUrl(`${visits}/preview`), () => problem(status, code)));
  const { user } = setup(merchantId);
  await user.click(await screen.findByRole('button', { name: /^Escanear QR del cliente/ }));
  await user.click(screen.getByRole('button', { name: 'Leer QR de prueba' }));
  expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
});

it.each([
  ['error del servidor', () => problem(500, 'internal_error')],
  ['respuesta exitosa inválida', () => HttpResponse.json({}, { status: 201 })],
] as const)('conserva la clave ante un %s', async (_scenario, fail) => {
  const keys: Array<string | null> = [];
  server.use(
    http.post(apiUrl(`${visits}/preview`), () => HttpResponse.json({ firstName: 'Ana' })),
    http.post(apiUrl(visits), ({ request }) => {
      keys.push(request.headers.get('Idempotency-Key'));
      return keys.length === 1 ? fail() : HttpResponse.json(savedVisit, { status: 201 });
    }),
  );
  const { user } = setup(merchantId);
  await user.click(await screen.findByRole('button', { name: /^Escanear QR del cliente/ }));
  await user.click(screen.getByRole('button', { name: 'Leer QR de prueba' }));
  await user.click(await screen.findByRole('button', { name: 'Confirmar visita' }));
  await screen.findByText('No pudimos comprobar el resultado. Reintentá la confirmación.');
  await user.click(screen.getByRole('button', { name: 'Confirmar visita' }));
  await screen.findByRole('heading', { name: 'Sello sumado a Ana' });
  expect(keys[0]).toBeTruthy();
  expect(keys).toEqual([keys[0], keys[0]]);
});

it('mantiene la confirmación en curso si fallan los refrescos de perfil y membresías', async () => {
  server.use(http.post(apiUrl(`${visits}/preview`), () => HttpResponse.json({ firstName: 'Ana' })));
  const confirm = heldPost(visits, () => HttpResponse.json(savedVisit, { status: 201 }));
  const { user, tab } = setup(merchantId);
  await user.click(await screen.findByRole('button', { name: /^Escanear QR del cliente/ }));
  await user.click(screen.getByRole('button', { name: 'Leer QR de prueba' }));
  await user.click(await screen.findByRole('button', { name: 'Confirmar visita' }));
  await waitFor(() => expect(confirm.handler).toHaveBeenCalledOnce());

  const unavailable = () => problem(500, 'internal_error');
  server.use(http.get(apiUrl('/me'), unavailable), http.get(apiUrl(membershipsPath), unavailable));
  try {
    await act(() => tab.queryClient.refetchQueries({ queryKey: ['me'] }));
    expect(tab.queryClient.getQueryState(['me'])?.status).toBe('error');
    expect(tab.queryClient.getQueryState(['me', 'merchant-memberships'])?.status).toBe('error');
    expect(screen.getByRole('heading', { name: 'Confirmá la visita' })).toBeTruthy();
  } finally {
    confirm.release();
  }
  expect(await screen.findByRole('heading', { name: 'Sello sumado a Ana' })).toBeTruthy();
});

it.each([
  ['membresía revocada', [inactive], 'No tenés acceso a este comercio.'],
  ['comercio desactivado', [{ ...merchant, active: false }], 'Este comercio está desactivado.'],
] as const)('rn21 y rn24 bloquea caja al confirmar si hay %s', async (_scenario, items, notice) => {
  server.use(
    http.post(apiUrl(`${visits}/preview`), () => HttpResponse.json({ firstName: 'Ana' })),
    http.post(apiUrl(visits), () => problem(404, 'not_found')),
  );
  const { user } = setup(merchantId);
  await user.click(await screen.findByRole('button', { name: /^Escanear QR del cliente/ }));
  await user.click(screen.getByRole('button', { name: 'Leer QR de prueba' }));
  const confirm = await screen.findByRole('button', { name: 'Confirmar visita' });
  const updatedMemberships = vi.fn(() => HttpResponse.json({ items }));
  server.use(http.get(apiUrl(membershipsPath), updatedMemberships));
  await user.click(confirm);
  expect(await screen.findByText(notice)).toBeTruthy();
  expect(updatedMemberships).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: /^Escanear QR del cliente/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Escanear otra vez' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Confirmar visita' })).toBeNull();
});

it('no encola una confirmación sin conexión y vuelve a pedir confirmación al reconectar', async () => {
  const confirm = vi.fn(() => HttpResponse.json(savedVisit, { status: 201 }));
  server.use(
    http.post(apiUrl(`${visits}/preview`), () => HttpResponse.json({ firstName: 'Ana' })),
    http.post(apiUrl(visits), confirm),
  );
  const { user, tab } = setup(merchantId);
  await user.click(await screen.findByRole('button', { name: /^Escanear QR del cliente/ }));
  await user.click(screen.getByRole('button', { name: 'Leer QR de prueba' }));
  const confirmButton = await screen.findByRole('button', { name: 'Confirmar visita' });
  act(() => onlineManager.setOnline(false));
  try {
    await user.click(confirmButton);
    await screen.findByText('Sin conexión. Volvé a conectarte y confirmá de nuevo.');
    expect(tab.queryClient.isMutating()).toBe(0);
    expect(confirm).not.toHaveBeenCalled();
  } finally {
    act(() => onlineManager.setOnline(true));
  }
  await flushSession();
  expect(confirm).not.toHaveBeenCalled();
  await user.click(confirmButton);
  expect(await screen.findByRole('heading', { name: 'Sello sumado a Ana' })).toBeTruthy();
  expect(confirm).toHaveBeenCalledOnce();
});

it('permite volver al inicio cuando se deniega el permiso de cámara', async () => {
  const { user } = setup(merchantId);
  await user.click(await screen.findByRole('button', { name: /^Escanear QR del cliente/ }));
  await user.click(screen.getByRole('button', { name: 'Simular cámara denegada' }));
  await screen.findByRole('heading', { name: 'No pudimos abrir la cámara' });
  await user.click(screen.getByRole('button', { name: 'Volver al inicio' }));
  expect(screen.getByRole('button', { name: /^Escanear QR del cliente/ })).toBeTruthy();
});

it('no emite el QR del comercio hasta tocar "Cobrar con sello"', async () => {
  const issueQr = vi.fn(() =>
    HttpResponse.json(
      { token: 'qr-comercio', jti: jti1, expiresAt: expiresAtFromNow() },
      { status: 201 },
    ),
  );
  server.use(http.post(apiUrl(merchantQrPath), issueQr));
  setup(merchantId);
  expect(await screen.findByRole('button', { name: /^Cobrar con sello/ })).toBeTruthy();
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
  expect(issueQr).not.toHaveBeenCalled();
});

it('rn03 muestra el QR del comercio, cuenta regresiva, renueva a los 30 s y pasa axe', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(BASE_TIME);
  let issued = 0;
  server.use(
    http.post(apiUrl(merchantQrPath), () => {
      issued += 1;
      return HttpResponse.json(
        {
          token: `qr-comercio-${issued}`,
          jti: issued === 1 ? jti1 : jti2,
          expiresAt: expiresAtFromNow(),
        },
        { status: 201 },
      );
    }),
    http.get(apiUrl(`${merchantQrPath}/:jti`), () => HttpResponse.json({ status: 'pending' })),
  );
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(http.get(apiUrl(membershipsPath), () => HttpResponse.json({ items: [merchant] })));
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const { container } = renderWithSession(<CashierScreen merchantId={merchantId} />, tab);

  await user.click(await screen.findByRole('button', { name: /^Cobrar con sello/ }));
  const heading = await screen.findByRole('heading', { name: 'Que el cliente escanee este QR' });
  expect(document.activeElement).toBe(heading);
  const firstSvg = await screen.findByLabelText('QR del comercio, de un solo uso');
  const firstMarkup = firstSvg.outerHTML;
  expect(container.textContent).not.toContain('qr-comercio-1');
  expect(screen.getByText('0:30')).toBeTruthy();
  expect(screen.getByText('Esperando el escaneo…')).toBeTruthy();

  await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_REFRESH_MS));
  await waitFor(() => expect(issued).toBe(2));
  expect(screen.getByRole('status').textContent).toBe('QR renovado');
  expect(screen.getByLabelText('QR del comercio, de un solo uso').outerHTML).not.toBe(firstMarkup);
  expect(screen.getByText('0:30')).toBeTruthy();

  vi.useRealTimers();
  await expectNoAxeViolations(container);
});

it('rn01 y rn03 pasa a "Sello sumado" cuando el cliente escanea, detiene el polling y permite seguir', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(BASE_TIME);
  let polls = 0;
  server.use(
    http.post(apiUrl(merchantQrPath), () =>
      HttpResponse.json(
        { token: 'qr-comercio-1', jti: jti1, expiresAt: expiresAtFromNow() },
        { status: 201 },
      ),
    ),
    http.get(apiUrl(`${merchantQrPath}/:jti`), () => {
      polls += 1;
      if (polls >= 2) {
        return HttpResponse.json({ status: 'used', firstName: 'Ana' });
      }
      return HttpResponse.json({ status: 'pending' });
    }),
  );
  serveProfile(buildProfile({ name: 'Bruno Díaz', emailVerified: true }));
  server.use(http.get(apiUrl(membershipsPath), () => HttpResponse.json({ items: [merchant] })));
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const { container } = renderWithSession(<CashierScreen merchantId={merchantId} />, tab);

  await user.click(await screen.findByRole('button', { name: /^Cobrar con sello/ }));
  await screen.findByLabelText('QR del comercio, de un solo uso');

  await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_POLL_MS));
  expect(await screen.findByRole('heading', { name: 'Sello sumado a Ana' })).toBeTruthy();
  expect(screen.getByText('Registrado por Bruno Díaz')).toBeTruthy();

  const pollsAtUsed = polls;
  await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_POLL_MS * 3));
  expect(polls).toBe(pollsAtUsed);

  await user.click(screen.getByRole('button', { name: 'Listo, siguiente cliente' }));
  expect(screen.getByRole('button', { name: /^Cobrar con sello/ })).toBeTruthy();

  vi.useRealTimers();
  await expectNoAxeViolations(container);
});

it('permite cancelar "Cobrar con sello" y detiene el polling', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(BASE_TIME);
  let polls = 0;
  server.use(
    http.post(apiUrl(merchantQrPath), () =>
      HttpResponse.json(
        { token: 'qr-comercio-1', jti: jti1, expiresAt: expiresAtFromNow() },
        { status: 201 },
      ),
    ),
    http.get(apiUrl(`${merchantQrPath}/:jti`), () => {
      polls += 1;
      return HttpResponse.json({ status: 'pending' });
    }),
  );
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(http.get(apiUrl(membershipsPath), () => HttpResponse.json({ items: [merchant] })));
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderWithSession(<CashierScreen merchantId={merchantId} />, tab);

  await user.click(await screen.findByRole('button', { name: /^Cobrar con sello/ }));
  await screen.findByLabelText('QR del comercio, de un solo uso');
  await user.click(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByRole('button', { name: /^Cobrar con sello/ })).toBeTruthy();

  const pollsAtCancel = polls;
  await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_POLL_MS * 3));
  expect(polls).toBe(pollsAtCancel);
});

it('rn03 maneja error 503 al emitir y estado expired ocultando el QR hasta regenerar', async () => {
  let issued = 0;
  server.use(
    http.post(apiUrl(merchantQrPath), () => {
      issued += 1;
      if (issued === 1) return problem(503, 'checkout_unavailable');
      return HttpResponse.json(
        {
          token: `qr-${issued}`,
          jti: issued === 2 ? jti1 : jti2,
          expiresAt: expiresAtFromNow(),
        },
        { status: 201 },
      );
    }),
    http.get(apiUrl(`${merchantQrPath}/:jti`), ({ params }) =>
      HttpResponse.json({ status: params.jti === jti1 ? 'expired' : 'pending' }),
    ),
  );
  const { user } = setup(merchantId);
  await user.click(await screen.findByRole('button', { name: /^Cobrar con sello/ }));
  expect(await screen.findByText('No pudimos generar el QR')).toBeTruthy();
  expect(screen.getByText('El servicio de QR no está disponible')).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('El QR venció')).toBeTruthy();
  expect(screen.queryByLabelText('QR del comercio, de un solo uso')).toBeNull();

  await user.click(screen.getByRole('button', { name: 'Generar QR nuevo' }));
  expect(await screen.findByLabelText('QR del comercio, de un solo uso')).toBeTruthy();
});

it('rn03 ante fallo de renovación a los 30 s avisa y a los 60 s oculta el QR vencido hasta regenerar', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(BASE_TIME);
  let issued = 0;
  let failRenewal = true;
  server.use(
    http.post(apiUrl(merchantQrPath), () => {
      issued += 1;
      if (issued >= 2 && failRenewal) return problem(503, 'checkout_unavailable');
      return HttpResponse.json(
        {
          token: `qr-${issued}`,
          jti: issued === 1 ? jti1 : jti2,
          expiresAt: expiresAtFromNow(),
        },
        { status: 201 },
      );
    }),
    http.get(apiUrl(`${merchantQrPath}/:jti`), () => HttpResponse.json({ status: 'pending' })),
  );
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(http.get(apiUrl(membershipsPath), () => HttpResponse.json({ items: [merchant] })));
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  renderWithSession(<CashierScreen merchantId={merchantId} />, tab);

  await user.click(await screen.findByRole('button', { name: /^Cobrar con sello/ }));
  await screen.findByLabelText('QR del comercio, de un solo uso');

  await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_REFRESH_MS));
  expect(await screen.findByText('El servicio de QR no está disponible')).toBeTruthy();
  expect(screen.getByLabelText('QR del comercio, de un solo uso')).toBeTruthy();
  expect(screen.getByText(/Esperando renovación/)).toBeTruthy();

  await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_TTL_MS - MERCHANT_QR_REFRESH_MS + 100));
  expect(await screen.findByText('El QR venció')).toBeTruthy();
  expect(screen.queryByLabelText('QR del comercio, de un solo uso')).toBeNull();
  expect(
    screen.getByText(
      'Por seguridad, el código vence al minuto. Generá uno nuevo para mostrarle al cliente.',
    ),
  ).toBeTruthy();

  failRenewal = false;
  await user.click(screen.getByRole('button', { name: 'Generar QR nuevo' }));
  expect(await screen.findByLabelText('QR del comercio, de un solo uso')).toBeTruthy();
});

it('muestra aviso sin conexión al emitir y aviso si falla el polling con QR activo', async () => {
  const { user } = setup(merchantId);
  const chargeButton = await screen.findByRole('button', { name: /^Cobrar con sello/ });
  act(() => onlineManager.setOnline(false));
  await user.click(chargeButton);
  expect(
    await screen.findByText('Sin conexión. Revisá tu internet: el QR aparece cuando vuelva.'),
  ).toBeTruthy();

  await user.click(screen.getByRole('button', { name: 'Cancelar' }));
  act(() => onlineManager.setOnline(true));
  server.use(
    http.post(apiUrl(merchantQrPath), () =>
      HttpResponse.json(
        { token: 'qr-ok', jti: jti1, expiresAt: expiresAtFromNow() },
        { status: 201 },
      ),
    ),
    http.get(apiUrl(`${merchantQrPath}/:jti`), () => problem(500, 'internal_error')),
  );
  await user.click(screen.getByRole('button', { name: /^Cobrar con sello/ }));
  expect(await screen.findByLabelText('QR del comercio, de un solo uso')).toBeTruthy();
  expect(
    await screen.findByText('No pudimos comprobar si ya escanearon. Seguimos intentando…'),
  ).toBeTruthy();
});

it('rn21 y rn24 bloquea la caja si pierde acceso al emitir o durante el polling', async () => {
  server.use(http.post(apiUrl(merchantQrPath), () => problem(404, 'not_found')));
  const first = setup(merchantId);
  const chargeButton = await screen.findByRole('button', { name: /^Cobrar con sello/ });
  const updatedMemberships = vi.fn(() => HttpResponse.json({ items: [inactive] }));
  server.use(http.get(apiUrl(membershipsPath), updatedMemberships));
  await first.user.click(chargeButton);
  expect(await screen.findByText('No tenés acceso a este comercio.')).toBeTruthy();
  expect(updatedMemberships).toHaveBeenCalledOnce();
  first.unmount();

  server.use(
    http.post(apiUrl(merchantQrPath), () =>
      HttpResponse.json(
        { token: 'qr-ok', jti: jti1, expiresAt: expiresAtFromNow() },
        { status: 201 },
      ),
    ),
    http.get(apiUrl(`${merchantQrPath}/:jti`), () => problem(403, 'forbidden')),
  );
  const second = setup(merchantId);
  const secondCharge = await screen.findByRole('button', { name: /^Cobrar con sello/ });
  const secondMemberships = vi.fn(() => HttpResponse.json({ items: [inactive] }));
  server.use(http.get(apiUrl(membershipsPath), secondMemberships));
  await second.user.click(secondCharge);
  expect(await screen.findByText('No tenés acceso a este comercio.')).toBeTruthy();
  expect(secondMemberships).toHaveBeenCalledOnce();
});
