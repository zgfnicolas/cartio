import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { useSession } from './session-provider';
import { useCurrentUser } from './use-current-user';

afterEach(() => {
  localStorage.clear();
});

describe('useCurrentUser', () => {
  it('con sesión pide GET /me con el access token', async () => {
    const profile = buildProfile();
    let authorization: string | null = null;
    server.use(
      http.get(apiUrl('/me'), ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json(profile);
      }),
    );
    const tab = createTab();
    tab.session.setAccessToken('token-actual');

    const { result } = renderHook(() => useCurrentUser(), { wrapper: sessionWrapper(tab) });

    await waitFor(() => expect(result.current.data).toEqual(profile));
    expect(authorization).toBe('Bearer token-actual');
  });

  it('sin sesión no va a la red, ni siquiera cuando termina el arranque', async () => {
    // Sin handler de /me: si saliera el pedido, el test falla.
    const tab = createTab();

    const { result } = renderHook(() => ({ session: useSession(), user: useCurrentUser() }), {
      wrapper: sessionWrapper(tab),
    });

    await waitFor(() => expect(result.current.session.status).toBe('visitor'));
    expect(result.current.user.fetchStatus).toBe('idle');
    expect(result.current.user.data).toBeUndefined();
  });
});
