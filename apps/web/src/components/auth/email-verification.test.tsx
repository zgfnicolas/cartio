import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import EmailVerificationPage, { metadata } from '../../../app/verificar-email/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import {
  apiUrl,
  createTab,
  fakeAccessToken,
  renderWithSession,
  sessionResponse,
} from '../../../test/session';
import { stubServerActionApi } from '../../../test/server-actions';

const setCookie = vi.fn();
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ set: setCookie }),
}));

stubServerActionApi();

const validToken = 'Ab3_-'.repeat(8) + 'xyz';
const expiredHeading = 'Este enlace venció o ya se usó';

afterEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
});

function openLink(hash = `#token=${validToken}`) {
  history.replaceState(null, '', `/verificar-email${hash}`);
}

async function choosePassword(newPassword: string, confirmation: string) {
  const user = userEvent.setup({ delay: null });
  const fields = [
    [screen.getByLabelText('Contraseña nueva'), newPassword],
    [screen.getByLabelText('Repetí la contraseña'), confirmation],
  ] as const;
  for (const [field, value] of fields) {
    await user.clear(field);
    if (value) await user.type(field, value);
  }
  await user.click(screen.getByRole('button', { name: 'Crear mi cuenta' }));
}

const errorOf = (field: HTMLElement) =>
  (field.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

// Pantallas completas: escriben en varios campos y corren axe, que en jsdom es lento. Con la
// máquina cargada (el CI, la API con Testcontainers en paralelo) 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('/verificar-email', screenTimeout, () => {
  it('no se indexa: el enlace del mail lleva el token', () => {
    expect(metadata.robots).toEqual({ index: false });
  });

  it('valida sin ir a la red: largo mínimo y confirmación distinta', async () => {
    // Sin handler de verify-email: si saliera el pedido, el test falla.
    openLink();
    const { container } = renderWithSession(<EmailVerificationPage />);
    await screen.findByRole('heading', { level: 1, name: 'Creá tu contraseña' });
    screen.getByText(/Es la que vas a usar para ingresar a Cartio/);
    await expectNoAxeViolations(container);
    const newPassword = screen.getByLabelText('Contraseña nueva');
    const confirmation = screen.getByLabelText('Repetí la contraseña');

    await choosePassword('corta', 'corta');
    await waitFor(() => expect(newPassword.getAttribute('aria-invalid')).toBe('true'));
    expect(errorOf(newPassword)).toContain('Usá al menos 10 caracteres');
    expect(document.activeElement).toBe(newPassword);

    await choosePassword('una-clave-larga', 'otra-clave-larga');
    await waitFor(() => expect(confirmation.getAttribute('aria-invalid')).toBe('true'));
    expect(errorOf(confirmation)).toBe('Las contraseñas no coinciden');
  });

  it('rn22 verifica con la contraseña elegida, inicia sesión con el email devuelto y deja la cuenta lista', async () => {
    openLink();
    const bodies: unknown[] = [];
    const logins: unknown[] = [];
    server.use(
      http.post(apiUrl('/auth/verify-email'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ email: 'juan@example.test' });
      }),
      http.post(apiUrl('/auth/login'), async ({ request }) => {
        logins.push(await request.json());
        return sessionResponse(fakeAccessToken('usuario-nuevo'));
      }),
    );
    const tab = createTab();
    tab.session.setAccessToken('token-viejo');
    tab.hint.set();
    const { container } = renderWithSession(<EmailVerificationPage />, tab);
    await screen.findByLabelText('Contraseña nueva');
    expect(location.hash).toBe('');
    // Una cuenta nueva no tiene sesiones que cerrar: el aviso no aplica.
    expect(screen.queryByText(/se cierran todas tus sesiones/)).toBeNull();

    await choosePassword('una-clave-larga', 'una-clave-larga');

    const heading = await screen.findByRole('heading', { level: 1, name: 'Tu cuenta está lista' });
    expect(bodies).toEqual([{ token: validToken, newPassword: 'una-clave-larga' }]);
    expect(logins).toEqual([{ email: 'juan@example.test', password: 'una-clave-larga' }]);
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole('link', { name: 'Ir a los comercios' }).getAttribute('href')).toBe(
      '/comercios',
    );
    expect(tab.session.getAccessToken()).not.toBe('token-viejo');
    expect(tab.session.getAccessToken()).not.toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn22 si falla el ingreso la cuenta igual quedó lista y se ingresa a mano', async () => {
    openLink();
    server.use(
      http.post(apiUrl('/auth/verify-email'), () =>
        HttpResponse.json({ email: 'juan@example.test' }),
      ),
      http.post(apiUrl('/auth/login'), () => problem(503, 'service_unavailable')),
    );
    renderWithSession(<EmailVerificationPage />);
    await screen.findByLabelText('Contraseña nueva');

    await choosePassword('una-clave-larga', 'una-clave-larga');

    await screen.findByRole('heading', { level: 1, name: 'Tu cuenta está lista' });
    screen.getByText(/Ingresá con tu email y la contraseña que elegiste/);
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe('/ingresar');
  });

  it('rn22 si la API devuelve un cuerpo sin email lo trata como un error y deja reintentar', async () => {
    openLink();
    server.use(http.post(apiUrl('/auth/verify-email'), () => HttpResponse.json({})));
    renderWithSession(<EmailVerificationPage />);
    await screen.findByLabelText('Contraseña nueva');

    await choosePassword('una-clave-larga', 'una-clave-larga');

    await screen.findByRole('alert');
    screen.getByRole('button', { name: 'Crear mi cuenta' });
  });

  it('rn22 con un enlace vencido o usado (400) deja pedir otro enlace por email', async () => {
    openLink();
    const resent: unknown[] = [];
    server.use(
      http.post(apiUrl('/auth/verify-email'), () => problem(400, 'invalid_email_verification')),
      http.post(apiUrl('/auth/resend-verification'), async ({ request }) => {
        resent.push(await request.json());
        return HttpResponse.json({ message: 'Revisá tu email para continuar' }, { status: 202 });
      }),
    );
    const { container } = renderWithSession(<EmailVerificationPage />);
    await screen.findByLabelText('Contraseña nueva');

    await choosePassword('una-clave-larga', 'una-clave-larga');

    const heading = await screen.findByRole('heading', { level: 1, name: expiredHeading });
    expect(document.activeElement).toBe(heading);
    await expectNoAxeViolations(container);

    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: 'Mandar un enlace nuevo' }));
    expect(resent).toEqual([]);
    screen.getByText('Ingresá un email válido, como nombre@ejemplo.com');

    await user.type(screen.getByLabelText('Email'), 'Juan@Example.test');
    await user.click(screen.getByRole('button', { name: 'Mandar un enlace nuevo' }));
    await screen.findByText('Si el email es correcto, te mandamos un enlace nuevo.');
    expect(resent).toEqual([{ email: 'juan@example.test' }]);
  });

  it('con otro error lo muestra arriba del formulario y deja reintentar', async () => {
    openLink();
    server.use(http.post(apiUrl('/auth/verify-email'), () => problem(503, 'service_unavailable')));
    renderWithSession(<EmailVerificationPage />);
    await screen.findByLabelText('Contraseña nueva');

    await choosePassword('una-clave-larga', 'una-clave-larga');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'El servicio no está disponible. Probá de nuevo en un momento',
    );
    screen.getByRole('button', { name: 'Crear mi cuenta' });
  });

  it.each([
    ['sin token', ''],
    ['con un token mal formado', '#token=no-sirve'],
  ])('%s explica que el enlace no sirve, sin ir a la API', async (_, hash) => {
    // Sin handler de verify-email: si saliera el pedido, el test falla.
    openLink(hash);
    const { container } = renderWithSession(<EmailVerificationPage />);

    await screen.findByRole('heading', { level: 1, name: expiredHeading });
    expect(screen.queryByLabelText('Contraseña nueva')).toBeNull();
    screen.getByRole('button', { name: 'Mandar un enlace nuevo' });
    expect(location.hash).toBe('');
    await expectNoAxeViolations(container);
  });
});
