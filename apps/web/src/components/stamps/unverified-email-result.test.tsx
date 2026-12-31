import { registerResponseSchema } from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';
import { UnverifiedEmailResult } from './unverified-email-result';

afterEach(() => {
  localStorage.clear();
});

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

const accepted = () =>
  HttpResponse.json(registerResponseSchema.parse({ message: 'Revisá tu email para continuar' }), {
    status: 202,
  });

describe('UnverifiedEmailResult', { timeout: 15_000 }, () => {
  it('rn22 muestra qué falta, a qué email se mandó el enlace y cómo seguir; sin violaciones de accesibilidad', async () => {
    const { container } = renderWithSession(
      <main>
        <UnverifiedEmailResult email="ana@example.com" />
      </main>,
      signedInTab(),
    );

    screen.getByText('Aviso · falta un paso');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Verificá tu email para continuar' }),
    ).toBe(document.activeElement);
    expect(container.textContent).toContain(
      'Te mandamos un enlace a ana@example.com. Cuando lo toques, vas a poder sumar sellos, canjear y reseñar.',
    );
    screen.getByText('Podés pedirlo hasta 3 veces por hora.');
    screen.getByRole('button', { name: 'Reenviar el enlace' });
    expect(screen.getByRole('link', { name: 'Seguir viendo el menú' }).getAttribute('href')).toBe(
      '/comercios',
    );
    await expectNoAxeViolations(container);
  });

  it('rn22 reenvía el enlace por email y sin credenciales, lo confirma y traba el botón sin perder el foco', async () => {
    const authorizations: (string | null)[] = [];
    server.use(
      http.post(apiUrl('/auth/resend-verification'), ({ request }) => {
        authorizations.push(request.headers.get('Authorization'));
        return accepted();
      }),
    );
    const user = userEvent.setup({ delay: null });
    renderWithSession(<UnverifiedEmailResult email="ana@example.com" />, signedInTab());
    const button = screen.getByRole('button', { name: 'Reenviar el enlace' });

    await user.click(button);

    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(
        'Te mandamos un enlace nuevo a ana@example.com. Revisá también el spam.',
      ),
    );
    expect(authorizations).toEqual([null]);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);

    // Trabado, un segundo clic no vuelve a pedir. Se deja correr la red antes de contar.
    await user.click(button);
    await flushSession();
    await flushSession();
    expect(authorizations).toHaveLength(1);
    expect(button.getAttribute('aria-busy')).toBeNull();
  });

  it('rnf08 con 429 muestra su mensaje y deja reintentar', async () => {
    server.use(
      http.post(apiUrl('/auth/resend-verification'), () =>
        problem(429, 'rate_limited', { headers: { 'Retry-After': '3600' } }),
      ),
    );
    const user = userEvent.setup({ delay: null });
    renderWithSession(<UnverifiedEmailResult email="ana@example.com" />, signedInTab());

    await user.click(screen.getByRole('button', { name: 'Reenviar el enlace' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
    expect(
      screen.getByRole('button', { name: 'Reenviar el enlace' }).getAttribute('aria-disabled'),
    ).toBeNull();
  });
});
