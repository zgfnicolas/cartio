import { customerQrResponseSchema, customerVisitHistoryResponseSchema } from '@cartio/shared';
import { onlineManager, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MyQrPage, { metadata } from '../../../app/mi-qr/page';
import { currentUserQueryKey } from '@/lib/auth/use-current-user';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import {
  apiUrl,
  createTab,
  fakeAccessToken,
  flushSession,
  renderWithSession,
} from '../../../test/session';
import { CUSTOMER_QR_REFRESH_MS, CUSTOMER_QR_TTL_MS } from '@/lib/stamps/use-customer-qr';
import { VISIT_CONFIRMATION_POLL_MS } from '@/lib/stamps/use-visit-confirmation';
import { MyQrScreen } from './my-qr-screen';

const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

const merchant = { id: '00000000-0000-4000-8000-000000000010', name: 'Cafetería Andén' };
/** Una visita del historial: sin fecha, una vieja, anterior a cualquier QR de estos tests. */
const visit = (n: number, createdAt = '2026-01-01T12:00:00.000Z') => ({
  visitId: `00000000-0000-4000-8000-00000000000${n}`,
  createdAt,
  businessDate: createdAt.slice(0, 10),
  voided: false,
  merchant,
});

/** La que crea la caja mientras el QR está en pantalla: su hora es la de ahora. */
const newVisit = () => visit(2, new Date().toISOString());

// El `setTimeout` real, guardado antes de que `useFakeTimers` lo reemplace.
const realSetTimeout = globalThis.setTimeout;

const visitsResponse = (...items: ReturnType<typeof visit>[]) =>
  HttpResponse.json(customerVisitHistoryResponseSchema.parse({ items, nextCursor: null }));

beforeEach(() => {
  replaceMock.mockClear();
  // La pantalla pregunta cada 4 s si la caja ya confirmó (decisión 2 del plan de #207): por defecto,
  // el cliente solo tiene una visita vieja y nunca aparece una nueva.
  server.use(http.get(apiUrl('/me/visits'), () => visitsResponse(visit(1))));
});

afterEach(() => {
  server.events.removeAllListeners('request:start');
});

afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  window.history.replaceState(null, '', '/');
  localStorage.clear();
});

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return tab;
}

const qrResponse = (token: string, offsetSeconds = 60) =>
  HttpResponse.json(
    customerQrResponseSchema.parse({
      token,
      expiresAt: new Date(Date.now() + offsetSeconds * 1000).toISOString(),
    }),
  );

const screenTimeout = { timeout: 15_000 };

const fakeClockConfig = {
  toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] as const,
};

