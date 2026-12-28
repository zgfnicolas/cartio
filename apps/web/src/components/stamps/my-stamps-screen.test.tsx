import {
  customerVisitHistoryResponseSchema,
  redemptionResponseSchema,
  stampCardsResponseSchema,
} from '@cartio/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MyStampsPage, { metadata } from '../../../app/mis-sellos/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';
import { MyStampsScreen } from './my-stamps-screen';

const replaceMock = vi.fn();
const pushMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
}));

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return tab;
}

beforeEach(() => {
  replaceMock.mockClear();
  pushMock.mockClear();
  server.use(
    http.get(apiUrl('/me/redemptions'), () => HttpResponse.json({ items: [], nextCursor: null })),
  );
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  localStorage.clear();
});

const screenTimeout = { timeout: 15_000 };

describe('MyStampsScreen y /mis-sellos', screenTimeout, () => {
  it('rnf09 define metadata privada no indexable para /mis-sellos', () => {
    expect(metadata.title).toBe('Mis sellos · Cartio');
    expect(metadata.robots).toEqual({ index: false });
  });

  it('rnf09 sin sesión redirige a /ingresar con next=/mis-sellos sin renderizar la pantalla', async () => {
    window.history.replaceState({}, '', '/mis-sellos');
    renderWithSession(<MyStampsPage />);

    expect(screen.queryByRole('heading', { name: 'Mis sellos' })).toBeNull();
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/ingresar?next=%2Fmis-sellos'));
    await flushSession();
  });

  it('rnf05 muestra esqueletos accesibles al cargar /me, cartones e historial y permite reintentar /me', async () => {
    const profileDeferred = Promise.withResolvers<Response>();
    const cardsDeferred = Promise.withResolvers<Response>();
    const historyDeferred = Promise.withResolvers<Response>();
    let profileCalls = 0;

    server.use(
      http.get(apiUrl('/me'), () => {
        profileCalls += 1;
        if (profileCalls === 1) return profileDeferred.promise;
        return HttpResponse.json(buildProfile({ emailVerified: true, role: 'customer' }));
      }),
      http.get(apiUrl('/me/stamp-cards'), () => cardsDeferred.promise),
      http.get(apiUrl('/me/visits'), () => historyDeferred.promise),
    );

    const { container } = renderWithSession(<MyStampsScreen />, signedInTab());

    // Esqueleto de perfil.
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    await expectNoAxeViolations(container);

    // Error de perfil con mensaje traducido + reintento.
    profileDeferred.resolve(problem(500, 'internal_error'));
    const alert = await screen.findByRole('alert');
    within(alert).getByRole('heading', { level: 2, name: 'No pudimos cargar tu perfil' });
    within(alert).getByText('Algo salió mal de nuestro lado. Probá de nuevo en un momento');
    await expectNoAxeViolations(container);

    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    // Esqueleto de cartones.
    await screen.findByText('Cargando tus cartones…');
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    await expectNoAxeViolations(container);

    cardsDeferred.resolve(HttpResponse.json({ items: [] }));
    await screen.findByRole('heading', { level: 2, name: 'Tu primer sello te espera' });

    // Esqueleto de historial al cambiar de pestaña.
    await user.click(screen.getByRole('tab', { name: 'Historial' }));
    await screen.findByText('Cargando tu historial de visitas…');
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    await expectNoAxeViolations(container);

    historyDeferred.resolve(HttpResponse.json({ items: [], nextCursor: null }));
    await screen.findByRole('heading', { level: 2, name: 'Todavía no tenés visitas' });
  });

  it('rn22 permite a un cliente con email sin verificar ver sus cartones en solo lectura sin habilitar Canjear', async () => {
    serveProfile(buildProfile({ emailVerified: false, role: 'customer' }));
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () =>
        HttpResponse.json(
          stampCardsResponseSchema.parse({
            items: [
              {
                merchant: {
                  id: '00000000-0000-4000-8000-000000000002',
                  name: 'Cafetería Andén',
                  active: true,
                },
                balance: 8,
                nextExpirationAt: '2027-06-02T15:00:00.000Z',
                rewards: [
                  {
                    id: '00000000-0000-4000-8000-000000000012',
                    name: 'Café con leche',
                    stampCost: 8,
                    stampsNeeded: 0,
                  },
                ],
              },
            ],
          }),
        ),
      ),
    );

    renderWithSession(<MyStampsScreen />, signedInTab());

    await screen.findByRole('heading', { level: 2, name: 'Cafetería Andén' });
    screen.getByText('8/8');
    screen.getByText('Verificá tu email para canjear recompensas.');
    expect(screen.queryByRole('button', { name: /Canjear/i })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Sumar sello' })[0]?.className).toContain(
      'bg-orange',
    );
  });

  it('rn27 bloquea a administradores sin consultar /me/stamp-cards, /me/visits ni /me/redemptions', async () => {
    const cardsSpy = vi.fn();
    const visitsSpy = vi.fn();
    const redemptionsSpy = vi.fn();
    serveProfile(buildProfile({ emailVerified: true, role: 'admin' }));
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () => {
        cardsSpy();
        return HttpResponse.json({ items: [] });
      }),
      http.get(apiUrl('/me/visits'), () => {
        visitsSpy();
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
      http.get(apiUrl('/me/redemptions'), () => {
        redemptionsSpy();
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );

    const { container } = renderWithSession(<MyStampsScreen />, signedInTab());

    await screen.findByText('Esta pantalla es solo para clientes.');
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(cardsSpy).not.toHaveBeenCalled();
    expect(visitsSpy).not.toHaveBeenCalled();
    expect(redemptionsSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Sumar sello' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn06 rn24 rn26 rn40 rnf05 muestra cartones ordenados (listo, en progreso, saldo 0 y desactivado) con axe', async () => {
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () =>
        HttpResponse.json(
          stampCardsResponseSchema.parse({
            items: [
              {
                merchant: {
                  id: '00000000-0000-4000-8000-000000000001',
                  name: 'Bar Desactivado',
                  active: false,
                },
                balance: 6,
                nextExpirationAt: '2027-05-01T15:00:00.000Z',
                rewards: [
                  {
                    id: '00000000-0000-4000-8000-000000000011',
                    name: 'Pinta artesanal',
                    stampCost: 6,
                    stampsNeeded: 0,
                  },
                ],
              },
              {
                merchant: {
                  id: '00000000-0000-4000-8000-000000000004',
                  name: 'Heladería Saldo Cero',
                  active: true,
                },
                balance: 0,
                nextExpirationAt: null,
                rewards: [
                  {
                    id: '00000000-0000-4000-8000-000000000015',
                    name: 'Cucurucho',
                    stampCost: 5,
                    stampsNeeded: 5,
                  },
                ],
              },
              {
                merchant: {
                  id: '00000000-0000-4000-8000-000000000002',
                  name: 'Cafetería Andén',
                  active: true,
                },
                balance: 5,
                nextExpirationAt: '2027-03-12T01:30:00.000Z',
                rewards: [
                  {
                    id: '00000000-0000-4000-8000-000000000012',
                    name: 'Café con leche',
                    stampCost: 8,
                    stampsNeeded: 3,
                  },
                  {
                    id: '00000000-0000-4000-8000-000000000013',
                    name: 'Medialunas x3',
                    stampCost: 10,
                    stampsNeeded: 5,
                  },
                ],
              },
              {
                merchant: {
                  id: '00000000-0000-4000-8000-000000000003',
                  name: 'Pizzería Sur',
                  active: true,
                },
                balance: 8,
                nextExpirationAt: '2027-07-10T15:00:00.000Z',
                rewards: [
                  {
                    id: '00000000-0000-4000-8000-000000000014',
                    name: 'Pizza muzzarella',
                    stampCost: 8,
                    stampsNeeded: 0,
                  },
                ],
              },
            ],
          }),
        ),
      ),
    );

    const { container } = renderWithSession(<MyStampsScreen />, signedInTab());

    const list = await screen.findByRole('list', { name: 'Cartones por comercio' });
    const cards = within(list).getAllByRole('article');
    expect(
      cards.map((card) => within(card).getByRole('heading', { level: 2 }).textContent),
    ).toEqual(['Pizzería Sur', 'Cafetería Andén', 'Heladería Saldo Cero', 'Bar Desactivado']);

    expect(screen.getByRole('tab', { name: 'Cartones (4)' }).getAttribute('aria-selected')).toBe(
      'true',
    );
    const summaryLabels = ['Cartones', 'Sellos vigentes', 'Listas'].map((label) => {
      const term = screen.getByText(label, { selector: 'dt' });
      return [term.textContent, term.nextElementSibling?.textContent];
    });
    expect(summaryLabels).toEqual([
      ['Cartones', '4'],
      ['Sellos vigentes', '19'],
      ['Listas', '1'],
    ]);
    within(cards[0]!).getByText('Recompensa lista');
    within(cards[0]!).getByText('8/8');
    within(cards[1]!).getByText('5/8');
    within(cards[1]!).getByText('Te faltan 3 sellos');
    within(cards[1]!).getByText('Te faltan 5 sellos');
    expect(cards[1]!.textContent).toContain('El sello más próximo vence el 11');
    expect(cards[1]!.textContent).not.toContain('12 mar');
    within(cards[2]!).getByText('0/5');
    within(cards[2]!).getByText('No tenés sellos vigentes en este comercio.');
    within(cards[3]!).getByText('Desactivado');
    within(cards[3]!).getByText('6/6');
    within(cards[3]!).getByText('Comercio desactivado.');

    await expectNoAxeViolations(container);
  });

  it('rnf05 muestra error traducido con reintento y estado vacío con enlaces accesibles en Cartones', async () => {
    let attempts = 0;
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () => {
        attempts += 1;
        if (attempts === 1) return problem(500, 'internal_error');
        return HttpResponse.json({ items: [] });
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<MyStampsScreen />, signedInTab());

    const alert = await screen.findByRole('alert');
    within(alert).getByRole('heading', { level: 2, name: 'No pudimos cargar tus cartones' });
    within(alert).getByText('Algo salió mal de nuestro lado. Probá de nuevo en un momento');
    await expectNoAxeViolations(container);

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('heading', { level: 2, name: 'Tu primer sello te espera' });
    // #220: un solo botón "Sumar sello"; un enlace por tamaño de pantalla.
    const [mobile, desktop] = screen.getAllByRole('link', { name: 'Sumar sello' });
    expect(mobile?.getAttribute('href')).toBe('/escanear');
    expect(mobile?.className).toContain('md:hidden');
    expect(desktop?.getAttribute('href')).toBe('/mi-qr');
    expect(desktop?.className).toContain('md:inline-flex');
    expect(mobile?.className).toContain('bg-orange');
    expect(screen.queryByRole('link', { name: 'O mostrá tu QR en la caja' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn25 rn40 rnf05 no consulta /me/visits en Cartones, muestra anuladas, pagina conservando filas y vuelve a Cartones', async () => {
    let visitsCalls = 0;
    let secondPageCalls = 0;
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () => HttpResponse.json({ items: [] })),
      http.get(apiUrl('/me/visits'), ({ request }) => {
        visitsCalls += 1;
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (!cursor) {
          return HttpResponse.json(
            customerVisitHistoryResponseSchema.parse({
              items: [
                {
                  visitId: '00000000-0000-4000-8000-000000000001',
                  // 02:15 UTC del 5 dic → 23:15 del 4 dic en Argentina (RN-40).
                  createdAt: '2026-12-05T02:15:00.000Z',
                  businessDate: '2026-12-04',
                  voided: false,
                  merchant: {
                    id: '00000000-0000-4000-8000-000000000010',
                    name: 'Cafetería Andén',
                  },
                },
                {
                  visitId: '00000000-0000-4000-8000-000000000002',
                  createdAt: '2026-12-03T15:00:00.000Z',
                  businessDate: '2026-12-03',
                  voided: true,
                  merchant: {
                    id: '00000000-0000-4000-8000-000000000011',
                    name: 'Pizzería Sur',
                  },
                },
              ],
              nextCursor: 'cursor-2',
            }),
          );
        }

        secondPageCalls += 1;
        if (secondPageCalls === 1) {
          return problem(500, 'internal_error');
        }
        return HttpResponse.json(
          customerVisitHistoryResponseSchema.parse({
            items: [
              {
                visitId: '00000000-0000-4000-8000-000000000003',
                createdAt: '2026-12-01T14:00:00.000Z',
                businessDate: '2026-12-01',
                voided: false,
                merchant: {
                  id: '00000000-0000-4000-8000-000000000012',
                  name: 'Heladería Norte',
                },
              },
            ],
            nextCursor: null,
          }),
        );
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<MyStampsScreen />, signedInTab());

    // Mientras la pestaña activa es "Cartones", nunca se consulta /me/visits.
    await screen.findByRole('heading', { level: 2, name: 'Tu primer sello te espera' });
    expect(visitsCalls).toBe(0);

    await user.click(screen.getByRole('tab', { name: 'Historial' }));
    const historyList = await screen.findByRole('list', { name: 'Historial de visitas' });
    expect(visitsCalls).toBe(1);

    const rows = within(historyList).getAllByRole('listitem');
    expect(rows).toHaveLength(2);

    // Visita vigente en hora de Argentina (4 dic · 23:15).
    within(rows[0]!).getByText('Cafetería Andén');
    within(rows[0]!).getByText('+1 sello');
    expect(rows[0]!.textContent).toContain('4');
    expect(rows[0]!.textContent).toContain('23:15');
    expect(rows[0]!.textContent).not.toContain('5 dic');

    // Visita anulada marcada con badge, texto explícito y tachado en nombre y fecha.
    const voidedMerchant = within(rows[1]!).getByText('Pizzería Sur');
    const voidedDate = rows[1]!.querySelectorAll('p')[1];
    expect(voidedMerchant.className).toContain('line-through');
    expect(voidedDate?.className).toContain('line-through');
    within(rows[1]!).getByText('Anulada');
    within(rows[1]!).getByText('Anulada por el comercio');
    expect(within(rows[1]!).queryByText('+1 sello')).toBeNull();

    await expectNoAxeViolations(container);

    // Falla la segunda página → muestra banner de error y permite reintentar conservando filas.
    await user.click(screen.getByRole('button', { name: 'Cargar más visitas' }));
    await screen.findByText('No pudimos cargar más visitas.');
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Cargar más visitas' }));
    await screen.findByText('Heladería Norte');
    expect(within(historyList).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Cargar más visitas' })).toBeNull();

    // Volver a la pestaña Cartones conserva el contenido.
    await user.click(screen.getByRole('tab', { name: 'Cartones' }));
    await screen.findByRole('heading', { level: 2, name: 'Tu primer sello te espera' });
  });

  it('rnf05 muestra error traducido con reintento y estado vacío con axe en Historial', async () => {
    let attempts = 0;
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () => HttpResponse.json({ items: [] })),
      http.get(apiUrl('/me/visits'), () => {
        attempts += 1;
        if (attempts === 1) return problem(500, 'internal_error');
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<MyStampsScreen />, signedInTab());

    await user.click(await screen.findByRole('tab', { name: 'Historial' }));
    const alert = await screen.findByRole('alert');
    within(alert).getByRole('heading', { level: 2, name: 'No pudimos cargar tu historial' });
    within(alert).getByText('Algo salió mal de nuestro lado. Probá de nuevo en un momento');
    await expectNoAxeViolations(container);

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('heading', { level: 2, name: 'Todavía no tenés visitas' });
    expect(screen.getAllByRole('link', { name: 'Sumar sello' })).toHaveLength(2);
    await expectNoAxeViolations(container);
  });

  it('rn07 rn08 rnf08 permite pedir un canje con Idempotency-Key, bloquea otros cartones en vuelo, maneja 403/429 y navega al código', async () => {
    const merchantA = '00000000-0000-4000-8000-000000000003';
    const merchantB = '00000000-0000-4000-8000-000000000004';
    const rewardA = '00000000-0000-4000-8000-000000000014';
    const rewardB = '00000000-0000-4000-8000-000000000015';
    const createdId = '00000000-0000-4000-8000-000000000077';
    let capturedKey = '';
    let attempts = 0;
    const heldSuccess = Promise.withResolvers<Response>();

    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () =>
        HttpResponse.json(
          stampCardsResponseSchema.parse({
            items: [
              {
                merchant: { id: merchantA, name: 'Pizzería Sur', active: true },
                balance: 8,
                nextExpirationAt: '2027-07-10T15:00:00.000Z',
                rewards: [
                  {
                    id: rewardA,
                    name: 'Pizza muzzarella chica',
                    stampCost: 8,
                    stampsNeeded: 0,
                  },
                ],
              },
              {
                merchant: { id: merchantB, name: 'Cafetería Andén', active: true },
                balance: 5,
                nextExpirationAt: '2027-07-10T15:00:00.000Z',
                rewards: [
                  {
                    id: rewardB,
                    name: 'Café con leche',
                    stampCost: 5,
                    stampsNeeded: 0,
                  },
                ],
              },
            ],
          }),
        ),
      ),
      http.get(apiUrl('/me/visits'), () => HttpResponse.json({ items: [], nextCursor: null })),
      http.post(apiUrl('/me/redemptions'), ({ request }) => {
        attempts += 1;
        capturedKey = request.headers.get('Idempotency-Key') ?? '';
        if (attempts === 1) return problem(403, 'member_cannot_redeem');
        if (attempts === 2) return problem(429, 'rate_limited');
        return heldSuccess.promise;
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<MyStampsScreen />, signedInTab());

    await screen.findByRole('button', {
      name: 'Canjear Pizza muzzarella chica en Pizzería Sur',
    });
    // #220: con un "Canjear" primario a la vista, "Sumar sello" pasa a secundario.
    for (const link of screen.getAllByRole('link', { name: 'Sumar sello' })) {
      expect(link.className).not.toContain('bg-orange');
    }
    // En "Historial" no hay "Canjear" a la vista: vuelve a ser Primario.
    await user.click(screen.getByRole('tab', { name: 'Historial' }));
    expect(screen.getAllByRole('link', { name: 'Sumar sello' })[0]?.className).toContain(
      'bg-orange',
    );
    await user.click(screen.getByRole('tab', { name: /Cartones/ }));

    const redeemA = await screen.findByRole('button', {
      name: 'Canjear Pizza muzzarella chica en Pizzería Sur',
    });
    const redeemB = screen.getByRole('button', {
      name: 'Canjear Café con leche en Cafetería Andén',
    });

    // RN-08: 403 member_cannot_redeem.
    await user.click(redeemA);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'Un miembro del comercio no puede canjear en su propio comercio',
    );
    expect(pushMock).not.toHaveBeenCalled();

    // RNF-08: 429 rate_limited sin reintento automático.
    await user.click(redeemA);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain(
        'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
      ),
    );
    expect(attempts).toBe(2);

    // En vuelo: bloquea el propio botón con aria-busy y deshabilita el otro comercio.
    await user.click(redeemA);
    await waitFor(() => expect(redeemA.getAttribute('aria-busy')).toBe('true'));
    expect((redeemB as HTMLButtonElement).disabled).toBe(true);

    heldSuccess.resolve(
      HttpResponse.json(
        redemptionResponseSchema.parse({
          id: createdId,
          merchant: { id: merchantA, name: 'Pizzería Sur' },
          reward: { id: rewardA, name: 'Pizza muzzarella chica' },
          stampCost: 8,
          code: '482913',
          status: 'pending',
          createdAt: '2026-12-12T15:00:00.000Z',
          expiresAt: '2026-12-12T15:15:00.000Z',
          deliveredAt: null,
          cancelledAt: null,
        }),
        { status: 201 },
      ),
    );

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith(`/canjes/${createdId}`));
    expect(capturedKey.length).toBeGreaterThanOrEqual(8);
    await expectNoAxeViolations(container);
  });

  it('rn07 retoma un canje pendiente desde /mis-sellos y refresca ante 409 pending_redemption_exists', async () => {
    const merchantId = '00000000-0000-4000-8000-000000000003';
    const rewardId = '00000000-0000-4000-8000-000000000014';
    const existingId = '00000000-0000-4000-8000-000000000066';
    let hasPendingInServer = false;

    const existingPending = redemptionResponseSchema.parse({
      id: existingId,
      merchant: { id: merchantId, name: 'Pizzería Sur' },
      reward: { id: rewardId, name: 'Pizza muzzarella chica' },
      stampCost: 8,
      code: '482913',
      status: 'pending',
      createdAt: '2026-12-12T15:00:00.000Z',
      expiresAt: '2026-12-12T15:15:00.000Z',
      deliveredAt: null,
      cancelledAt: null,
    });

    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () =>
        HttpResponse.json(
          stampCardsResponseSchema.parse({
            items: [
              {
                merchant: { id: merchantId, name: 'Pizzería Sur', active: true },
                balance: 8,
                nextExpirationAt: '2027-07-10T15:00:00.000Z',
                rewards: [
                  {
                    id: rewardId,
                    name: 'Pizza muzzarella chica',
                    stampCost: 8,
                    stampsNeeded: 0,
                  },
                ],
              },
            ],
          }),
        ),
      ),
      http.get(apiUrl('/me/redemptions'), () =>
        HttpResponse.json({
          items: hasPendingInServer ? [existingPending] : [],
          nextCursor: null,
        }),
      ),
      http.post(apiUrl('/me/redemptions'), () => {
        hasPendingInServer = true;
        return problem(409, 'pending_redemption_exists');
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<MyStampsScreen />, signedInTab());

    const redeemButton = await screen.findByRole('button', {
      name: 'Canjear Pizza muzzarella chica en Pizzería Sur',
    });
    await user.click(redeemButton);

    // 409 invalida pendientes y el cartón pasa automáticamente a ofrecer "Ver código de canje".
    await screen.findByRole('alert');
    const viewLink = await screen.findByRole('link', {
      name: 'Ver código de canje en Pizzería Sur',
    });
    expect(viewLink.getAttribute('href')).toBe(`/canjes/${existingId}`);
    await expectNoAxeViolations(container);
  });
});
