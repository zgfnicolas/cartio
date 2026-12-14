import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentUserQueryKey } from '@/lib/auth/use-current-user';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { useDeactivation } from './use-deactivation';

afterEach(() => {
  localStorage.clear();
});

/** Una pestaña con sesión abierta: token, marca y perfil en la caché. */
function setup() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  tab.queryClient.setQueryData(currentUserQueryKey, buildProfile());
  const { result } = renderHook(() => useDeactivation(), { wrapper: sessionWrapper(tab) });
  return { tab, result };
}

describe('useDeactivation (RN-23)', () => {
  it.each(['keep', 'delete'] as const)(
    'rn23 manda exactamente la contraseña y la elección %s, y con 204 cierra la sesión local',
    async (reviews) => {
      const deactivate = vi.fn(async ({ request }: { request: Request }) => {
        expect(request.headers.get('Authorization')).toBe('Bearer token-actual');
        expect(await request.json()).toEqual({ currentPassword: 'secreta-123', reviews });
        return new HttpResponse(null, { status: 204 });
      });
      server.use(http.post(apiUrl('/me/deactivate'), deactivate));
      const { tab, result } = setup();

      await act(() => result.current.mutateAsync({ currentPassword: 'secreta-123', reviews }));

      expect(deactivate).toHaveBeenCalledOnce();
      expect(tab.session.getAccessToken()).toBeNull();
      expect(tab.hint.has()).toBe(false);
      expect(tab.queryClient.getQueryData(currentUserQueryKey)).toBeUndefined();
      expect(tab.posted).toEqual(['logout']);
    },
  );

  it('onDeactivated se llama con el 204 y antes de cerrar la sesión local', async () => {
    server.use(http.post(apiUrl('/me/deactivate'), () => new HttpResponse(null, { status: 204 })));
    const tab = createTab();
    tab.session.setAccessToken('token-actual');
    const tokenWhenCalled: (string | null)[] = [];
    const { result } = renderHook(
      () =>
        useDeactivation({
          onDeactivated: () => tokenWhenCalled.push(tab.session.getAccessToken()),
        }),
      { wrapper: sessionWrapper(tab) },
    );

    await act(() =>
      result.current.mutateAsync({ currentPassword: 'secreta-123', reviews: 'keep' }),
    );

    expect(tokenWhenCalled).toEqual(['token-actual']);
    expect(tab.session.getAccessToken()).toBeNull();
  });

  it('con un error no llama a onDeactivated', async () => {
    server.use(http.post(apiUrl('/me/deactivate'), () => problem(409, 'merchant_owner')));
    const tab = createTab();
    tab.session.setAccessToken('token-actual');
    const onDeactivated = vi.fn();
    const { result } = renderHook(() => useDeactivation({ onDeactivated }), {
      wrapper: sessionWrapper(tab),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ currentPassword: 'secreta-123', reviews: 'keep' }),
      ).rejects.toMatchObject({ code: 'merchant_owner' });
    });

    expect(onDeactivated).not.toHaveBeenCalled();
  });

  it.each([
    [403, 'incorrect_password'],
    [409, 'merchant_owner'],
  ])('con %i %s la sesión sigue como estaba', async (status, code) => {
    server.use(http.post(apiUrl('/me/deactivate'), () => problem(status, code)));
    const { tab, result } = setup();

    await act(async () => {
      await expect(
        result.current.mutateAsync({ currentPassword: 'secreta-123', reviews: 'keep' }),
      ).rejects.toMatchObject({ status, code });
    });

    expect(tab.session.getAccessToken()).toBe('token-actual');
    expect(tab.hint.has()).toBe(true);
    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual(buildProfile());
    expect(tab.posted).toEqual([]);
  });

  it('al desmontarse no deja la contraseña en la caché de mutaciones (gcTime: 0)', async () => {
    server.use(http.post(apiUrl('/me/deactivate'), () => problem(403, 'incorrect_password')));
    const tab = createTab();
    tab.session.setAccessToken('token-actual');
    const { result, unmount } = renderHook(() => useDeactivation(), {
      wrapper: sessionWrapper(tab),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ currentPassword: 'secreta-123', reviews: 'keep' }),
      ).rejects.toMatchObject({ code: 'incorrect_password' });
    });
    expect(tab.queryClient.getMutationCache().getAll()).toHaveLength(1);

    unmount();

    await waitFor(() => expect(tab.queryClient.getMutationCache().getAll()).toEqual([]));
  });

  it('rn23 sin elección sobre las reseñas no sale a la red', async () => {
    // Sin handler: si saliera el pedido, el test falla.
    const { tab, result } = setup();

    await act(async () => {
      await expect(
        result.current.mutateAsync(
          // Lo que mandaría un formulario sin la elección: el esquema lo rechaza antes de enviar.
          { currentPassword: 'secreta-123' } as Parameters<typeof result.current.mutateAsync>[0],
        ),
      ).rejects.toMatchObject({ status: 400, code: 'validation_failed' });
    });

    expect(tab.session.getAccessToken()).toBe('token-actual');
  });
});
