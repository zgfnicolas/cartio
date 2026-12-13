import {
  customerRedemptionsListResponseSchema,
  redemptionResponseSchema,
  stampCardsResponseSchema,
} from '@cartio/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { pendingRedemptionsQueryKey } from '@/lib/redemptions/use-redemptions';
import { stampCardsQueryKey } from '@/lib/stamps/use-stamp-cards';

import RedemptionPage, { metadata } from '../../../app/canjes/[redemptionId]/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';
import { RedemptionScreen } from './redemption-screen';

const replaceMock = vi.fn();
const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
}));

const redemptionId = '00000000-0000-4000-8000-000000000001';
const newRedemptionId = '00000000-0000-4000-8000-000000000099';
const merchantId = '00000000-0000-4000-8000-000000000002';
const rewardId = '00000000-0000-4000-8000-000000000003';

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return tab;
}

function makeRedemption(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return redemptionResponseSchema.parse({
    id: redemptionId,
    merchant: { id: merchantId, name: 'Pizzería Sur' },
    reward: { id: rewardId, name: 'Pizza muzzarella chica' },
    stampCost: 8,
    code: '482913',
    status: 'pending',
    createdAt: new Date(now - 30_000).toISOString(),
    expiresAt: new Date(now + 14 * 60_000 + 32_000).toISOString(),
    deliveredAt: null,
    cancelledAt: null,
    ...overrides,
  });
}

beforeEach(() => {
  replaceMock.mockClear();
  pushMock.mockClear();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  vi.useRealTimers();
});

const screenTimeout = { timeout: 15_000 };

