import { checkoutVisitResponseSchema } from '@cartio/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ScanMerchantQrPage, { metadata } from '../../../app/escanear/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';
import type { QrCameraScannerProps } from './qr-camera-scanner';
import { ScanMerchantQrScreen } from './scan-merchant-qr-screen';

const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

const merchantId = '00000000-0000-4000-8000-000000000001';
const toBase64Url = (value: unknown) =>
  btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const validMerchantQr = `${toBase64Url({ alg: 'HS256', typ: 'cartio-qr+jwt' })}.${toBase64Url({
  kind: 'merchant',
  sub: merchantId,
})}.firma-falsa`;
const customerQr = `${toBase64Url({ alg: 'HS256', typ: 'cartio-qr+jwt' })}.${toBase64Url({
  kind: 'customer',
  sub: merchantId,
})}.firma-falsa`;

const originalGeolocation = navigator.geolocation;

function setGeolocation(value: Geolocation | undefined) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value,
  });
}

function makePosition(accuracy = 20, latitude = -34.6037): GeolocationPosition {
  return {
    coords: {
      latitude,
      longitude: -58.3816,
      accuracy,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: 1,
    toJSON: () => ({}),
  };
}

type GeolocationStep = GeolocationPosition | Promise<GeolocationPosition> | { code: 1 | 2 | 3 };

/**
 * Cada llamada a `getCurrentPosition` toma el paso que le toca (la última se repite): la primera
 * es la del permiso, al activar la cámara, y la segunda la lectura nueva al leer el QR.
 */
function mockGeolocation(...steps: GeolocationStep[]) {
  let call = 0;
  const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>((success, fail) => {
    const step = steps[Math.min(call, steps.length - 1)];
    call += 1;
    if (step instanceof Promise) {
      void step.then(success);
    } else if (step && 'code' in step) {
      fail?.({
        code: step.code,
        message: '',
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      });
    } else if (step) {
      success(step);
    }
  });
  setGeolocation({
    getCurrentPosition,
    watchPosition: vi.fn(),
    clearWatch: vi.fn(),
  });
  return getCurrentPosition;
}

function mockGeolocationSuccess(accuracy = 20) {
  return mockGeolocation(makePosition(accuracy));
}

/** Lector que avisa cuándo se monta, para probar que la cámara no se abre antes de tiempo. */
function createSpyScanner() {
  const mounted = vi.fn();
  function SpyScanner({ onDetect }: QrCameraScannerProps) {
    useEffect(() => {
      mounted();
    }, []);
    return (
      <button type="button" onClick={() => onDetect(validMerchantQr)}>
        Simular QR
      </button>
    );
  }
  return { SpyScanner, mounted };
}

function createFakeScanner(
  action:
    | { kind: 'detect'; value: string }
    | { kind: 'error'; reason: 'denied' | 'unavailable' }
    | { kind: 'double-detect'; value: string },
) {
  return function FakeScanner({ onDetect, onCameraError }: QrCameraScannerProps) {
    return (
      <div>
        {action.kind === 'detect' && (
          <button type="button" onClick={() => onDetect(action.value)}>
            Simular QR
          </button>
        )}
        {action.kind === 'double-detect' && (
          <button
            type="button"
            onClick={() => {
              onDetect(action.value);
              onDetect(action.value);
            }}
          >
            Simular doble QR
          </button>
        )}
        {action.kind === 'error' && (
          <button type="button" onClick={() => onCameraError(action.reason)}>
            Simular error de cámara
          </button>
        )}
      </div>
    );
  };
}

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return tab;
}

beforeEach(() => {
  replaceMock.mockClear();
});

afterEach(() => {
  setGeolocation(originalGeolocation);
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  sessionStorage.clear();
});

const screenTimeout = { timeout: 15_000 };

