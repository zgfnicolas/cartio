import { registerResponseSchema } from '@cartio/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, flushSession, sessionWrapper } from '../../../test/session';
import { resendCooldownMs, useResendVerification } from './use-resend-verification';

afterEach(() => {
  localStorage.clear();
});

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

function serveResend(respond: () => Response) {
  const requests: { authorization: string | null; body: unknown }[] = [];
  server.use(
    http.post(apiUrl('/auth/resend-verification'), async ({ request }) => {
      requests.push({
        authorization: request.headers.get('Authorization'),
        body: await request.json(),
      });
      return respond();
    }),
  );
  return requests;
}

const email = 'juan@example.test';

const accepted = () =>
  HttpResponse.json(registerResponseSchema.parse({ message: 'Revisá tu email para continuar' }), {
    status: 202,
  });

describe('useResendVerification', () => {
  it('rn22 pide otro enlace por email, sin credenciales, y queda en enfriamiento', async () => {
    const requests = serveResend(accepted);
    const { result } = renderHook(() => useResendVerification(), {
      wrapper: sessionWrapper(signedInTab()),
    });
    expect(result.current.coolingDown).toBe(false);

    act(() => result.current.resend(email));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(requests).toEqual([{ authorization: null, body: { email } }]);
    expect(result.current.coolingDown).toBe(true);
  });

  it('en enfriamiento no vuelve a pedir', async () => {
    const requests = serveResend(accepted);
    const { result } = renderHook(() => useResendVerification(), {
      wrapper: sessionWrapper(signedInTab()),
    });
    act(() => result.current.resend(email));
    await waitFor(() => expect(result.current.coolingDown).toBe(true));

    act(() => result.current.resend(email));
    // Sin la guarda, `mutate()` deja la mutación pendiente en el acto: no hace falta esperar a la red.
    expect(result.current.isPending).toBe(false);
    // Se deja correr la red antes de contar: si pidiera, el pedido llegaría a MSW en esos ciclos.
    await flushSession();
    await flushSession();

    expect(requests).toHaveLength(1);
  });

  // Los 60 s son de la interfaz (plan #72, decisión 8); el cupo de RN-22 lo pone la API.
  it('a los 60 s destraba el reenvío', async () => {
    serveResend(accepted);
    const { result } = renderHook(() => useResendVerification(), {
      wrapper: sessionWrapper(signedInTab()),
    });
    // Se espía `setTimeout` para correr la espera a mano, sin depender del reloj.
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      act(() => result.current.resend(email));
      await waitFor(() => expect(result.current.coolingDown).toBe(true));

      const cooldowns = setTimeoutSpy.mock.calls.filter(([, ms]) => ms === resendCooldownMs);
      expect(resendCooldownMs).toBe(60_000);
      expect(cooldowns).toHaveLength(1);
      const [unlock] = cooldowns[0] ?? [];
      if (typeof unlock !== 'function') throw new Error('La espera no tiene función');
      act(() => {
        unlock();
      });

      expect(result.current.coolingDown).toBe(false);
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('rnf08 con 429 expone el error y no entra en enfriamiento', async () => {
    serveResend(() => problem(429, 'rate_limited', { headers: { 'Retry-After': '3600' } }));
    const { result } = renderHook(() => useResendVerification(), {
      wrapper: sessionWrapper(signedInTab()),
    });

    act(() => result.current.resend(email));

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.isSuccess).toBe(false);
    expect(result.current.coolingDown).toBe(false);
  });
});