async function flushFakeTimers() {
  for (let i = 0; i < 4; i += 1) {
    await act(
      () =>
        new Promise<void>((resolve) => {
          setImmediate(resolve);
        }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

describe('MyQrScreen y /mi-qr', screenTimeout, () => {
  it('define metadata privada no indexable para /mi-qr', () => {
    expect(metadata.title).toBe('Mi QR · Cartio');
    expect(metadata.robots).toEqual({ index: false });
  });

  it('arriba lleva la barra "✕ Sumar sello" y "Cerrar" vuelve al inicio, en todos los estados', async () => {
    server.use(http.post(apiUrl('/me/qr'), () => qrResponse('qr-inicial')));
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const { container, unmount } = renderWithSession(<MyQrScreen />, signedInTab());

    // Mientras carga el perfil ya está la barra.
    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/');
    await screen.findByRole('heading', { level: 1, name: 'Mostrale este QR a la caja' });
    const header = screen.getByRole('link', { name: 'Cerrar' }).closest('header');
    expect(header?.textContent).toBe('Sumar sello');
    // #220: el selector está montado, con "Mi QR" marcado.
    const current = screen.getByRole('link', { name: 'Mi QR' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: 'Escanear' }).getAttribute('href')).toBe('/escanear');
    // Solo se ve en el celular: desde `md` manda la barra superior de la app.
    expect(header?.classList).toContain('md:hidden');
    await expectNoAxeViolations(container);
    unmount();

    // También en el estado sin verificar (RN-22).
    serveProfile(buildProfile({ emailVerified: false, role: 'customer' }));
    renderWithSession(<MyQrScreen />, signedInTab());
    await screen.findByRole('region', { name: 'Verificación del email' });
    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/');
  });

  it('muestra esqueleto accesible mientras carga el perfil', async () => {
    const deferred = Promise.withResolvers<void>();
    server.use(
      http.get(apiUrl('/me'), async () => {
        await deferred.promise;
        return HttpResponse.json(buildProfile({ emailVerified: true, role: 'customer' }));
      }),
      http.post(apiUrl('/me/qr'), () => qrResponse('qr-inicial')),
    );

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-busy')).toBe('true');
    screen.getByText('Cargando tu QR…');
    await expectNoAxeViolations(container);

    deferred.resolve();
    await screen.findByRole('heading', { level: 1, name: 'Mostrale este QR a la caja' });
  });

  it('rn03 muestra QR SVG, cuenta regresiva determinista, no expone el token y renueva exactamente a los 30 s', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-11T16:30:00.000Z'));

    let issued = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        issued += 1;
        return qrResponse(`qr-secreto-${issued}`);
      }),
    );
    serveProfile(buildProfile({ name: 'Sofía Martínez', emailVerified: true, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    await flushFakeTimers();

    screen.getByRole('heading', { level: 1, name: 'Mostrale este QR a la caja' });
    const firstSvg = container.querySelector('svg[role="img"]');
    expect(firstSvg).toBeTruthy();
    const firstSvgHtml = firstSvg!.outerHTML;

    // El token crudo nunca aparece como texto visible.
    expect(container.textContent).not.toContain('qr-secreto-1');
    screen.getByText(/Sofía · subí el brillo si la caja no lo lee/);
    screen.getByText('Es de un solo uso y cambia cada 30 segundos, así una captura no sirve.');
    // 05b: la cuenta regresiva es un temporizador debajo del QR; no hay barra de progreso ni "Renovar ahora".
    expect(screen.getByRole('timer').textContent).toBe('Se renueva en 0:30');
    screen.getByText('0:30');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Renovar ahora' })).toBeNull();
    expect(issued).toBe(1);

    // A los 29 s todavía no renovó y marca 0:01.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_REFRESH_MS - 1_000);
    });
    expect(issued).toBe(1);
    screen.getByText('0:01');

    // Al llegar a los 30 s emite exactamente el segundo token y reinicia a 0:30.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await flushFakeTimers();
    expect(issued).toBe(2);
    expect(container.querySelector('svg[role="img"]')?.outerHTML).not.toBe(firstSvgHtml);
    expect(screen.getByRole('status').textContent).toBe('QR renovado');
    screen.getByText('0:30');

    vi.useRealTimers();
    await expectNoAxeViolations(container);
  });

  it('rn03 ante fallo de renovación a los 30 s avisa y a los 60 s oculta el QR vencido', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-11T16:30:00.000Z'));

    let calls = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        calls += 1;
        if (calls === 1) return qrResponse('qr-inicial');
        return problem(500, 'internal_error');
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    await flushFakeTimers();
    expect(container.querySelector('svg[role="img"]')).toBeTruthy();

    // A los 30 s falla la renovación: avisa inline sin mostrar "Renovando…".
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_REFRESH_MS);
    });
    await flushFakeTimers();
    expect(calls).toBe(2);
    expect(screen.getByRole('alert').textContent).toContain('Algo salió mal de nuestro lado');
    expect(screen.queryByText('Renovando…')).toBeNull();

    // Al cumplir los 60 s de vida útil, oculta el QR vencido y pide generar uno nuevo.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_TTL_MS - CUSTOMER_QR_REFRESH_MS);
    });
    expect(container.querySelector('svg[role="img"]')).toBeNull();
    screen.getByText('Tu QR venció');
    screen.getByRole('button', { name: 'Generar QR nuevo' });
  });

  it('05b muestra la tarjeta solo con el QR, la cuenta regresiva debajo, el banner info y el pie con el nombre', async () => {
    server.use(http.post(apiUrl('/me/qr'), () => qrResponse('qr-05b')));
    serveProfile(buildProfile({ name: 'Lucía Pérez', emailVerified: true, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    const qr = await screen.findByRole('img', { name: 'Tu QR para sumar un sello' });
    expect(qr.getAttribute('width')).toBe('232');
    // La tarjeta lleva solo el QR: borde stroke-thick, radius-lg, shadow-lg y 18 px de padding.
    const card = qr.parentElement!;
    expect(card.classList).toContain('border-3');
    expect(card.classList).toContain('rounded-lg');
    expect(card.classList).toContain('shadow-lg');
    expect(card.classList).toContain('p-4.5');
    expect(card.querySelector('[role="timer"]')).toBeNull();
    expect(card.querySelector('button')).toBeNull();
    // La cuenta regresiva queda debajo de la tarjeta, con el ícono de renovar.
    const timer = screen.getByRole('timer');
    expect(card.compareDocumentPosition(timer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(timer.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    // Banner info (orange-soft) con ícono, que no se anuncia: ya estaba al cargar la pantalla.
    const banner = container.querySelector('[data-slot="banner"][data-tone="info"]');
    // El texto del celular es el primero y el de escritorio, el segundo (se elige con clases).
    expect(banner?.querySelector('.md\\:hidden')?.textContent).toBe(
      'Es de un solo uso y cambia cada 30 segundos, así una captura no sirve.',
    );
    expect(banner?.classList).toContain('bg-orange-soft');
    expect(banner?.querySelector('svg')).toBeTruthy();
    expect(banner?.hasAttribute('role')).toBe(false);
    screen.getByText('Lucía · subí el brillo si la caja no lo lee');
    await expectNoAxeViolations(container);
  });

  it('05-sello-desktop desde md: columna de 480 px, h1 de 40 px, QR de 280 px y los textos de escritorio', async () => {
    server.use(http.post(apiUrl('/me/qr'), () => qrResponse('qr-desktop')));
    serveProfile(buildProfile({ name: 'Lucía Pérez', emailVerified: true, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    const h1 = await screen.findByRole('heading', { level: 1, name: 'Mostrale este QR a la caja' });
    // Sin CSS en jsdom, se prueban las clases responsive: nada se elige con JS (hidratación).
    expect(h1.classList).toContain('md:text-display');
    // La columna de 480 px, sin margen a los costados desde md.
    const column = h1.closest('.max-w-120');
    expect(column?.classList).toContain('md:px-0');
    // QR de 280 px con 22 px de padding.
    const qr = await screen.findByRole('img', { name: 'Tu QR para sumar un sello' });
    expect(qr.classList).toContain('md:size-70');
    expect(qr.parentElement?.classList).toContain('md:p-5.5');
    // Bajada más larga, solo en escritorio.
    const extra = screen.getByText('Cada visita suma un sello, una vez por día en cada comercio.');
    expect(extra.classList).toContain('hidden');
    expect(extra.classList).toContain('md:inline');
    // Banner info con el texto de escritorio y banner paper con el ícono de celular.
    const desktopBanner = screen.getByText(
      /Cuando la caja confirme, vas a ver el sello en tu cartón\./,
    );
    expect(desktopBanner.classList).toContain('hidden');
    expect(desktopBanner.classList).toContain('md:inline');
    const paper = screen
      .getByText(/abrí Cartio en tu celular: necesitamos la cámara y tu ubicación\./)
      .closest('[data-slot="banner"]');
    expect(paper?.textContent).toBe(
      'Para escanear el QR del comercio abrí Cartio en tu celular: necesitamos la cámara y tu ubicación.',
    );
    expect(paper?.classList).toContain('bg-paper');
    expect(paper?.classList).toContain('hidden');
    expect(paper?.classList).toContain('md:flex');
    expect(paper?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(paper?.hasAttribute('role')).toBe(false);
    // El tablero de escritorio manda al cartón; el enlace "Ya me escanearon" es solo del celular.
    const cartLink = screen.getByRole('link', { name: 'Ya me confirmaron: ver mi cartón' });
    expect(cartLink.getAttribute('href')).toBe('/mis-sellos');
    expect(cartLink.classList).toContain('hidden');
    expect(cartLink.classList).toContain('md:flex');
    expect(screen.getByRole('button', { name: 'Ya me escanearon' }).classList).toContain(
      'md:hidden',
    );
    // En escritorio la cuenta regresiva no lleva ícono y el pie con el nombre no se muestra.
    expect(screen.getByRole('timer').querySelector('svg')?.classList).toContain('md:hidden');
    expect(screen.getByText('Lucía · subí el brillo si la caja no lo lee').classList).toContain(
      'md:hidden',
    );
    await expectNoAxeViolations(container);
  });

  it('rn03 anuncia cada renovación automática, la 2.ª y la 3.ª también, con un QR nuevo cada vez', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-11T16:30:00.000Z'));

    let issued = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        issued += 1;
        return qrResponse(`auto-token-${issued}`);
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());
    await flushFakeTimers();

    const svgs = [container.querySelector('svg[role="img"]')?.outerHTML];
    expect(svgs[0]).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');

    for (const [index, announcement] of ['QR renovado', 'QR renovado (2)'].entries()) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CUSTOMER_QR_REFRESH_MS);
      });
      await flushFakeTimers();
      expect(issued).toBe(index + 2);
      expect(screen.getByRole('status').textContent).toBe(announcement);
      const svg = container.querySelector('svg[role="img"]')?.outerHTML;
      expect(svgs).not.toContain(svg);
      svgs.push(svg);
    }
  });

  it('rn01 muestra el éxito solo cuando la API devuelve una visita nueva y deja de emitir QR', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-12T15:00:00.000Z'));

    let issued = 0;
    let visitCalls = 0;
    const writes: string[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method !== 'GET') writes.push(new URL(request.url).pathname);
    });
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        issued += 1;
        return qrResponse(`qr-${issued}`);
      }),
      // Las dos primeras respuestas son la visita que ya estaba; la tercera trae una de ahora.
      http.get(apiUrl('/me/visits'), () => {
        visitCalls += 1;
        return visitCalls <= 2 ? visitsResponse(visit(1)) : visitsResponse(newVisit(), visit(1));
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());
    await flushFakeTimers();

    // Con una visita anterior al QR no hay éxito.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISIT_CONFIRMATION_POLL_MS);
    });
    await flushFakeTimers();
    expect(visitCalls).toBe(2);
    screen.getByRole('heading', { level: 1, name: 'Mostrale este QR a la caja' });
    expect(screen.queryByRole('heading', { name: 'Sumaste un sello' })).toBeNull();

    // Con una visita distinta, sí.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISIT_CONFIRMATION_POLL_MS);
    });
    await act(async () => {
      await vi.waitFor(() => screen.getByRole('heading', { level: 1, name: 'Sumaste un sello' }), {
        timeout: 3_000,
        interval: 50,
      });
    });
    expect(container.textContent).toContain('Tu visita en Cafetería Andén ya cuenta.');
    expect(screen.getByRole('link', { name: 'Seguir' }).getAttribute('href')).toBe('/mis-sellos');
    expect(screen.getByRole('link', { name: 'Cerrar' }).closest('header')?.textContent).toBe(
      'Sumar sello',
    );

    // Ya no se emiten QR nuevos y el cliente solo lee: nunca pide sumar un sello (RN-01).
    const issuedWhenConfirmed = issued;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_REFRESH_MS * 2);
    });
    await flushFakeTimers();
    expect(issued).toBe(issuedWhenConfirmed);
    expect(new Set(writes)).toEqual(new Set(['/api/v1/me/qr']));

    vi.useRealTimers();
    await expectNoAxeViolations(container);
  });

  it('"Ya me escanearon" lleva a la espera 05c, apaga la emisión de QR y "Actualizar" consulta en el momento', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-12T15:00:00.000Z'));

    let issued = 0;
    let visitCalls = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        issued += 1;
        return qrResponse(`qr-${issued}`);
      }),
      http.get(apiUrl('/me/visits'), () => {
        visitCalls += 1;
        return visitsResponse(visit(1));
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());
    await flushFakeTimers();
    expect(issued).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Ya me escanearon' }));
    await flushFakeTimers();

    screen.getByRole('heading', { level: 1, name: 'Estamos confirmando tu visita' });
    expect(screen.getByRole('status').textContent).toBe('Estamos confirmando tu visita');
    // #220: sin selector mientras se confirma la visita.
    expect(screen.queryByRole('navigation', { name: 'Método para sumar el sello' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Cerrar' }).closest('header')?.textContent).toBe(
      'Sumar sello',
    );
    expect(container.querySelector('svg[aria-label="Tu QR para sumar un sello"]')).toBeNull();

    // La espera no emite más QR, aunque pase la renovación de 30 s.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_REFRESH_MS);
    });
    await flushFakeTimers();
    expect(issued).toBe(1);

    // "Actualizar" no espera al próximo turno de 4 s: se espera en tiempo real, sin mover el reloj
    // falso, así que la consulta de cada 4 s no puede ser la que sume el pedido.
    const before = visitCalls;
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }));
    for (let i = 0; i < 40 && visitCalls === before; i += 1) {
      await act(() => new Promise<void>((resolve) => realSetTimeout(resolve, 25)));
    }
    expect(visitCalls).toBe(before + 1);

    vi.useRealTimers();
    await expectNoAxeViolations(container);
  });

  it('rn03 a los 60 s sin visita lo avisa, y "Volver a mostrar mi QR" emite uno nuevo sin decir que venció', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-12T15:00:00.000Z'));

    let issued = 0;
    const second = Promise.withResolvers<void>();
    server.use(
      http.post(apiUrl('/me/qr'), async () => {
        issued += 1;
        // El segundo token queda retenido para mirar qué se ve mientras llega.
        if (issued === 2) await second.promise;
        return qrResponse(`qr-${issued}`);
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    renderWithSession(<MyQrScreen />, signedInTab());
    await flushFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Ya me escanearon' }));
    await flushFakeTimers();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_TTL_MS - 1_000);
    });
    expect(screen.queryByRole('heading', { name: 'Todavía no vemos tu visita' })).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    screen.getByRole('heading', { level: 1, name: 'Todavía no vemos tu visita' });
    expect(screen.getByRole('status').textContent).toBe('Todavía no vemos tu visita');

    fireEvent.click(screen.getByRole('button', { name: 'Volver a mostrar mi QR' }));
    await flushFakeTimers();
    expect(screen.queryByText('Tu QR venció')).toBeNull();
    screen.getByText('Cargando tu QR…');

    second.resolve();
    await act(async () => {
      await vi.waitFor(() => screen.getByRole('img', { name: 'Tu QR para sumar un sello' }), {
        timeout: 3_000,
        interval: 50,
      });
    });
    expect(issued).toBe(2);
    screen.getByRole('heading', { level: 1, name: 'Mostrale este QR a la caja' });

    // La espera arranca de cero: el aviso de 60 s no quedó guardado.
    fireEvent.click(screen.getByRole('button', { name: 'Ya me escanearon' }));
    await flushFakeTimers();
    screen.getByRole('heading', { level: 1, name: 'Estamos confirmando tu visita' });
  });

  it.each([
    ['enseguida', 0],
    ['pasado el minuto', CUSTOMER_QR_TTL_MS],
  ])('rn01 desde la espera 05c llega al éxito solo, %s', async (_when, waited) => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-12T15:00:00.000Z'));

    let confirmedByCashier = false;
    server.use(
      http.post(apiUrl('/me/qr'), () => qrResponse('qr-05c')),
      http.get(apiUrl('/me/visits'), () =>
        confirmedByCashier ? visitsResponse(newVisit(), visit(1)) : visitsResponse(visit(1)),
      ),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    renderWithSession(<MyQrScreen />, signedInTab());
    await flushFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Ya me escanearon' }));
    await flushFakeTimers();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(waited);
    });

    confirmedByCashier = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISIT_CONFIRMATION_POLL_MS);
    });
    await act(async () => {
      await vi.waitFor(() => screen.getByRole('heading', { level: 1, name: 'Sumaste un sello' }), {
        timeout: 3_000,
        interval: 50,
      });
    });
    expect(screen.getByRole('status').textContent).toBe('Visita confirmada en Cafetería Andén');
  });

  it('en la espera, si la consulta de visitas falla lo dice', async () => {
    server.use(
      http.post(apiUrl('/me/qr'), () => qrResponse('qr-sin-historial')),
      http.get(apiUrl('/me/visits'), () => problem(500, 'internal_error')),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    renderWithSession(<MyQrScreen />, signedInTab());
    // El QR se muestra igual: que falle el historial no lo bloquea.
    await screen.findByRole('img', { name: 'Tu QR para sumar un sello' });
    await userEvent.click(screen.getByRole('button', { name: 'Ya me escanearon' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos consultar si la caja ya confirmó tu visita.');
  });

  it('si en la pestaña pasa a haber otro cliente, no queda nada del anterior, ni su QR', async () => {
    // Cada usuario recibe su propio token según quién pide.
    server.use(
      http.post(apiUrl('/me/qr'), ({ request }) =>
        qrResponse(
          request.headers.get('Authorization') === `Bearer ${fakeAccessToken('beto')}`
            ? 'qr-de-beto'
            : 'qr-de-ana',
        ),
      ),
    );
    const ana = buildProfile({ emailVerified: true, role: 'customer' });
    serveProfile(ana);
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('ana'));
    tab.hint.set();

    const { container } = renderWithSession(<MyQrScreen />, tab);
    await screen.findByRole('img', { name: 'Tu QR para sumar un sello' });
    const anaQr = container.querySelector('svg[role="img"]')?.outerHTML;
    await userEvent.click(screen.getByRole('button', { name: 'Ya me escanearon' }));
    screen.getByRole('heading', { level: 1, name: 'Estamos confirmando tu visita' });

    // Otra persona ingresa en la misma pestaña: el token pasa a ser de otro `sub`.
    serveProfile({ ...ana, id: '9f3b2a10-1111-4222-8333-444455556666', name: 'Beto' });
    act(() => {
      tab.session.setAccessToken(fakeAccessToken('beto'));
    });

    await screen.findByText('Beto · subí el brillo si la caja no lo lee');
    expect(screen.queryByRole('heading', { name: 'Estamos confirmando tu visita' })).toBeNull();
    expect(container.querySelector('svg[role="img"]')?.outerHTML).not.toBe(anaQr);
  });

  it('rn22 muestra el aviso de verificación sin emitir QR ni consultar visitas y pasa axe', async () => {
    let visitCalls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        visitCalls += 1;
        return visitsResponse(visit(1));
      }),
    );
    serveProfile(buildProfile({ emailVerified: false, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    await screen.findByText(
      'Verificá tu email para sumar sellos, canjear, dejar reseñas y usar el asistente.',
    );
    screen.getByRole('button', { name: 'Reenviar el enlace' });
    expect(container.querySelector('svg[role="img"]')).toBeNull();

    // Un pedido disparado al montar tarda en llegar a MSW: se le da tiempo antes de contar.
    await act(() => new Promise<void>((resolve) => realSetTimeout(resolve, 50)));
    expect(visitCalls).toBe(0);
    await expectNoAxeViolations(container);
  });

  it('rn27 bloquea la emisión para administradores sin emitir QR ni consultar visitas y pasa axe', async () => {
    let visitCalls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        visitCalls += 1;
        return visitsResponse(visit(1));
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'admin' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    await screen.findByText('Esta pantalla es solo para clientes.');
    expect(screen.queryByRole('navigation', { name: 'Método para sumar el sello' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/');
    expect(container.querySelector('svg[role="img"]')).toBeNull();

    // Un pedido disparado al montar tarda en llegar a MSW: se le da tiempo antes de contar.
    await act(() => new Promise<void>((resolve) => realSetTimeout(resolve, 50)));
    expect(visitCalls).toBe(0);
    await expectNoAxeViolations(container);
  });

  it('muestra error en role="alert" al fallar GET /me y permite reintentar', async () => {
    let profileAttempts = 0;
    server.use(
      http.get(apiUrl('/me'), () => {
        profileAttempts += 1;
        if (profileAttempts === 1) return problem(500, 'internal_error');
        return HttpResponse.json(buildProfile({ emailVerified: true, role: 'customer' }));
      }),
      http.post(apiUrl('/me/qr'), () => qrResponse('recuperado-perfil')),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar tu perfil');
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(container.querySelector('svg[role="img"]')).toBeTruthy());
  });

  it('muestra error en role="alert" y permite reintentar la generación inicial del QR', async () => {
    let attempts = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        attempts += 1;
        if (attempts === 1) return problem(500, 'internal_error');
        return qrResponse('recuperado-1');
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos generar tu QR');
    expect(alert.textContent).toContain('Algo salió mal de nuestro lado');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(container.querySelector('svg[role="img"]')).toBeTruthy());
  });

  it('sin sesión redirige a /ingresar con next=/mi-qr sin mostrar la pantalla', async () => {
    window.history.replaceState({}, '', '/mi-qr');
    renderWithSession(<MyQrPage />);

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/ingresar?next=%2Fmi-qr'));
    expect(screen.queryByRole('heading', { name: 'Mostrale este QR a la caja' })).toBeNull();
    await flushSession();
  });

  it('rn01 la hora que cuenta es la del servidor: con el celular 5 minutos adelantado igual confirma', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-12T15:05:00.000Z'));
    const serverNow = () => Date.now() - 5 * 60_000;

    let confirmedByCashier = false;
    server.use(
      // El token vence 60 s después de la hora del servidor, no de la del celular.
      http.post(apiUrl('/me/qr'), () => qrResponse('qr-reloj', -240)),
      http.get(apiUrl('/me/visits'), () =>
        confirmedByCashier
          ? visitsResponse(visit(2, new Date(serverNow()).toISOString()), visit(1))
          : visitsResponse(visit(1)),
      ),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    renderWithSession(<MyQrScreen />, signedInTab());
    await flushFakeTimers();
    confirmedByCashier = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISIT_CONFIRMATION_POLL_MS);
    });

    await act(async () => {
      await vi.waitFor(() => screen.getByRole('heading', { level: 1, name: 'Sumaste un sello' }), {
        timeout: 3_000,
        interval: 50,
      });
    });
  });

  it('rn03 cuenta desde el primer QR: una visita anterior a la renovación sigue confirmando', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-12T15:00:00.000Z'));
    // La caja confirma 10 s después del primer QR, y la consulta recién lo ve tras la renovación.
    const confirmedAt = new Date('2026-12-12T15:00:10.000Z').toISOString();

    let issued = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        issued += 1;
        return qrResponse(`qr-${issued}`);
      }),
      http.get(apiUrl('/me/visits'), () =>
        issued >= 2 ? visitsResponse(visit(2, confirmedAt), visit(1)) : visitsResponse(visit(1)),
      ),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    renderWithSession(<MyQrScreen />, signedInTab());
    await flushFakeTimers();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_REFRESH_MS);
    });
    await flushFakeTimers();
    expect(issued).toBe(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISIT_CONFIRMATION_POLL_MS);
    });
    await act(async () => {
      await vi.waitFor(() => screen.getByRole('heading', { level: 1, name: 'Sumaste un sello' }), {
        timeout: 3_000,
        interval: 50,
      });
    });
  });

  it('si falla la recarga del perfil, la espera sigue en pantalla', async () => {
    server.use(http.post(apiUrl('/me/qr'), () => qrResponse('qr-perfil')));
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    let queryClient: QueryClient | undefined;
    function Probe() {
      queryClient = useQueryClient();
      return null;
    }

    renderWithSession(
      <>
        <MyQrScreen />
        <Probe />
      </>,
      signedInTab(),
    );
    await screen.findByRole('img', { name: 'Tu QR para sumar un sello' });
    await userEvent.click(screen.getByRole('button', { name: 'Ya me escanearon' }));

    server.use(http.get(apiUrl('/me'), () => problem(500, 'internal_error')));
    await act(async () => {
      await queryClient?.refetchQueries({ queryKey: currentUserQueryKey });
    });
    expect(queryClient?.getQueryState(currentUserQueryKey)?.status).toBe('error');

    screen.getByRole('heading', { level: 1, name: 'Estamos confirmando tu visita' });
    expect(screen.queryByText('No pudimos cargar tu perfil')).toBeNull();
  });

  it('al volver del 05c no anuncia "QR renovado" y, sin conexión, lo dice en vez de cargar para siempre', async () => {
    vi.useFakeTimers({ toFake: [...fakeClockConfig.toFake] });
    vi.setSystemTime(new Date('2026-12-12T15:00:00.000Z'));

    let issued = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        issued += 1;
        return qrResponse(`qr-${issued}`);
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    renderWithSession(<MyQrScreen />, signedInTab());
    await flushFakeTimers();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_REFRESH_MS);
    });
    await flushFakeTimers();
    expect(screen.getByRole('status').textContent).toBe('QR renovado');

    fireEvent.click(screen.getByRole('button', { name: 'Ya me escanearon' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_TTL_MS);
    });
    act(() => onlineManager.setOnline(false));
    fireEvent.click(screen.getByRole('button', { name: 'Volver a mostrar mi QR' }));
    await flushFakeTimers();
    screen.getByText('Sin conexión. Revisá tu internet: el QR aparece cuando vuelva.');
    expect(screen.queryByText('Cargando tu QR…')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');

    act(() => onlineManager.setOnline(true));
    await act(async () => {
      await vi.waitFor(() => screen.getByRole('img', { name: 'Tu QR para sumar un sello' }), {
        timeout: 3_000,
        interval: 50,
      });
    });
    expect(screen.getByRole('status').textContent).toBe('');
  });
});
