import { customerQrResponseSchema } from '@cartio/shared';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import MyQrPage from '../../../app/mi-qr/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';
import { CUSTOMER_QR_REFRESH_MS } from '@/lib/stamps/use-customer-qr';
import { MyQrScreen } from './my-qr-screen';

const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

beforeEach(() => {
  replaceMock.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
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

describe('MyQrScreen y /mi-qr', screenTimeout, () => {
  it('rn03 muestra QR SVG, cuenta regresiva, no expone el token y renueva a los 30 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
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

    await screen.findByRole('heading', { level: 1, name: 'Mi QR' });
    await waitFor(() => expect(container.querySelector('svg[role="img"]')).toBeTruthy());

    const firstSvgHtml = container.querySelector('svg[role="img"]')?.outerHTML;
    expect(firstSvgHtml).toBeTruthy();
    // El token crudo nunca aparece como texto visible.
    expect(container.textContent).not.toContain('qr-secreto-1');
    screen.getByText('Sofía');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('30');

    // Avanza 5 segundos y descuenta la cuenta regresiva.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(screen.getByText('Se renueva en 25 s')).toBeTruthy();

    // Avanza el resto de los 30 s y renueva el token automáticamente.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CUSTOMER_QR_REFRESH_MS - 5_000);
    });

    await waitFor(() => expect(issued).toBeGreaterThanOrEqual(2));
    await waitFor(() =>
      expect(container.querySelector('svg[role="img"]')?.outerHTML).not.toBe(firstSvgHtml),
    );
    expect(screen.getByRole('status').textContent).toBe('QR renovado');

    vi.useRealTimers();
    await expectNoAxeViolations(container);
  });

  it('permite renovar manualmente con el botón "Renovar ahora"', async () => {
    let issued = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        issued += 1;
        return qrResponse(`manual-token-${issued}`);
      }),
    );
    serveProfile(buildProfile({ emailVerified: true, role: 'customer' }));

    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    await waitFor(() => expect(issued).toBe(1));
    const initialSvg = container.querySelector('svg[role="img"]')?.outerHTML;

    await user.click(screen.getByRole('button', { name: 'Renovar ahora' }));
    await waitFor(() => expect(issued).toBe(2));
    await waitFor(() =>
      expect(container.querySelector('svg[role="img"]')?.outerHTML).not.toBe(initialSvg),
    );
    expect(screen.getByRole('status').textContent).toBe('QR renovado');
  });

  it('rn22 muestra el aviso de verificación sin llamar a POST /me/qr y pasa axe', async () => {
    serveProfile(buildProfile({ emailVerified: false, role: 'customer' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    await screen.findByText(
      'Verificá tu email para sumar sellos, canjear, dejar reseñas y usar el asistente.',
    );
    screen.getByRole('button', { name: 'Reenviar el enlace' });
    expect(container.querySelector('svg[role="img"]')).toBeNull();

    await expectNoAxeViolations(container);
  });

  it('rn27 bloquea la emisión para administradores sin llamar a POST /me/qr', async () => {
    serveProfile(buildProfile({ emailVerified: true, role: 'admin' }));

    const { container } = renderWithSession(<MyQrScreen />, signedInTab());

    await screen.findByText('Esta pantalla es solo para clientes.');
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/');
    expect(container.querySelector('svg[role="img"]')).toBeNull();
  });

  it('muestra error en role="alert" y permite reintentar la generación del QR', async () => {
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

  it('sin sesión redirige a /ingresar con next=/mi-qr desde la página', async () => {
    window.history.replaceState({}, '', '/mi-qr');
    renderWithSession(<MyQrPage />);

    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith('/ingresar?next=%2Fmi-qr'));
    await flushSession();
  });
});
