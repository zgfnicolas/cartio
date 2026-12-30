import {
  forgotPasswordResponseSchema,
  merchantCategoryLeadersResponseSchema,
} from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import PasswordRecoveryPage from '../../../app/recuperar-contrasena/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { stubServerActionApi } from '../../../test/server-actions';

const setCookie = vi.fn();
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ set: setCookie }),
}));

stubServerActionApi();

const validToken = 'Ab3_-'.repeat(8) + 'xyz';
const neutralMessage = 'Si el email corresponde a una cuenta, te vamos a enviar un enlace';

beforeEach(() => {
  server.use(
    http.get(apiUrl('/merchants/category-leaders'), () =>
      HttpResponse.json(
        merchantCategoryLeadersResponseSchema.parse({
          categories: [],
          leaders: [],
          stampsPodium: [],
        }),
      ),
    ),
  );
});

afterEach(() => {
  setCookie.mockClear();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

function openLink(hash = `#token=${validToken}`) {
  history.replaceState(null, '', `/recuperar-contrasena${hash}`);
}

/** Captura el cuerpo de cada `POST` a `path` y responde con `respond`. */
function capturePost(path: string, respond: () => Response) {
  const bodies: unknown[] = [];
  server.use(
    http.post(apiUrl(path), async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
  );
  return bodies;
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
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
}

const errorOf = (field: HTMLElement) =>
  (field.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

// Pantallas completas: escriben en varios campos y corren axe, que en jsdom es lento. Con la
// máquina cargada (el CI, la API con Testcontainers en paralelo) 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('/recuperar-contrasena con el enlace del mail', screenTimeout, () => {
  it('valida sin ir a la red: largo mínimo y confirmación distinta', async () => {
    // Sin handler de reset-password: si saliera el pedido, el test falla.
    openLink();
    renderWithSession(<PasswordRecoveryPage />);
    const newPassword = await screen.findByLabelText('Contraseña nueva');
    const confirmation = screen.getByLabelText('Repetí la contraseña');

    await choosePassword('corta', 'corta');
    await waitFor(() => expect(newPassword.getAttribute('aria-invalid')).toBe('true'));
    expect(errorOf(newPassword)).toContain('Usá al menos 10 caracteres');
    expect(document.activeElement).toBe(newPassword);

    await choosePassword('una-clave-larga', 'otra-clave-larga');
    await waitFor(() => expect(confirmation.getAttribute('aria-invalid')).toBe('true'));
    expect(errorOf(confirmation)).toBe('Las contraseñas no coinciden');
    expect(newPassword.getAttribute('aria-invalid')).toBeNull();
  });

  it('guarda la contraseña sin mandar la confirmación, limpia la sesión local y ofrece ingresar', async () => {
    openLink();
    const bodies = capturePost(
      '/auth/reset-password',
      () => new HttpResponse(null, { status: 204 }),
    );
    const tab = createTab();
    tab.session.setAccessToken('token-viejo');
    tab.hint.set();
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });
    const { container } = renderWithSession(<PasswordRecoveryPage />, tab);
    await screen.findByLabelText('Contraseña nueva');
    expect(location.hash).toBe('');

    await choosePassword('una-clave-larga', 'una-clave-larga');

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Listo, ya tenés tu contraseña nueva',
    });
    expect(bodies).toEqual([{ token: validToken, newPassword: 'una-clave-larga' }]);
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe('/ingresar');
    expect(tab.session.getAccessToken()).toBeNull();
    expect(tab.hint.has()).toBe(false);
    expect(tab.queryClient.getQueryData(['me'])).toBeUndefined();
    expect(tab.posted).toEqual(['logout']);
    // RN-22: el Server Action borra las cookies de sesión que antes borraba la API.
    expect(setCookie.mock.calls.map(([name]) => name as string).sort()).toEqual([
      '__Host-cartio-session',
      '__Secure-refresh',
    ]);
    await expectNoAxeViolations(container);
  });

  it('rn22 con un enlace vencido o usado (400) ofrece pedir otro', async () => {
    openLink();
    server.use(
      http.post(apiUrl('/auth/reset-password'), () => problem(400, 'invalid_password_recovery')),
    );
    const user = userEvent.setup({ delay: null });
    renderWithSession(<PasswordRecoveryPage />);
    await screen.findByLabelText('Contraseña nueva');

    await choosePassword('una-clave-larga', 'una-clave-larga');
    // El título ya estaba: se espera el aviso del enlace vencido, que llega con la respuesta.
    const requestAnother = await screen.findByRole('button', { name: 'Pedir otro enlace' });
    const heading = screen.getByRole('heading', { name: 'Contraseña nueva' });
    expect(document.activeElement).toBe(heading);
    expect(setCookie).not.toHaveBeenCalled();
    await user.click(requestAnother);

    await screen.findByRole('heading', { name: 'Recuperar contraseña' });
    screen.getByLabelText('Email');
  });

  it('con otro error lo muestra arriba del formulario y deja reintentar', async () => {
    openLink();
    server.use(
      http.post(apiUrl('/auth/reset-password'), () => problem(503, 'service_unavailable')),
    );
    renderWithSession(<PasswordRecoveryPage />);
    await screen.findByLabelText('Contraseña nueva');

    await choosePassword('una-clave-larga', 'una-clave-larga');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'El servicio no está disponible. Probá de nuevo en un momento',
    );
    screen.getByRole('button', { name: 'Guardar' });
  });

  it('un token con forma inválida no va a la API y ofrece pedir otro', async () => {
    openLink('#token=no-sirve');
    renderWithSession(<PasswordRecoveryPage />);

    // 12c: el aviso de error con lo que dura el enlace.
    expect(
      (await screen.findByText('Este enlace venció o ya se usó.')).closest('[data-slot=banner]')
        ?.textContent,
    ).toBe('Este enlace venció o ya se usó. Pedí uno nuevo; dura 1 h.');

    await screen.findByRole('heading', { name: 'Contraseña nueva' });
    screen.getByRole('button', { name: 'Pedir otro enlace' });
    expect(location.hash).toBe('');
  });

  it('el formulario de contraseña nueva no tiene violaciones de accesibilidad', async () => {
    openLink();
    const { container } = renderWithSession(<PasswordRecoveryPage />);

    await screen.findByRole('heading', { level: 1, name: 'Contraseña nueva' });
    const newPassword = screen.getByLabelText('Contraseña nueva');
    // 12c: avisa antes de guardar que se cierran todas las sesiones.
    screen.getByText(
      'Al guardarla se cierran todas tus sesiones abiertas, en todos los dispositivos.',
    );
    expect(newPassword.getAttribute('autocomplete')).toBe('new-password');
    expect(screen.getByLabelText('Repetí la contraseña').getAttribute('autocomplete')).toBe(
      'new-password',
    );
    await expectNoAxeViolations(container);
  });
});

