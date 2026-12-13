import { checkoutQrRequestSchema } from '@cartio/shared';
import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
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
import type { QrCameraScannerProps } from '../stamps/qr-camera-scanner';
import { CashierScreen } from './cashier-screen';

const merchantId = '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b';
const inactiveId = '7d1e2c3b-4a5f-4e6d-8c7b-9a0f1e2d3c4b';
const visits = `/merchants/${merchantId}/visits`;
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

it('rn24 enlaza solo comercios activos y mantiene visible el aviso de uno desactivado', async () => {
  setup();
  const link = await screen.findByRole('link', { name: merchant.name });
  expect(link.getAttribute('href')).toBe(`/caja/${merchantId}`);
  expect(screen.getByText('Comercio desactivado')).toBeTruthy();
  expect(screen.queryByRole('link', { name: inactive.name })).toBeNull();
});

it('rn24 bloquea el escaneo al entrar directamente en un comercio desactivado', async () => {
  setup(inactiveId);
  expect(await screen.findByText('Este comercio está desactivado.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Escanear QR del cliente' })).toBeNull();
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
  await user.click(await screen.findByRole('button', { name: 'Escanear QR del cliente' }));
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
  await user.click(await screen.findByRole('button', { name: 'Escanear QR del cliente' }));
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
  await user.click(await screen.findByRole('button', { name: 'Escanear QR del cliente' }));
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
  await user.click(await screen.findByRole('button', { name: 'Escanear QR del cliente' }));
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
  await user.click(await screen.findByRole('button', { name: 'Escanear QR del cliente' }));
  await user.click(screen.getByRole('button', { name: 'Leer QR de prueba' }));
  const confirm = await screen.findByRole('button', { name: 'Confirmar visita' });
  const updatedMemberships = vi.fn(() => HttpResponse.json({ items }));
  server.use(http.get(apiUrl(membershipsPath), updatedMemberships));
  await user.click(confirm);
  expect(await screen.findByText(notice)).toBeTruthy();
  expect(updatedMemberships).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Escanear QR del cliente' })).toBeNull();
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
  await user.click(await screen.findByRole('button', { name: 'Escanear QR del cliente' }));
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
  await user.click(await screen.findByRole('button', { name: 'Escanear QR del cliente' }));
  await user.click(screen.getByRole('button', { name: 'Simular cámara denegada' }));
  await screen.findByRole('heading', { name: 'No pudimos abrir la cámara' });
  await user.click(screen.getByRole('button', { name: 'Volver al inicio' }));
  expect(screen.getByRole('button', { name: 'Escanear QR del cliente' })).toBeTruthy();
});
