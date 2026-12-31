import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SetPasswordPage from '../../../app/definir-contrasena/page';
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
const expiredHeading = 'El enlace de bienvenida no es válido o venció';

afterEach(() => {
  localStorage.clear();
  history.replaceState(null, '', '/');
});

function openLink(hash = `#token=${validToken}`) {
  history.replaceState(null, '', `/definir-contrasena${hash}`);
}

async function choosePassword(password: string) {
  const user = userEvent.setup({ delay: null });
  await user.type(screen.getByLabelText('Contraseña nueva'), password);
  await user.type(screen.getByLabelText('Repetí la contraseña'), password);
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
}

// Pantallas completas: escriben en varios campos y corren axe, que en jsdom es lento. Con la
// máquina cargada (el CI, la API con Testcontainers en paralelo) 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('/definir-contrasena (bienvenida del Dueño)', screenTimeout, () => {
  it('rn20 guarda la contraseña con verify-email, limpia la sesión local y ofrece ingresar', async () => {
    openLink();
    const bodies: unknown[] = [];
    server.use(
      http.post(apiUrl('/auth/verify-email'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ email: 'duena@example.test' });
      }),
    );
    const tab = createTab();
    tab.session.setAccessToken('token-viejo');
    tab.hint.set();
    const { container } = renderWithSession(<SetPasswordPage />, tab);
    await screen.findByRole('heading', { level: 1, name: 'Definí tu contraseña' });
    screen.getByText(/panel del comercio/);
    await expectNoAxeViolations(container);

    await choosePassword('una-clave-larga');

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Listo, ya tenés tu contraseña',
    });
    expect(bodies).toEqual([{ token: validToken, newPassword: 'una-clave-larga' }]);
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe('/ingresar');
    expect(tab.session.getAccessToken()).toBeNull();
    expect(tab.hint.has()).toBe(false);
    expect(tab.posted).toEqual(['logout']);
    await expectNoAxeViolations(container);
  });

  it('rn20 con un 400 muestra el texto de la bienvenida, no el de verificación, y guía a recuperar la contraseña', async () => {
    openLink();
    server.use(
      http.post(apiUrl('/auth/verify-email'), () => problem(400, 'invalid_email_verification')),
    );
    const { container } = renderWithSession(<SetPasswordPage />);
    await screen.findByLabelText('Contraseña nueva');

    await choosePassword('una-clave-larga');

    const heading = await screen.findByRole('heading', { level: 1, name: expiredHeading });
    expect(document.activeElement).toBe(heading);
    expect(screen.queryByText('El enlace de verificación no es válido o venció')).toBeNull();
    // La API no reenvía la bienvenida: el camino es recuperar la contraseña y, después de ingresar,
    // pedir el reenvío de la verificación (RN-22, docs/roles.md).
    expect(screen.getByRole('link', { name: 'Recuperar mi contraseña' }).getAttribute('href')).toBe(
      '/recuperar-contrasena',
    );
    screen.getByText(/pedí que te reenviemos el enlace para verificar tu email/);
    await expectNoAxeViolations(container);
  });

  it.each([
    ['sin token', ''],
    ['con un token mal formado', '#token=no-sirve'],
  ])('%s explica que el enlace no sirve, sin ir a la API', async (_, hash) => {
    // Sin handler de verify-email: si saliera el pedido, el test falla.
    openLink(hash);
    renderWithSession(<SetPasswordPage />);

    await screen.findByRole('heading', { level: 1, name: expiredHeading });
    expect(screen.queryByLabelText('Contraseña nueva')).toBeNull();
    screen.getByRole('link', { name: 'Recuperar mi contraseña' });
  });
});
