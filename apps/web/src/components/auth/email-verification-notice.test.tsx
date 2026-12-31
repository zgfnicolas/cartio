import { favoriteListResponseSchema, registerResponseSchema } from '@cartio/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';
import { AppShell } from '@/components/navigation/app-shell';

import { resendCooldownMs } from '@/lib/auth/use-resend-verification';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn() }),
}));

beforeEach(() => {
  server.use(
    http.get(apiUrl('/merchants'), () => HttpResponse.json({ items: [], nextCursor: null })),
    // La etiqueta de rol (#369) pide las membresías de un cliente verificado.
    http.get(apiUrl('/me/merchant-memberships'), () => HttpResponse.json({ items: [] })),
    http.get(apiUrl('/me/favorites'), () =>
      HttpResponse.json(favoriteListResponseSchema.parse({ items: [] })),
    ),
  );
});

const noticeText =
  'Verificá tu email para sumar sellos, canjear, dejar reseñas y usar el asistente.';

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

describe('aviso de verificación del email en la navegación', screenTimeout, () => {
  it('rn22 aparece con el email sin verificar y no tiene violaciones de accesibilidad', async () => {
    serveProfile(buildProfile({ emailVerified: false }));
    const { container } = renderWithSession(
      <AppShell>
        <main />
      </AppShell>,
      signedInTab(),
    );

    await screen.findByText(noticeText);
    screen.getByRole('button', { name: 'Reenviar el enlace' });
    await expectNoAxeViolations(container);
  });

  it('no aparece con el email verificado', async () => {
    serveProfile(buildProfile({ emailVerified: true }));
    renderWithSession(
      <AppShell>
        <main />
      </AppShell>,
      signedInTab(),
    );

    await screen.findAllByRole('button', { name: 'Cuenta de Ana', hidden: true });
    expect(screen.queryByText(noticeText)).toBeNull();
  });

  it('no aparece sin sesión', async () => {
    renderWithSession(
      <AppShell>
        <main />
      </AppShell>,
    );

    await screen.findAllByRole('link', { name: 'Ingresar', hidden: true });
    expect(screen.queryByText(noticeText)).toBeNull();
    await flushSession();
  });

  it('no aparece para un Administrador, al que la API no le reenvía', async () => {
    serveProfile(buildProfile({ emailVerified: false, role: 'admin' }));
    renderWithSession(
      <AppShell>
        <main />
      </AppShell>,
      signedInTab(),
    );

    await screen.findAllByRole('button', { name: 'Cuenta de Ana', hidden: true });
    expect(screen.queryByText(noticeText)).toBeNull();
  });

  it('rn22 con 202 confirma el envío y traba el botón; el pedido es público y lleva el email', async () => {
    serveProfile(buildProfile({ emailVerified: false }));
    const authorizations = serveResend(accepted);
    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(
      <AppShell>
        <main />
      </AppShell>,
      signedInTab(),
    );
    const button = await screen.findByRole('button', { name: 'Reenviar el enlace' });

    await user.click(button);

    const notice = screen.getByRole('region', { name: 'Verificación del email' });
    await waitFor(() =>
      expect(within(notice).getByRole('status').textContent).toBe(
        'Te mandamos un enlace nuevo a ana@example.com. Revisá también el spam.',
      ),
    );
    expect(authorizations).toEqual([null]);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);

    // Trabado, un segundo clic no vuelve a pedir. Se deja correr la red antes de contar: si el
    // botón pidiera, el pedido llegaría a MSW en esos ciclos.
    await user.click(button);
    await flushSession();
    await flushSession();
    expect(authorizations).toHaveLength(1);
    expect(button.getAttribute('aria-busy')).toBeNull();
    await expectNoAxeViolations(container);
  });

  // Los 60 s son de la interfaz (plan #72, decisión 8); el cupo de RN-22 lo pone la API.
  it('a los 60 s del reenvío destraba el botón y deja pedir otro enlace', async () => {
    serveProfile(buildProfile({ emailVerified: false }));
    const authorizations = serveResend(accepted);
    const user = userEvent.setup({ delay: null });
    renderWithSession(
      <AppShell>
        <main />
      </AppShell>,
      signedInTab(),
    );
    const button = await screen.findByRole('button', { name: 'Reenviar el enlace' });

    // Se espía `setTimeout` (sin reemplazarlo) para encontrar la espera del botón y correrla a
    // mano: así el test no depende del reloj ni espera 60 s de verdad.
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      await user.click(button);
      await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('true'));

      const cooldowns = setTimeoutSpy.mock.calls.filter(([, ms]) => ms === resendCooldownMs);
      expect(resendCooldownMs).toBe(60_000);
      expect(cooldowns).toHaveLength(1);
      const [unlock] = cooldowns[0] ?? [];
      if (typeof unlock !== 'function') throw new Error('La espera no tiene función');
      act(() => {
        unlock();
      });
      expect(button.getAttribute('aria-disabled')).toBeNull();

      await user.click(button);
      await waitFor(() => expect(authorizations).toHaveLength(2));
      // El segundo 202 vuelve a trabar el botón (y termina de procesarse dentro del test).
      await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('true'));
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('rnf08 con 429 muestra su mensaje y deja reintentar', async () => {
    serveProfile(buildProfile({ emailVerified: false }));
    serveResend(() => problem(429, 'rate_limited', { headers: { 'Retry-After': '3600' } }));
    const user = userEvent.setup({ delay: null });
    renderWithSession(
      <AppShell>
        <main />
      </AppShell>,
      signedInTab(),
    );

    await user.click(await screen.findByRole('button', { name: 'Reenviar el enlace' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
    const notice = screen.getByRole('region', { name: 'Verificación del email' });
    expect(within(notice).getByRole('status').textContent).toBe('');
    expect(
      screen.getByRole('button', { name: 'Reenviar el enlace' }).getAttribute('aria-disabled'),
    ).toBeNull();
  });
});
