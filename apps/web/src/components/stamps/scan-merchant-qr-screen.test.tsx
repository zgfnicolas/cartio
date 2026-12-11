import { checkoutVisitResponseSchema } from '@cartio/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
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

function makePosition(accuracy = 20): GeolocationPosition {
  return {
    coords: {
      latitude: -34.6037,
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

function mockGeolocationSuccess(accuracy = 20) {
  const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>((success) => {
    success(makePosition(accuracy));
  });
  setGeolocation({
    getCurrentPosition,
    watchPosition: vi.fn(),
    clearWatch: vi.fn(),
  });
  return getCurrentPosition;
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
    await expectNoAxeViolations(container);

    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('heading', { level: 1, name: 'Escaneá el QR de la caja' });
  });

  it('rn01 rn04 rn40 explica permisos, muestra estado submitting, suma sello con fecha en hora de Argentina y pasa axe', async () => {
    const pendingGeo = Promise.withResolvers<GeolocationPosition>();
    const getPosition = vi.fn<Geolocation['getCurrentPosition']>((success) => {
      void pendingGeo.promise.then(success);
    });
    setGeolocation({
      getCurrentPosition: getPosition,
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    });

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

    // 1) Explicación previa sin pedir ubicación todavía.
    await screen.findByRole('heading', { level: 1, name: 'Escaneá el QR de la caja' });
    screen.getByText('Cámara');
    screen.getByText('Ubicación precisa');
    expect(
      screen.getByRole('link', { name: 'No puedo escanear: mostrar mi QR' }).getAttribute('href'),
    ).toBe('/mi-qr');
    expect(getPosition).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);

    // 2) Paso scanning + axe.
    await user.click(screen.getByRole('button', { name: 'Activar cámara y escanear' }));
    await expectNoAxeViolations(container);

    // 3) Paso submitting mientras espera GPS + axe.
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));
    await screen.findByRole('heading', { level: 1, name: 'Confirmando tu visita' });
    expect(screen.getByRole('status').textContent).toBe('Validando ubicación y QR…');
    await expectNoAxeViolations(container);

    // 4) Resuelve GPS → POST /visits/scan → éxito con fecha en hora de Argentina.
    await act(async () => {
      pendingGeo.resolve(makePosition(15));
      await Promise.resolve();
    });

    await screen.findByRole('heading', { level: 1, name: 'Sello sumado' });
    expect(screen.getByRole('status').textContent).toBe('Sello sumado');
    expect(container.textContent).toContain('Vence el');
    expect(container.textContent).toContain('11');
    expect(container.textContent).not.toContain('12 mar');
    expect(getPosition).toHaveBeenCalledTimes(1);
    expect(capturedIdempotency).toBeTruthy();

    await expectNoAxeViolations(container);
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

      await user.click(await screen.findByRole('button', { name: 'Activar cámara y escanear' }));
      await user.click(screen.getByRole('button', { name: 'Simular QR' }));

      const alert = await screen.findByRole('alert');
      within(alert).getByRole('heading', { level: 1, name: expectedHeading });
      if (code === 'not_found') {
        within(alert).getByText('No encontramos este comercio.');
      }
      expect(
        within(alert).getByRole('link', { name: expectedLinkLabel }).getAttribute('href'),
      ).toBe(expectedLinkHref);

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

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y escanear' }));
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));
    await screen.findByRole('heading', { level: 1, name: 'Ese QR ya no sirve' });

    await user.click(screen.getByRole('button', { name: 'Escanear otra vez' }));
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));
    await screen.findByRole('heading', { level: 1, name: 'Sello sumado' });

    expect(seenKeys).toHaveLength(2);
    expect(seenKeys[0]).toBeTruthy();
    expect(seenKeys[1]).toBeTruthy();
    expect(seenKeys[0]).not.toBe(seenKeys[1]);
  });

  it('evita duplicar el pedido ante un doble disparo rápido del lector y aborta si se desmonta esperando GPS (rnf09)', async () => {
    const pendingGeo = Promise.withResolvers<GeolocationPosition>();
    setGeolocation({
      getCurrentPosition: vi.fn<Geolocation['getCurrentPosition']>((success) => {
        void pendingGeo.promise.then(success);
      }),
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    });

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

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y escanear' }));
    await user.click(screen.getByRole('button', { name: 'Simular doble QR' }));

    await act(async () => {
      pendingGeo.resolve(makePosition(10));
      await Promise.resolve();
    });
    await screen.findByRole('heading', { level: 1, name: 'Sello sumado' });
    expect(scanRequests).toBe(1);

    // Segundo escenario: desmonta mientras espera GPS → no envía coordenadas a la API.
    const unmountGeo = Promise.withResolvers<GeolocationPosition>();
    setGeolocation({
      getCurrentPosition: vi.fn<Geolocation['getCurrentPosition']>((success) => {
        void unmountGeo.promise.then(success);
      }),
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    });
    const SingleScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
    const second = renderWithSession(
      <ScanMerchantQrScreen ScannerComponent={SingleScanner} />,
      signedInTab(),
    );

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y escanear' }));
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));
    second.unmount();

    await act(async () => {
      unmountGeo.resolve(makePosition(10));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(scanRequests).toBe(1);
  });

  it.each([
    ['denied', 'Necesitamos permiso para la cámara'],
    ['unavailable', 'No pudimos abrir la cámara'],
  ] as const)('ofrece mostrar mi QR si la cámara reporta %s', async (reason, expectedHeading) => {
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });

    const CameraErrorScanner = createFakeScanner({ kind: 'error', reason });
    renderWithSession(
      <ScanMerchantQrScreen ScannerComponent={CameraErrorScanner} />,
      signedInTab(),
    );

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y escanear' }));
    await user.click(screen.getByRole('button', { name: 'Simular error de cámara' }));

    const alert = await screen.findByRole('alert');
    within(alert).getByRole('heading', { level: 1, name: expectedHeading });
    expect(
      within(alert).getByRole('link', { name: 'Mostrar mi QR a la caja' }).getAttribute('href'),
    ).toBe('/mi-qr');
  });

  it.each([
    ['denegada', 1],
    ['indisponible', 2],
    ['timeout', 3],
    ['sin soporte', null],
  ] as const)(
    'rn04 ofrece mostrar mi QR cuando la ubicación falla (%s) sin llamar a la API',
    async (_label, errorCode) => {
      if (errorCode === null) {
        setGeolocation(undefined);
      } else {
        setGeolocation({
          getCurrentPosition: (_ok, fail) =>
            fail?.({
              code: errorCode,
              message: '',
              PERMISSION_DENIED: 1,
              POSITION_UNAVAILABLE: 2,
              TIMEOUT: 3,
            }),
          watchPosition: vi.fn(),
          clearWatch: vi.fn(),
        });
      }
      serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
      const user = userEvent.setup({ delay: null });

      const FakeScanner = createFakeScanner({ kind: 'detect', value: validMerchantQr });
      renderWithSession(<ScanMerchantQrScreen ScannerComponent={FakeScanner} />, signedInTab());

      await user.click(await screen.findByRole('button', { name: 'Activar cámara y escanear' }));
      await user.click(screen.getByRole('button', { name: 'Simular QR' }));

      const alert = await screen.findByRole('alert');
      within(alert).getByRole('heading', { level: 1, name: 'Activá la ubicación precisa' });
      expect(
        within(alert).getByRole('link', { name: 'Mostrar mi QR a la caja' }).getAttribute('href'),
      ).toBe('/mi-qr');
    },
  );

  it.each([
    ['URL externa', 'https://otra-cosa.com'],
    ['QR del cliente', customerQr],
  ])('rechaza %s sin pedir ubicación ni llamar a la API', async (_label, qrValue) => {
    const getPosition = mockGeolocationSuccess();
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));
    const user = userEvent.setup({ delay: null });

    const FakeScanner = createFakeScanner({ kind: 'detect', value: qrValue });
    renderWithSession(<ScanMerchantQrScreen ScannerComponent={FakeScanner} />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Activar cámara y escanear' }));
    await user.click(screen.getByRole('button', { name: 'Simular QR' }));

    const alert = await screen.findByRole('alert');
    within(alert).getByRole('heading', {
      level: 1,
      name: 'Ese QR no es de un comercio de Cartio',
    });
    expect(within(alert).getByRole('link', { name: 'Mostrar mi QR' }).getAttribute('href')).toBe(
      '/mi-qr',
    );
    expect(getPosition).not.toHaveBeenCalled();
  });

  it('rn22 muestra aviso de verificación sin pedir cámara ni ubicación cuando el email no está verificado', async () => {
    const getPosition = mockGeolocationSuccess();
    serveProfile(buildProfile({ emailVerified: false, role: 'customer' }));
    const { container } = renderWithSession(<ScanMerchantQrScreen />, signedInTab());

    await screen.findByRole('button', { name: 'Reenviar el enlace' });
    expect(screen.queryByRole('button', { name: 'Activar cámara y escanear' })).toBeNull();
    expect(getPosition).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it('rn27 bloquea a administradores sin ofrecer el escaneo ni pedir permisos', async () => {
    const getPosition = mockGeolocationSuccess();
    serveProfile(buildProfile({ emailVerified: true, role: 'admin' }));
    const { container } = renderWithSession(<ScanMerchantQrScreen />, signedInTab());

    await screen.findByText('Esta pantalla es solo para clientes.');
    expect(screen.queryByRole('button', { name: 'Activar cámara y escanear' })).toBeNull();
    expect(getPosition).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it('sin sesión redirige a /ingresar con next=/escanear desde la página', async () => {
    window.history.replaceState({}, '', '/escanear');
    renderWithSession(<ScanMerchantQrPage />);

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/ingresar?next=%2Fescanear'));
    await flushSession();
  });
});