describe('/recuperar-contrasena sin enlace', screenTimeout, () => {
  it('pide el email y muestra el mensaje neutro de la API, exista o no el usuario', async () => {
    const bodies = capturePost('/auth/forgot-password', () =>
      HttpResponse.json(forgotPasswordResponseSchema.parse({ message: neutralMessage }), {
        status: 202,
      }),
    );
    const user = userEvent.setup({ delay: null });
    openLink('');
    const { container, unmount } = renderWithSession(<PasswordRecoveryPage />);
    await screen.findByRole('heading', { level: 1, name: 'Recuperar contraseña' });
    await screen.findByRole('complementary', { name: 'Comercios abiertos mejor puntuados' });
    await waitFor(() => expect(screen.queryByText('Cargando ganadores por categoría…')).toBeNull());
    // 12a: el límite de pedidos (RN-22) y la flecha de volver al ingreso.
    screen.getByText('Podés pedir el enlace hasta 3 veces por hora.');
    expect(screen.getByRole('link', { name: 'Volver al ingreso' }).getAttribute('href')).toBe(
      '/ingresar',
    );
    expect(screen.queryByRole('link', { name: 'Volver a ingresar' })).toBeNull();
    await expectNoAxeViolations(container);

    await user.type(screen.getByLabelText('Email'), ' Ana@Example.com');
    await user.click(screen.getByRole('button', { name: 'Mandar enlace' }));
    const heading = await screen.findByRole('heading', { name: 'Revisá tu correo' });
    const firstText = container.textContent;
    expect(document.activeElement).toBe(heading);
    screen.getByText(`${neutralMessage}.`);
    screen.getByText(/Revisá spam o promociones/);
    expect(screen.queryByRole('link', { name: 'Volver a ingresar' })).toBeNull();
    // 12b: "Mandar de nuevo" vuelve a pedir el enlace.
    await user.click(screen.getByRole('button', { name: 'Mandar de nuevo' }));
    await screen.findByRole('heading', { level: 1, name: 'Recuperar contraseña' });
    unmount();

    // Otro email, la misma respuesta: la pantalla no deja adivinar si el usuario existe.
    const second = renderWithSession(<PasswordRecoveryPage />);
    await waitFor(() => expect(screen.queryByText('Cargando ganadores por categoría…')).toBeNull());
    await user.type(await screen.findByLabelText('Email'), 'nadie@example.com');
    await user.click(screen.getByRole('button', { name: 'Mandar enlace' }));
    await screen.findByRole('heading', { name: 'Revisá tu correo' });

    expect(second.container.textContent).toBe(firstText);
    expect(bodies).toEqual([{ email: 'ana@example.com' }, { email: 'nadie@example.com' }]);
  });

  it('rnf08 con 429 muestra su mensaje', async () => {
    server.use(http.post(apiUrl('/auth/forgot-password'), () => problem(429, 'rate_limited')));
    const user = userEvent.setup({ delay: null });
    renderWithSession(<PasswordRecoveryPage />);

    await user.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await user.click(screen.getByRole('button', { name: 'Mandar enlace' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
  });

  it('un email inválido se anuncia en el campo sin ir a la red', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithSession(<PasswordRecoveryPage />);
    const email = await screen.findByLabelText('Email');

    await user.type(email, 'ana@');
    await user.click(screen.getByRole('button', { name: 'Mandar enlace' }));

    await waitFor(() => expect(email.getAttribute('aria-invalid')).toBe('true'));
    expect(errorOf(email)).toBe('Ingresá un email válido, como nombre@ejemplo.com');
  });
});
