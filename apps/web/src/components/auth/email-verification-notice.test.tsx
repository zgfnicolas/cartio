import { registerResponseSchema } from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import HomePage from '../../../app/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';

const noticeText = 'Verificá tu email para sumar sellos, canjear y dejar reseñas.';

afterEach(() => {
  localStorage.clear();
});

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

/** Captura el `Authorization` de cada `POST /auth/resend-verification` y responde con `respond`. */
function serveResend(respond: () => Response) {
  const authorizations: (string | null)[] = [];
  server.use(
    http.post(apiUrl('/auth/resend-verification'), ({ request }) => {
      authorizations.push(request.headers.get('Authorization'));
      return respond();
    }),
  );
  return authorizations;
}

const accepted = () =>
  HttpResponse.json(registerResponseSchema.parse({ message: 'Revisá tu email para continuar' }), {
    status: 202,
  });

// Pantallas completas con axe, que en jsdom es lento. Con la máquina cargada 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('aviso de verificación del email en el inicio', screenTimeout, () => {
  it('rn22 aparece con el email sin verificar y no tiene violaciones de accesibilidad', async () => {
    serveProfile(buildProfile({ emailVerified: false }));
    const { container } = renderWithSession(<HomePage />, signedInTab());

    await screen.findByText(noticeText);
    screen.getByRole('button', { name: 'Reenviar el enlace' });
    await expectNoAxeViolations(container);
  });

  it('no aparece con el email verificado', async () => {
    serveProfile(buildProfile({ emailVerified: true }));
    renderWithSession(<HomePage />, signedInTab());

    await screen.findByText('Hola, Ana');
    expect(screen.queryByText(noticeText)).toBeNull();
  });

  it('no aparece sin sesión', async () => {
    renderWithSession(<HomePage />);

    await screen.findByRole('link', { name: 'Ingresar' });
    expect(screen.queryByText(noticeText)).toBeNull();
    await flushSession();
  });

  it('no aparece para un admin, al que la API no le reenvía', async () => {
    serveProfile(buildProfile({ emailVerified: false, role: 'admin' }));
    renderWithSession(<HomePage />, signedInTab());

    await screen.findByText('Hola, Ana');
    expect(screen.queryByText(noticeText)).toBeNull();
  });

  it('con 202 confirma el envío y traba el botón; el pedido lleva el access token', async () => {
    serveProfile(buildProfile({ emailVerified: false }));
    const authorizations = serveResend(accepted);
    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<HomePage />, signedInTab());
    const button = await screen.findByRole('button', { name: 'Reenviar el enlace' });

    await user.click(button);

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Te mandamos un enlace nuevo a ana@example.com. Revisá también el spam.',
      ),
    );
    expect(authorizations).toEqual(['Bearer token-actual']);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);

    // Trabado, un segundo clic no vuelve a pedir.
    await user.click(button);
    expect(authorizations).toHaveLength(1);
    await expectNoAxeViolations(container);
  });

  it('rnf08 con 429 muestra su mensaje y deja reintentar', async () => {
    serveProfile(buildProfile({ emailVerified: false }));
    serveResend(() => problem(429, 'rate_limited', { headers: { 'Retry-After': '3600' } }));
    const user = userEvent.setup({ delay: null });
    renderWithSession(<HomePage />, signedInTab());

    await user.click(await screen.findByRole('button', { name: 'Reenviar el enlace' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
    expect(screen.getByRole('status').textContent).toBe('');
    expect(
      screen.getByRole('button', { name: 'Reenviar el enlace' }).getAttribute('aria-disabled'),
    ).toBeNull();
  });
});
