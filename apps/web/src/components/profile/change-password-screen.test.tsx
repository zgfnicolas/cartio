import { changePasswordRequestSchema } from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SecurityPage, { metadata } from '../../../app/perfil/seguridad/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';

const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/perfil/seguridad',
}));

function serveProfile(overrides: Parameters<typeof buildProfile>[0] = {}) {
  server.use(
    http.get(apiUrl('/me'), () => HttpResponse.json(buildProfile(overrides))),
    http.get(apiUrl('/me/merchant-memberships'), () => HttpResponse.json({ items: [] })),
  );
}

beforeEach(() => {
  history.replaceState(null, '', '/perfil/seguridad');
  serveProfile();
});

afterEach(() => {
  router.replace.mockReset();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

/** Captura el cuerpo de cada `POST /me/password` y responde con `respond`. */
function servePassword(respond: () => Response = () => new HttpResponse(null, { status: 204 })) {
  const bodies: unknown[] = [];
  server.use(
    http.post(apiUrl('/me/password'), async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
  );
  return bodies;
}

const describedBy = (element: HTMLElement) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

async function fill({ current = '', next = '', repeat = '' } = {}, { keepSessions = false } = {}) {
  const user = userEvent.setup({ delay: null });
  await screen.findByRole('form', { name: 'Cambiar la contraseña' });
  if (current) await user.type(screen.getByLabelText('Contraseña actual'), current);
  if (next) await user.type(screen.getByLabelText('Contraseña nueva'), next);
  if (repeat) await user.type(screen.getByLabelText('Repetí la contraseña nueva'), repeat);
  if (keepSessions) {
    await user.click(
      screen.getByRole('checkbox', { name: 'Cerrar sesión en los otros dispositivos' }),
    );
  }
  await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  return user;
}

const valid = {
  current: 'la-clave-actual',
  next: 'una-clave-nueva-larga',
  repeat: 'una-clave-nueva-larga',
};

// Pantallas completas con axe, que en jsdom es lento. Con la máquina cargada 5 s no alcanzan.
describe('/perfil/seguridad', { timeout: 15_000 }, () => {
  it('no se indexa y tiene el título de la pantalla', () => {
    expect(metadata.robots).toEqual({ index: false });
    expect(metadata.title).toBe('Contraseña · Cartio');
  });

  it('rn46 cambia la contraseña con el cuerpo del esquema compartido, vacía el formulario y avisa con el foco', async () => {
    const bodies = servePassword();
    const { container } = renderWithSession(<SecurityPage />, signedInTab());

    await fill(valid);

    const banner = await screen.findByText(
      'Cambiaste tu contraseña. Te mandamos un aviso por mail.',
    );
    expect(bodies).toEqual([
      {
        currentPassword: 'la-clave-actual',
        newPassword: 'una-clave-nueva-larga',
        signOutOtherSessions: true,
      },
    ]);
    // La confirmación existe solo en la web y no viaja.
    expect(changePasswordRequestSchema.safeParse(bodies[0]).success).toBe(true);
    await waitFor(() => expect(banner.closest('[tabindex="-1"]')).toBe(document.activeElement));
    expect(screen.getByLabelText<HTMLInputElement>('Contraseña actual').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('Contraseña nueva').value).toBe('');
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', {
        name: 'Cerrar sesión en los otros dispositivos',
      }).checked,
    ).toBe(true);
    await expectNoAxeViolations(container);
  });

  it('rn46 con la casilla desmarcada manda signOutOtherSessions en false', async () => {
    const bodies = servePassword();
    renderWithSession(<SecurityPage />, signedInTab());

    await fill(valid, { keepSessions: true });

    await screen.findByText(/Cambiaste tu contraseña/);
    expect(bodies).toMatchObject([{ signOutOtherSessions: false }]);
  });

  it('valida sin ir a la red: campos vacíos, nueva corta y confirmación distinta', async () => {
    const bodies = servePassword();
    const { container } = renderWithSession(<SecurityPage />, signedInTab());

    await fill();
    const current = await screen.findByLabelText('Contraseña actual');
    await waitFor(() => expect(current.getAttribute('aria-invalid')).toBe('true'));
    expect(describedBy(current)).toBe('Ingresá tu contraseña actual');
    expect(document.activeElement).toBe(current);
    await expectNoAxeViolations(container);

    const user = await fill({ current: 'x', next: 'corta', repeat: 'corta' });
    const next = screen.getByLabelText('Contraseña nueva');
    await waitFor(() => expect(describedBy(next)).toContain('Usá al menos 10 caracteres'));

    await user.clear(next);
    await user.clear(screen.getByLabelText('Repetí la contraseña nueva'));
    await user.type(next, 'una-clave-nueva-larga');
    await user.type(screen.getByLabelText('Repetí la contraseña nueva'), 'otra-clave-nueva-larga');
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    await waitFor(() =>
      expect(describedBy(screen.getByLabelText('Repetí la contraseña nueva'))).toBe(
        'Las contraseñas no coinciden',
      ),
    );
    expect(bodies).toEqual([]);
  });

  it('rn46 con 403 invalid_password lo muestra en el campo de la actual y no avisa éxito', async () => {
    servePassword(() => problem(403, 'invalid_password'));
    renderWithSession(<SecurityPage />, signedInTab());

    await fill(valid);

    const current = screen.getByLabelText('Contraseña actual');
    await waitFor(() => expect(current.getAttribute('aria-invalid')).toBe('true'));
    expect(describedBy(current)).toBe('La contraseña actual no es correcta');
    expect(screen.queryByText(/Cambiaste tu contraseña/)).toBeNull();
  });

  it('rn46 con 400 password_unchanged lo muestra en el campo de la nueva', async () => {
    servePassword(() => problem(400, 'password_unchanged'));
    renderWithSession(<SecurityPage />, signedInTab());

    await fill(valid);

    const next = screen.getByLabelText('Contraseña nueva');
    await waitFor(() => expect(next.getAttribute('aria-invalid')).toBe('true'));
    expect(describedBy(next)).toContain('Elegí una contraseña distinta de la actual');
  });

  it('rnf08 con 429 muestra el aviso arriba y conserva lo escrito', async () => {
    servePassword(() => problem(429, 'rate_limited', { headers: { 'Retry-After': '900' } }));
    renderWithSession(<SecurityPage />, signedInTab());

    await fill(valid);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Contraseña nueva').value).toBe(
      'una-clave-nueva-larga',
    );
  });

  it('rn46 una cuenta de demo no ve el formulario', async () => {
    serveProfile({ sharedAccount: true });
    const { container } = renderWithSession(<SecurityPage />, signedInTab());

    await screen.findByText('Las cuentas de demo no pueden cambiar la contraseña.');
    expect(screen.queryByRole('form', { name: 'Cambiar la contraseña' })).toBeNull();
    expect(screen.queryByLabelText('Contraseña actual')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('si el perfil falla ofrece reintentar', async () => {
    server.use(http.get(apiUrl('/me'), () => problem(404, 'not_found')));
    renderWithSession(<SecurityPage />, signedInTab());

    await screen.findByRole('button', { name: 'Reintentar' });
    expect(screen.queryByRole('form', { name: 'Cambiar la contraseña' })).toBeNull();
  });

  it('sin sesión manda a ingresar', async () => {
    renderWithSession(<SecurityPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
  });
});