describe('ScanMerchantQrScreen y /escanear', screenTimeout, () => {
  it('define metadata privada no indexable para /escanear', () => {
    expect(metadata.title).toBe('Sumar sello · Cartio');
    expect(metadata.robots).toEqual({ index: false });
  });

  it('muestra esqueleto accesible mientras carga /me y permite reintentar si falla', async () => {
    const profileDeferred = Promise.withResolvers<Response>();
    let calls = 0;
    server.use(
      http.get(apiUrl('/me'), () => {
        calls += 1;
        if (calls === 1) return profileDeferred.promise;
        return HttpResponse.json(buildProfile({ emailVerified: true, role: 'customer' }));
      }),
    );

    const { container } = renderWithSession(<ScanMerchantQrScreen />, signedInTab());

    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    await expectNoAxeViolations(container);

    profileDeferred.resolve(problem(500, 'internal_error'));
    await screen.findByRole('heading', { level: 1, name: 'No pudimos cargar tu perfil' });
    // Sin barras en el celular, el "✕" es la salida también cuando falla el perfil.
    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/');
    await expectNoAxeViolations(container);

    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('heading', { level: 1, name: 'Escaneá el QR de la caja' });
  });

  it('rn01 rn04 rn40 explica permisos, pide ubicación y cámara juntas, suma sello con fecha en hora de Argentina y pasa axe', async () => {
    const scanLocation = Promise.withResolvers<GeolocationPosition>();
    const getPosition = mockGeolocation(makePosition(15), scanLocation.promise);

    let capturedIdempotency: string | null = null;
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), ({ request }) => {
        capturedIdempotency = request.headers.get('Idempotency-Key');
        return HttpResponse.json(
          checkoutVisitResponseSchema.parse({
            visitId: '00000000-0000-4000-8000-000000000010',
            stampId: '00000000-0000-4000-8000-000000000020',
            businessDate: '2026-12-11',
            // RN-40: 01:30 UTC del 12 de marzo es todavía 11 de marzo en Argentina (UTC-3).
            stampExpiresAt: '2027-03-12T01:30:00.000Z',
          }),
          { status: 201 },
        );
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const user = userEvent.setup({ delay: null });
    const FakeScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
    const { container } = renderWithSession(
      <ScanMerchantQrScreen ScannerComponent={FakeScanner} />,
      signedInTab(),
    );

    // 1) Paso previo: explica para qué son los permisos y no pide ninguno todavía.
    await screen.findByRole('heading', { level: 1, name: 'Escaneá el QR de la caja' });
    expect(screen.getByText('"Cobrar con sello"')).toBeTruthy();
    expect(
      screen.getByText('Vamos a usar tu cámara y tu ubicación solo mientras escaneás el QR.'),
    ).toBeTruthy();
    expect(screen.queryByText('Simular QR')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'No puedo escanear: mostrar mi QR' }).getAttribute('href'),
    ).toBe('/mi-qr');
    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/');
    expect(getPosition).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);

    // 2) Activar pide la ubicación y, con ella, abre la cámara y avisa que está activada.
    await user.click(screen.getByRole('button', { name: 'Activar cámara y ubicación' }));
    await screen.findByRole('button', { name: 'Simular QR' });
    expect(getPosition).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Ubicación activada.')).toBeTruthy();
    expect(
      screen.getByText('La usamos solo para confirmar que estás en el comercio. No la guardamos.'),
    ).toBeTruthy();
    await expectNoAxeViolations(container);

    // 3) Paso submitting mientras espera la lectura nueva del GPS + axe.
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));
    await screen.findByRole('heading', { level: 1, name: 'Confirmando tu visita' });
    // #220: sin selector mientras se confirma la visita.
    expect(screen.queryByRole('navigation', { name: 'Método para sumar el sello' })).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Validando ubicación y QR…');
    await expectNoAxeViolations(container);

    // 4) Resuelve GPS → POST /visits/scan → éxito con fecha en hora de Argentina.
    await act(async () => {
      scanLocation.resolve(makePosition(15));
      await Promise.resolve();
    });

    await screen.findByRole('heading', { level: 1, name: 'Sumaste un sello' });
    expect(screen.getByRole('status').textContent).toBe('Sumaste un sello');
    expect(container.textContent).toContain('Vence el');
    expect(container.textContent).toContain('Vence el 11 mar 2027.');
    expect(getPosition).toHaveBeenCalledTimes(2);
    expect(capturedIdempotency).toBeTruthy();

    await expectNoAxeViolations(container);
  });

  it('#220 muestra el selector con "Escanear" marcado', async () => {
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    renderWithSession(<ScanMerchantQrScreen />, signedInTab());

    await screen.findByRole('heading', { level: 1, name: 'Escaneá el QR de la caja' });
    const nav = screen.getByRole('navigation', { name: 'Método para sumar el sello' });
    const current = within(nav).getByRole('link', { name: 'Escanear' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Mi QR' }).getAttribute('href')).toBe('/mi-qr');
  });

  it('rn04 pide la ubicación primero y la cámara después, nunca a la vez', async () => {
    const permission = Promise.withResolvers<GeolocationPosition>();
    const getPosition = mockGeolocation(permission.promise);
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const { SpyScanner, mounted } = createSpyScanner();
    const user = userEvent.setup({ delay: null });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={SpyScanner} />, signedInTab());

    const button = await screen.findByRole('button', { name: 'Activar cámara y ubicación' });
    expect(mounted).not.toHaveBeenCalled();

    await user.click(button);
    expect(getPosition).toHaveBeenCalledTimes(1);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(mounted).not.toHaveBeenCalled();

    await act(async () => {
      permission.resolve(makePosition(15));
      await Promise.resolve();
    });
    await screen.findByRole('button', { name: 'Simular QR' });
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('rn04 rnf09 al leer el QR toma una lectura nueva y esa es la que viaja a la API', async () => {
    const getPosition = mockGeolocation(makePosition(30, -34.1), makePosition(12, -34.7));
    let body: { location: { lat: number; accuracy: number } } | null = null;
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), async ({ request }) => {
        body = (await request.json()) as typeof body;
        return problem(409, 'already_visited_today');
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });
    const FakeScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={FakeScanner} />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(await screen.findByRole('button', { name: 'Simular QR' }));
    await screen.findByRole('heading', { level: 1, name: 'Ya sumaste el sello de hoy' });

    expect(getPosition).toHaveBeenCalledTimes(2);
    expect(body).toMatchObject({ location: { lat: -34.7, accuracy: 12 } });
  });

  it('rn04 si la ubicación se revoca antes de enviar, no llama a la API', async () => {
    mockGeolocation(makePosition(15), { code: 1 });
    let scanRequests = 0;
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () => {
        scanRequests += 1;
        return problem(500, 'internal_error');
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });
    const FakeScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={FakeScanner} />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(await screen.findByRole('button', { name: 'Simular QR' }));

    const alert = await screen.findByRole('alert');
    within(alert).getByRole('heading', { level: 1, name: 'Activá la ubicación precisa' });
    expect(scanRequests).toBe(0);
  });

  it('rn04 "Probar de nuevo" sin ubicación vuelve a pedir los permisos y abre la cámara', async () => {
    const getPosition = mockGeolocation({ code: 1 }, makePosition(15));
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const { SpyScanner, mounted } = createSpyScanner();
    const user = userEvent.setup({ delay: null });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={SpyScanner} />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await screen.findByRole('heading', { level: 1, name: 'Activá la ubicación precisa' });
    expect(mounted).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    await screen.findByRole('button', { name: 'Simular QR' });
    expect(getPosition).toHaveBeenCalledTimes(2);
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'rn04',
      403,
      'outside_geofence',
      'Parece que no estás en el comercio',
      'Mostrar mi QR a la caja',
      '/mi-qr',
    ],
    [
      'rn04',
      400,
      'inaccurate_location',
      'Activá la ubicación precisa',
      'Mostrar mi QR a la caja',
      '/mi-qr',
    ],
    ['rn02', 409, 'already_visited_today', 'Ya sumaste el sello de hoy', 'Volver al inicio', '/'],
    ['rn03', 400, 'invalid_qr', 'Ese QR ya no sirve', 'Mostrar mi QR', '/mi-qr'],
    ['rn03', 409, 'qr_used', 'Ese QR ya no sirve', 'Mostrar mi QR', '/mi-qr'],
    [
      'rn08',
      403,
      'member_cannot_earn',
      'No podés sumar sellos en tu comercio',
      'Volver al inicio',
      '/',
    ],
    ['rn24', 404, 'not_found', 'No pudimos sumar el sello', 'Mostrar mi QR', '/mi-qr'],
    ['rnf08', 422, 'idempotency_conflict', 'No pudimos sumar el sello', 'Mostrar mi QR', '/mi-qr'],
    ['rnf08', 503, 'checkout_unavailable', 'No pudimos sumar el sello', 'Mostrar mi QR', '/mi-qr'],
  ])(
    '%s muestra el mensaje y salida correcta dentro del alert ante %s (%s)',
    async (_rule, status, code, expectedHeading, expectedLinkLabel, expectedLinkHref) => {
      mockGeolocationSuccess(15);
      server.use(
        http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () => problem(status, code)),
      );
      serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

      const user = userEvent.setup({ delay: null });
      const FakeScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
      const { container } = renderWithSession(
        <ScanMerchantQrScreen ScannerComponent={FakeScanner} />,
        signedInTab(),
      );

      await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
      await user.click(screen.getByRole('button', { name: 'Simular QR' }));

      await screen.findByRole('heading', { level: 1, name: expectedHeading });
      // Los errores se anuncian como alert; los avisos (ya sumaste, miembro del comercio), no.
      const isNotice = code === 'already_visited_today' || code === 'member_cannot_earn';
      expect(screen.queryByRole('alert') !== null).toBe(!isNotice);
      if (code === 'not_found') {
        screen.getByText('No encontramos este comercio.');
      }
      expect(screen.getByRole('link', { name: expectedLinkLabel }).getAttribute('href')).toBe(
        expectedLinkHref,
      );

      if (code === 'outside_geofence' || code === 'not_found') {
        await expectNoAxeViolations(container);
      }
    },
  );

  it('permite reintentar tras un rechazo y genera una nueva Idempotency-Key', async () => {
    mockGeolocationSuccess(15);
    const seenKeys: (string | null)[] = [];
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), ({ request }) => {
        seenKeys.push(request.headers.get('Idempotency-Key'));
        if (seenKeys.length === 1) {
          return problem(400, 'invalid_qr');
        }
        return HttpResponse.json(
          checkoutVisitResponseSchema.parse({
            visitId: '00000000-0000-4000-8000-000000000010',
            stampId: '00000000-0000-4000-8000-000000000020',
            businessDate: '2026-12-11',
            stampExpiresAt: '2027-03-11T17:00:00.000Z',
          }),
          { status: 201 },
        );
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const user = userEvent.setup({ delay: null });
    const FakeScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={FakeScanner} />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));
    await screen.findByRole('heading', { level: 1, name: 'Ese QR ya no sirve' });

    await user.click(screen.getByRole('button', { name: 'Escanear otra vez' }));
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));
    await screen.findByRole('heading', { level: 1, name: 'Sumaste un sello' });

    expect(seenKeys).toHaveLength(2);
    expect(seenKeys[0]).toBeTruthy();
    expect(seenKeys[1]).toBeTruthy();
    expect(seenKeys[0]).not.toBe(seenKeys[1]);
  });

  it('evita duplicar el pedido ante un doble disparo rápido del lector (rn02)', async () => {
    const pendingGeo = Promise.withResolvers<GeolocationPosition>();
    mockGeolocation(makePosition(10), pendingGeo.promise);

    let scanRequests = 0;
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () => {
        scanRequests += 1;
        return HttpResponse.json(
          checkoutVisitResponseSchema.parse({
            visitId: '00000000-0000-4000-8000-000000000010',
            stampId: '00000000-0000-4000-8000-000000000020',
            businessDate: '2026-12-11',
            stampExpiresAt: '2027-03-11T17:00:00.000Z',
          }),
          { status: 201 },
        );
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const user = userEvent.setup({ delay: null });
    const DoubleScanner = createFakeScanner({ kind: 'double-detect', value: validMerchantQr });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={DoubleScanner} />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(screen.getByRole('button', { name: 'Simular doble QR' }));

    await act(async () => {
      pendingGeo.resolve(makePosition(10));
      await Promise.resolve();
    });
    await screen.findByRole('heading', { level: 1, name: 'Sumaste un sello' });
    expect(scanRequests).toBe(1);
  });

  it('rnf09 si se sale de la pantalla mientras espera el GPS del escaneo, no envía nada a la API', async () => {
    const scanLocation = Promise.withResolvers<GeolocationPosition>();
    mockGeolocation(makePosition(10), scanLocation.promise);
    let scanRequests = 0;
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () => {
        scanRequests += 1;
        return problem(500, 'internal_error');
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });
    const FakeScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
    const view = renderWithSession(
      <ScanMerchantQrScreen ScannerComponent={FakeScanner} />,
      signedInTab(),
    );

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(await screen.findByRole('button', { name: 'Simular QR' }));
    view.unmount();

    await act(async () => {
      scanLocation.resolve(makePosition(10));
      await Promise.resolve();
    });
    // Se deja correr la red antes de contar: si pidiera, el pedido llegaría a MSW en esos ciclos.
    await flushSession();
    await flushSession();
    expect(scanRequests).toBe(0);
  });

  it.each([
    ['denied', 'Necesitamos permiso para la cámara'],
    ['unavailable', 'No pudimos abrir la cámara'],
  ] as const)('ofrece mostrar mi QR si la cámara reporta %s', async (reason, expectedHeading) => {
    mockGeolocationSuccess();
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });

    const CameraErrorScanner = createFakeScanner({ kind: 'error', reason });
    renderWithSession(
      <ScanMerchantQrScreen ScannerComponent={CameraErrorScanner} />,
      signedInTab(),
    );

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(screen.getByRole('button', { name: 'Simular error de cámara' }));

    const alert = await screen.findByRole('alert');
    within(alert).getByRole('heading', { level: 1, name: expectedHeading });
    expect(screen.getByRole('link', { name: 'Mostrar mi QR a la caja' }).getAttribute('href')).toBe(
      '/mi-qr',
    );
  });

  it.each([
    ['denegada', { code: 1 as const }],
    ['indisponible', { code: 2 as const }],
    ['timeout', { code: 3 as const }],
    ['sin soporte', null],
  ])(
    'rn04 ofrece mostrar mi QR cuando la ubicación falla (%s), sin abrir la cámara ni llamar a la API',
    async (_label, failure) => {
      if (failure === null) {
        setGeolocation(undefined);
      } else {
        mockGeolocation(failure);
      }
      let scanRequests = 0;
      server.use(
        http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () => {
          scanRequests += 1;
          return problem(500, 'internal_error');
        }),
      );
      serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
      const user = userEvent.setup({ delay: null });

      const { SpyScanner, mounted } = createSpyScanner();
      renderWithSession(<ScanMerchantQrScreen ScannerComponent={SpyScanner} />, signedInTab());

      await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));

      const alert = await screen.findByRole('alert');
      within(alert).getByRole('heading', { level: 1, name: 'Activá la ubicación precisa' });
      expect(
        screen.getByRole('link', { name: 'Mostrar mi QR a la caja' }).getAttribute('href'),
      ).toBe('/mi-qr');
      expect(mounted).not.toHaveBeenCalled();
      expect(scanRequests).toBe(0);
    },
  );

  it.each([
    ['URL externa', 'https://otra-cosa.com'],
    ['QR del cliente', customerQr],
  ])('rechaza %s sin tomar otra ubicación ni llamar a la API', async (_label, qrValue) => {
    const getPosition = mockGeolocationSuccess();
    let scanRequests = 0;
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () => {
        scanRequests += 1;
        return problem(500, 'internal_error');
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });

    const FakeScanner = createFakeScanner({ kind: 'detect', value: qrValue });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={FakeScanner} />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));

    const alert = await screen.findByRole('alert');
    within(alert).getByRole('heading', {
      level: 1,
      name: 'Ese QR no es de un comercio de Cartio',
    });
    expect(screen.getByRole('link', { name: 'Mostrar mi QR' }).getAttribute('href')).toBe('/mi-qr');
    // Solo la del permiso: al leer un QR que no es de Cartio no se toma otra lectura.
    expect(getPosition).toHaveBeenCalledTimes(1);
    expect(scanRequests).toBe(0);
  });

  it('rn04 "Probar de nuevo" tras un error de cámara vuelve a pedir los permisos y reabre el lector', async () => {
    const getPosition = mockGeolocationSuccess();
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });
    const CameraErrorScanner = createFakeScanner({ kind: 'error', reason: 'denied' });
    renderWithSession(
      <ScanMerchantQrScreen ScannerComponent={CameraErrorScanner} />,
      signedInTab(),
    );

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(await screen.findByRole('button', { name: 'Simular error de cámara' }));
    await screen.findByRole('heading', { level: 1, name: 'Necesitamos permiso para la cámara' });
    expect(getPosition).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    await screen.findByRole('button', { name: 'Simular error de cámara' });
    expect(getPosition).toHaveBeenCalledTimes(2);
  });

  it('rn04 "Probar de nuevo" lejos del comercio reabre el lector sin pedir los permisos otra vez', async () => {
    const getPosition = mockGeolocationSuccess(15);
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () =>
        problem(403, 'outside_geofence'),
      ),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });
    const FakeScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={FakeScanner} />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y ubicación' }));
    await user.click(await screen.findByRole('button', { name: 'Simular QR' }));
    await screen.findByRole('heading', { level: 1, name: 'Parece que no estás en el comercio' });
    // Una lectura por el permiso y otra por el escaneo.
    expect(getPosition).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: 'Probar de nuevo' }));

    await screen.findByRole('button', { name: 'Simular QR' });
    expect(getPosition).toHaveBeenCalledTimes(2);
  });

  it('rn04 un doble toque en "Activar cámara y ubicación" pide la ubicación una sola vez', async () => {
    const permission = Promise.withResolvers<GeolocationPosition>();
    const getPosition = mockGeolocation(permission.promise);
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const { SpyScanner, mounted } = createSpyScanner();
    const user = userEvent.setup({ delay: null });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={SpyScanner} />, signedInTab());

    const button = await screen.findByRole('button', { name: 'Activar cámara y ubicación' });
    await user.click(button);
    await user.click(button);

    expect(getPosition).toHaveBeenCalledTimes(1);
    await act(async () => {
      permission.resolve(makePosition(15));
      await Promise.resolve();
    });
    await screen.findByRole('button', { name: 'Simular QR' });
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('rn22 muestra aviso de verificación sin pedir cámara ni ubicación cuando el email no está verificado', async () => {
    const getPosition = mockGeolocationSuccess();
    serveProfile(buildProfile({ emailVerified: false, role: 'customer' }));
    const { container } = renderWithSession(<ScanMerchantQrScreen />, signedInTab());

    await screen.findByRole('heading', { level: 1, name: 'Verificá tu email para continuar' });
    screen.getByRole('button', { name: 'Reenviar el enlace' });
    expect(screen.queryByRole('button', { name: 'Activar cámara y ubicación' })).toBeNull();
    expect(getPosition).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it('rn27 bloquea a administradores sin ofrecer el escaneo ni pedir permisos', async () => {
    const getPosition = mockGeolocationSuccess();
    serveProfile(buildProfile({ emailVerified: true, role: 'admin' }));
    const { container } = renderWithSession(<ScanMerchantQrScreen />, signedInTab());

    await screen.findByText('Esta pantalla es solo para clientes.');
    expect(screen.getByRole('link', { name: 'Cerrar' }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('button', { name: 'Activar cámara y ubicación' })).toBeNull();
    expect(getPosition).not.toHaveBeenCalled();
    expect(screen.queryByRole('navigation', { name: 'Método para sumar el sello' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('sin sesión redirige a /ingresar con next=/escanear desde la página', async () => {
    window.history.replaceState({}, '', '/escanear');
    renderWithSession(<ScanMerchantQrPage />);

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/ingresar?next=%2Fescanear'));
    await flushSession();
  });
});