describe('RedemptionScreen y /canjes/[redemptionId]', screenTimeout, () => {
  it('rnf09 define metadata privada no indexable y redirige visitantes a /ingresar', async () => {
    expect(metadata.title).toBe('Canje · Cartio');
    expect(metadata.robots).toEqual({ index: false });

    window.history.replaceState({}, '', `/canjes/${redemptionId}`);
    const page = await RedemptionPage({ params: Promise.resolve({ redemptionId }) });
    renderWithSession(page);

    expect(screen.queryByRole('heading', { name: 'Mostrale este código a la caja' })).toBeNull();
    await waitFor(() =>
      expect(replaceMock).toHaveBeenCalledWith(`/ingresar?next=%2Fcanjes%2F${redemptionId}`),
    );
    await flushSession();
  });

  it('rn27 bloquea a administradores y rechaza IDs inválidos sin consultar /me/redemptions/:id', async () => {
    const spy = vi.fn();
    serveProfile(buildProfile({ emailVerified: true, role: 'admin' }));
    server.use(
      http.get(apiUrl('/me/redemptions/:id'), () => {
        spy();
        return HttpResponse.json(makeRedemption());
      }),
    );

    const adminView = renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} />,
      signedInTab(),
    );
    await screen.findByText('Esta pantalla es solo para clientes.');
    expect(spy).not.toHaveBeenCalled();
    await expectNoAxeViolations(adminView.container);
    adminView.unmount();

    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const invalidView = renderWithSession(
      <RedemptionScreen redemptionId="no-es-uuid" />,
      signedInTab(),
    );
    await screen.findByRole('heading', { name: 'No encontramos este canje' });
    expect(spy).not.toHaveBeenCalled();
    await expectNoAxeViolations(invalidView.container);
  });

  it('rn07 rn40 rnf05 muestra código grande, live region silenciosa >60s, pasa a entregado con foco, Cartón nuevo e invalidación de caché', async () => {
    let delivered = false;
    const deliveredAt = '2026-12-04T02:00:00.000Z';
    const pendingPayload = makeRedemption();
    const deliveredPayload = makeRedemption({
      status: 'delivered',
      deliveredAt,
    });

    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () =>
        HttpResponse.json(delivered ? deliveredPayload : pendingPayload),
      ),
      http.get(apiUrl('/me/stamp-cards'), () =>
        HttpResponse.json(
          stampCardsResponseSchema.parse({
            items: [
              {
                merchant: { id: merchantId, name: 'Pizzería Sur', active: true },
                balance: 0,
                nextExpirationAt: null,
                rewards: [
                  {
                    id: rewardId,
                    name: 'Pizza muzzarella chica',
                    stampCost: 8,
                    stampsNeeded: 8,
                  },
                ],
              },
            ],
          }),
        ),
      ),
      http.get(apiUrl('/me/redemptions'), () =>
        HttpResponse.json(
          customerRedemptionsListResponseSchema.parse({
            items: [deliveredPayload],
            nextCursor: null,
          }),
        ),
      ),
    );

    const tab = signedInTab();
    tab.queryClient.setQueryData(pendingRedemptionsQueryKey, {
      items: [pendingPayload],
      nextCursor: null,
    });
    tab.queryClient.setQueryData(stampCardsQueryKey, { items: [] });

    const { container } = renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} pollIntervalMs={60} />,
      tab,
    );

    // 04d-canje-mobile: código en dos grupos de 3 con lectura dígito por dígito y live region silenciosa mientras > 60 s.
    await screen.findByRole('heading', { name: 'Mostrale este código a la caja' });
    const codeNode = screen.getByLabelText('Código de canje: 4 8 2, 9 1 3');
    expect(codeNode.textContent).toBe('482 913');
    expect(container.textContent).toMatch(/Vence en 14:3[0-2]/);
    expect(screen.getByRole('status').textContent).toBe('');
    screen.getByText(
      'Es de un solo uso. La persona de la caja lo ingresa y te entrega la recompensa.',
    );
    screen.getByText('Si lo cancelás o vence, no perdés ningún sello.');

    // Dispara entrega en el servidor de forma determinística después de verificar toda la vista `pending`.
    delivered = true;

    // 04e-canjeado-mobile: banner accesible `role="status"`, foco en `<h1>`, "Cartón nuevo" 0/8 e historial "Canjes" en hora ART (RN-40).
    const deliveredBannerTitle = await screen.findByText('Canje entregado.');
    const statusBanner = deliveredBannerTitle.closest('[role="status"]');
    expect(statusBanner).not.toBeNull();
    expect(statusBanner?.textContent).toContain('Disfrutá tu Pizza muzzarella chica.');
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('heading', { level: 1, name: 'Pizzería Sur' }),
      ),
    );
    await screen.findByRole('heading', { level: 2, name: 'Cartón nuevo' });
    screen.getByText('0/8');
    screen.getByText('Empezás de nuevo con tu próxima visita.');

    const historyList = await screen.findByRole('list', { name: 'Canjes entregados' });
    expect(historyList.textContent).toContain('Pizza muzzarella chica');
    expect(historyList.textContent).toContain('Entregado');
    // 02:00 UTC del 4 dic → 3 dic en Argentina (RN-40).
    expect(historyList.textContent).toContain('3');
    expect(historyList.textContent).toContain('dic');
    expect(historyList.textContent).not.toContain('4 dic');

    await expectNoAxeViolations(container);
  });

  it('rn07 rnf08 anuncia el último minuto, actualiza al vencer, maneja 429 y permite pedir un canje nuevo', async () => {
    let expiredInServer = false;
    let requestCalls = 0;
    const baseMs = Date.now();
    const soonExpiring = makeRedemption({
      expiresAt: new Date(baseMs + 900).toISOString(),
    });
    const expiredPayload = makeRedemption({
      status: 'expired',
      expiresAt: soonExpiring.expiresAt,
    });

    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () => {
        if (!expiredInServer) {
          expiredInServer = true;
          return HttpResponse.json(soonExpiring);
        }
        return HttpResponse.json(expiredPayload);
      }),
      http.post(apiUrl('/me/redemptions'), () => {
        requestCalls += 1;
        if (requestCalls === 1) return problem(429, 'rate_limited');
        return HttpResponse.json(makeRedemption({ id: newRedemptionId, code: '991204' }), {
          status: 201,
        });
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} pollIntervalMs={60_000} />,
      signedInTab(),
    );

    await screen.findByRole('heading', { name: 'Mostrale este código a la caja' });
    // Con <= 60 s restantes anuncia el hito del último minuto sin anunciar cada segundo.
    expect(screen.getByRole('status').textContent).toBe(
      'Falta menos de un minuto para que venza el código de canje.',
    );

    // El temporizador local llega a 00:00, dispara refetch y pasa a "Este código venció" anunciado con `role="status"`.
    const expiredHeading = await screen.findByRole(
      'heading',
      { name: 'Este código venció' },
      { timeout: 4_000 },
    );
    expect(expiredHeading.closest('[role="status"]')).not.toBeNull();
    screen.getByText(/No perdiste ningún sello/i);
    await expectNoAxeViolations(container);

    // RNF-08: 429 rate_limited al pedir nuevo canje muestra el error y permite reintentar luego.
    await user.click(screen.getByRole('button', { name: 'Pedir canje nuevo' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Hiciste demasiados intentos'),
    );
    expect(pushMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Pedir canje nuevo' }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith(`/canjes/${newRedemptionId}`));
  });

  it('rn07 pide confirmación con axe en el diálogo, maneja error 500 y cancela anunciando el estado', async () => {
    let cancelAttempts = 0;
    let cancelled = false;
    const cancelledPayload = makeRedemption({
      status: 'cancelled',
      cancelledAt: new Date().toISOString(),
    });

    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () =>
        HttpResponse.json(cancelled ? cancelledPayload : makeRedemption()),
      ),
      http.post(apiUrl(`/me/redemptions/${redemptionId}/cancel`), () => {
        cancelAttempts += 1;
        if (cancelAttempts === 1) return problem(500, 'internal_error');
        cancelled = true;
        return HttpResponse.json(cancelledPayload);
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} pollIntervalMs={60_000} />,
      signedInTab(),
    );

    await screen.findByRole('heading', { name: 'Mostrale este código a la caja' });
    await expectNoAxeViolations(container);

    // Abre el diálogo (se evalúa axe en document.body por el Portal de Radix) y cancela cerrándolo.
    await user.click(screen.getByRole('button', { name: 'Cancelar canje' }));
    const dialog = await screen.findByRole('dialog');
    within(dialog).getByText('¿Cancelar este canje?');
    await expectNoAxeViolations(document.body);
    await user.click(within(dialog).getByRole('button', { name: 'Seguir con el código' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(cancelAttempts).toBe(0);

    // Reabre, falla con 500 mostrando error dentro del diálogo sin cerrarlo, y luego reintenta con éxito.
    await user.click(screen.getByRole('button', { name: 'Cancelar canje' }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Cancelar canje' }));
    await within(confirmDialog).findByRole('alert');
    expect(screen.getByRole('dialog')).toBeTruthy();

    await user.click(within(confirmDialog).getByRole('button', { name: 'Cancelar canje' }));
    const cancelledHeading = await screen.findByRole('heading', { name: 'Canje cancelado' });
    expect(cancelAttempts).toBe(2);
    expect(cancelledHeading.closest('[role="status"]')).not.toBeNull();
    screen.getByText(/Cancelaste este canje en Pizzería Sur/i);
    await expectNoAxeViolations(container);
  });

  it('rn07 ante 409 redemption_already_delivered al cancelar refresca y muestra el canje entregado con saldo restante', async () => {
    let delivered = false;
    const deliveredPayload = makeRedemption({
      status: 'delivered',
      deliveredAt: '2026-12-12T15:05:00.000Z',
    });

    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () =>
        HttpResponse.json(delivered ? deliveredPayload : makeRedemption()),
      ),
      http.post(apiUrl(`/me/redemptions/${redemptionId}/cancel`), () => {
        delivered = true;
        return problem(409, 'redemption_already_delivered');
      }),
      http.get(apiUrl('/me/stamp-cards'), () =>
        HttpResponse.json(
          stampCardsResponseSchema.parse({
            items: [
              {
                merchant: { id: merchantId, name: 'Pizzería Sur', active: true },
                balance: 2,
                nextExpirationAt: '2027-06-01T15:00:00.000Z',
                rewards: [
                  {
                    id: rewardId,
                    name: 'Pizza muzzarella chica',
                    stampCost: 8,
                    stampsNeeded: 6,
                  },
                ],
              },
            ],
          }),
        ),
      ),
      http.get(apiUrl('/me/redemptions'), () => HttpResponse.json({ items: [], nextCursor: null })),
    );

    const user = userEvent.setup({ delay: null });
    renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} pollIntervalMs={60_000} />,
      signedInTab(),
    );

    await screen.findByRole('heading', { name: 'Mostrale este código a la caja' });
    await user.click(screen.getByRole('button', { name: 'Cancelar canje' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar canje' }));

    await screen.findByText('Canje entregado.');
    expect(screen.queryByRole('dialog')).toBeNull();
    // Con saldo > 0 muestra "Tu cartón" y no el texto de saldo en 0; la lista igual muestra el canje recién entregado.
    await screen.findByRole('heading', { level: 2, name: 'Tu cartón' });
    expect(screen.queryByText('Empezás de nuevo con tu próxima visita.')).toBeNull();
    const list = await screen.findByRole('list', { name: 'Canjes entregados' });
    expect(list.textContent).toContain('Pizza muzzarella chica');
  });

  it('rn08 rn22 rn24 muestra cancelación externa en vivo, bloqueo sin verificar en pending y expired, 500 con reintento y 404', async () => {
    // 1) Sin email verificado (RN-22): ve pending en solo lectura sin botón de cancelar.
    serveProfile(buildProfile({ emailVerified: false, role: 'customer' }));
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () =>
        HttpResponse.json(makeRedemption()),
      ),
    );
    const unverifiedPending = renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} pollIntervalMs={60_000} />,
      signedInTab(),
    );
    await screen.findByLabelText('Código de canje: 4 8 2, 9 1 3');
    screen.getByText('Verificá tu email para poder cancelar este canje.');
    expect(screen.queryByRole('button', { name: 'Cancelar canje' })).toBeNull();
    await expectNoAxeViolations(unverifiedPending.container);
    unverifiedPending.unmount();

    // 2) Sin email verificado en expired (RN-22): oculta "Pedir canje nuevo".
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () =>
        HttpResponse.json(makeRedemption({ status: 'expired' })),
      ),
    );
    const unverifiedExpired = renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} pollIntervalMs={60_000} />,
      signedInTab(),
    );
    await screen.findByRole('heading', { name: 'Este código venció' });
    expect(screen.queryByRole('button', { name: 'Pedir canje nuevo' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Volver a Mis sellos' }).getAttribute('href')).toBe(
      '/mis-sellos',
    );
    unverifiedExpired.unmount();

    // 3) Cancelado por otra regla (RN-08/RN-24) en vivo por polling.
    let cancelledExternally = false;
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () =>
        HttpResponse.json(
          cancelledExternally
            ? makeRedemption({ status: 'cancelled', cancelledAt: '2026-12-12T15:02:00.000Z' })
            : makeRedemption(),
        ),
      ),
    );
    const externalCancel = renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} pollIntervalMs={50} />,
      signedInTab(),
    );
    await screen.findByRole('heading', { name: 'Mostrale este código a la caja' });
    cancelledExternally = true;
    await screen.findByRole('heading', { name: 'Canje cancelado' });
    screen.getByText(/fue cancelado y el código ya no sirve/i);
    await expectNoAxeViolations(externalCancel.container);
    externalCancel.unmount();

    // 4) Error 500 inicial con reintento y 404.
    let loadCalls = 0;
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () => {
        loadCalls += 1;
        if (loadCalls === 1) return problem(500, 'internal_error');
        return problem(404, 'not_found');
      }),
    );
    const user = userEvent.setup({ delay: null });
    const errorView = renderWithSession(
      <RedemptionScreen redemptionId={redemptionId} pollIntervalMs={60_000} />,
      signedInTab(),
    );
    await screen.findByRole('heading', { name: 'No pudimos cargar tu canje' });
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('heading', { name: 'No encontramos este canje' });
    await act(async () => {
      await expectNoAxeViolations(errorView.container);
    });
  });
});
