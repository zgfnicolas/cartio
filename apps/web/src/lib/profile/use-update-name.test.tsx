import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { currentUserQueryKey } from '@/lib/auth/use-current-user';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { useUpdateName } from './use-update-name';

function setup() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.queryClient.setQueryData(currentUserQueryKey, buildProfile({ name: 'Ana' }));
  const { result } = renderHook(() => useUpdateName(), { wrapper: sessionWrapper(tab) });
  return { tab, result };
}

describe('useUpdateName', () => {
  it('manda el nombre recortado con el access token y actualiza el perfil en la caché', async () => {
    let received: { body: unknown; authorization: string | null } | undefined;
    const updated = buildProfile({ name: 'Ana María' });
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        received = {
          body: await request.json(),
          authorization: request.headers.get('Authorization'),
        };
        return HttpResponse.json(updated);
      }),
    );
    const { tab, result } = setup();

    await act(() => result.current.mutateAsync({ name: '  Ana María  ' }));

    expect(received).toEqual({ body: { name: 'Ana María' }, authorization: 'Bearer token-actual' });
    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual(updated);
  });

  it('con un error deja el perfil como estaba', async () => {
    server.use(http.patch(apiUrl('/me'), () => problem(400, 'validation_failed')));
    const { tab, result } = setup();

    await act(async () => {
      await expect(result.current.mutateAsync({ name: 'Otro' })).rejects.toMatchObject({
        code: 'validation_failed',
      });
    });

    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual(
      buildProfile({ name: 'Ana' }),
    );
  });

  it('un nombre vacío no sale a la red', async () => {
    // Sin handler de PATCH /me: si saliera el pedido, el test falla.
    const { result } = setup();

    await act(async () => {
      await expect(result.current.mutateAsync({ name: '   ' })).rejects.toMatchObject({
        status: 400,
        code: 'validation_failed',
      });
    });
  });
});
