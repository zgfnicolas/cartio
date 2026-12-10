import { favoriteListResponseSchema, type FavoriteMerchant } from '@cartio/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, fakeAccessToken, sessionWrapper } from '../../../test/session';
import { useSession } from '../auth/session-provider';
import { useFavorites, useToggleFavorite } from './use-favorites';

const merchantA: FavoriteMerchant = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  address: 'Av. Corrientes 1234',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  averageScore: 4.5,
  reviewCount: 12,
  isNew: false,
  openNow: true,
  favoritedAt: '2026-12-10T12:00:00.000Z',
};
const merchantB: FavoriteMerchant = {
  ...merchantA,
  id: '00000000-0000-4000-8000-000000000002',
  slug: 'panaderia-sol',
  name: 'Panadería Sol',
  favoritedAt: '2026-12-09T12:00:00.000Z',
};
const response = (items: FavoriteMerchant[]) =>
  HttpResponse.json(favoriteListResponseSchema.parse({ items }));

afterEach(() => localStorage.clear());

describe('favoritos privados', () => {
  it('no consulta sin sesión; un cliente sin verificar recibe su lista con Authorization', async () => {
    const tab = createTab();
    const seen = vi.fn(({ request }: { request: Request }) => {
      expect(request.headers.get('Authorization')).toBe(
        `Bearer ${fakeAccessToken('cliente-sin-verificar')}`,
      );
      return response([merchantA]);
    });
    server.use(http.get(apiUrl('/me/favorites'), seen));
    const { result } = renderHook(() => useFavorites(), { wrapper: sessionWrapper(tab) });

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'));
    expect(seen).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();

    act(() => tab.session.setAccessToken(fakeAccessToken('cliente-sin-verificar')));
    await waitFor(() => expect(result.current.data?.items).toEqual([merchantA]));
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('con la consulta pendiente no supone que la lista está vacía', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('cliente'));
    const gate = Promise.withResolvers<void>();
    server.use(
      http.get(apiUrl('/me/favorites'), async () => {
        await gate.promise;
        return response([]);
      }),
    );
    const { result } = renderHook(() => useFavorites(), { wrapper: sessionWrapper(tab) });

    expect(result.current.isPending).toBe(true);
    expect(result.current.data).toBeUndefined();
    gate.resolve();
    await waitFor(() => expect(result.current.data?.items).toEqual([]));
  });

  it('rn22 agrega de inmediato con PUT autenticado y al confirmar vuelve a consultar la lista', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('cliente'));
    let saved = false;
    const gate = Promise.withResolvers<void>();
    const get = vi.fn(() => response(saved ? [merchantA] : []));
    const put = vi.fn(async ({ request }: { request: Request }) => {
      expect(request.headers.get('Authorization')).toBe(`Bearer ${fakeAccessToken('cliente')}`);
      await gate.promise;
      saved = true;
      return new HttpResponse(null, { status: 204 });
    });
    server.use(
      http.get(apiUrl('/me/favorites'), get),
      http.put(apiUrl(`/me/favorites/${merchantA.id}`), put),
    );

    const { result } = renderHook(
      () => ({ favorites: useFavorites(), toggle: useToggleFavorite(merchantA) }),
      { wrapper: sessionWrapper(tab) },
    );
    await waitFor(() => expect(result.current.favorites.data?.items).toEqual([]));

    act(() => result.current.toggle.mutate(true));
    await waitFor(() =>
      expect(result.current.favorites.data?.items[0]).toMatchObject({
        id: merchantA.id,
        name: merchantA.name,
      }),
    );
    expect(result.current.toggle.isPending).toBe(true);
    expect(put).toHaveBeenCalledTimes(1);
    gate.resolve();
    await waitFor(() => expect(result.current.toggle.isSuccess).toBe(true));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(result.current.favorites.data?.items).toEqual([merchantA]);
  });

  it('quita de inmediato con DELETE y vuelve a consultar la lista al recibir 204', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('cliente'));
    let saved = true;
    const gate = Promise.withResolvers<void>();
    const get = vi.fn(() => response(saved ? [merchantA] : []));
    const remove = vi.fn(async () => {
      await gate.promise;
      saved = false;
      return new HttpResponse(null, { status: 204 });
    });
    server.use(
      http.get(apiUrl('/me/favorites'), get),
      http.delete(apiUrl(`/me/favorites/${merchantA.id}`), remove),
    );
    const { result } = renderHook(
      () => ({ favorites: useFavorites(), toggle: useToggleFavorite(merchantA) }),
      { wrapper: sessionWrapper(tab) },
    );
    await waitFor(() => expect(result.current.favorites.data?.items).toEqual([merchantA]));

    act(() => result.current.toggle.mutate(false));
    await waitFor(() => expect(result.current.favorites.data?.items).toEqual([]));
    expect(result.current.toggle.isPending).toBe(true);
    expect(remove).toHaveBeenCalledTimes(1);
    gate.resolve();
    await waitFor(() => expect(result.current.toggle.isSuccess).toBe(true));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(result.current.favorites.data?.items).toEqual([]);
  });

  it.each([
    { action: 'agregar', initial: [], nextFavorite: true, method: 'put' },
    { action: 'quitar', initial: [merchantA], nextFavorite: false, method: 'delete' },
  ] as const)(
    'si falla $action restaura el estado anterior y permite reintentar',
    async (scenario) => {
      const tab = createTab();
      tab.session.setAccessToken(fakeAccessToken('cliente'));
      const gate = Promise.withResolvers<void>();
      let fail = true;
      const write = vi.fn(async () => {
        await gate.promise;
        return fail ? problem(409, 'not_found') : new HttpResponse(null, { status: 204 });
      });
      server.use(
        http.get(apiUrl('/me/favorites'), () =>
          response(fail ? [...scenario.initial] : scenario.nextFavorite ? [merchantA] : []),
        ),
        http[scenario.method](apiUrl(`/me/favorites/${merchantA.id}`), write),
      );
      const { result } = renderHook(
        () => ({ favorites: useFavorites(), toggle: useToggleFavorite(merchantA) }),
        { wrapper: sessionWrapper(tab) },
      );
      await waitFor(() => expect(result.current.favorites.data?.items).toEqual(scenario.initial));

      act(() => result.current.toggle.mutate(scenario.nextFavorite));
      await waitFor(() =>
        expect(result.current.favorites.data?.items.some((item) => item.id === merchantA.id)).toBe(
          scenario.nextFavorite,
        ),
      );
      gate.resolve();
      await waitFor(() => expect(result.current.toggle.isError).toBe(true));
      await waitFor(() => expect(result.current.favorites.data?.items).toEqual(scenario.initial));
      expect(result.current.toggle.error).toMatchObject({ status: 409 });

      fail = false;
      act(() => result.current.toggle.mutate(scenario.nextFavorite));
      await waitFor(() => expect(result.current.toggle.isSuccess).toBe(true));
      await waitFor(() =>
        expect(result.current.favorites.data?.items.some((item) => item.id === merchantA.id)).toBe(
          scenario.nextFavorite,
        ),
      );
      expect(write).toHaveBeenCalledTimes(2);
    },
  );

  it('si fallan dos operaciones distintas no pisa el cambio pendiente de la otra', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('cliente'));
    const gateA = Promise.withResolvers<void>();
    const gateB = Promise.withResolvers<void>();
    let savedB = false;
    server.use(
      http.get(apiUrl('/me/favorites'), () => response(savedB ? [merchantB] : [])),
      http.put(apiUrl(`/me/favorites/${merchantA.id}`), async () => {
        await gateA.promise;
        return problem(409, 'not_found');
      }),
      http.put(apiUrl(`/me/favorites/${merchantB.id}`), async () => {
        await gateB.promise;
        savedB = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { result } = renderHook(
      () => ({
        favorites: useFavorites(),
        first: useToggleFavorite(merchantA),
        second: useToggleFavorite(merchantB),
      }),
      { wrapper: sessionWrapper(tab) },
    );
    await waitFor(() => expect(result.current.favorites.data?.items).toEqual([]));
    act(() => {
      result.current.first.mutate(true);
      result.current.second.mutate(true);
    });
    await waitFor(() => expect(result.current.favorites.data?.items).toHaveLength(2));

    gateA.resolve();
    await waitFor(() => expect(result.current.first.isError).toBe(true));
    expect(result.current.favorites.data?.items.map((item) => item.id)).toEqual([merchantB.id]);
    gateB.resolve();
    await waitFor(() => expect(result.current.second.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.favorites.data?.items).toEqual([merchantB]));
  });

  it('un rollback tardío no restaura favoritos de otra sesión', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('alice'));
    const gate = Promise.withResolvers<void>();
    server.use(
      http.get(apiUrl('/me/favorites'), ({ request }) =>
        response(
          request.headers.get('Authorization') === `Bearer ${fakeAccessToken('alice')}`
            ? [merchantA]
            : [merchantB],
        ),
      ),
      http.delete(apiUrl(`/me/favorites/${merchantA.id}`), async () => {
        await gate.promise;
        return problem(409, 'not_found');
      }),
    );
    const { result } = renderHook(
      () => ({
        session: useSession(),
        favorites: useFavorites(),
        toggle: useToggleFavorite(merchantA),
      }),
      { wrapper: sessionWrapper(tab) },
    );
    await waitFor(() => expect(result.current.favorites.data?.items).toEqual([merchantA]));
    act(() => result.current.toggle.mutate(false));
    await waitFor(() => expect(result.current.favorites.data?.items).toEqual([]));

    act(() => result.current.session.clearLocalSession());
    expect(tab.queryClient.getQueryData(['me', 'favorites'])).toBeUndefined();
    act(() => tab.session.setAccessToken(fakeAccessToken('bob')));
    await waitFor(() => expect(result.current.favorites.data?.items).toEqual([merchantB]));
    gate.resolve();
    await waitFor(() => expect(result.current.toggle.isError).toBe(true));
    expect(result.current.favorites.data?.items).toEqual([merchantB]);
  });
});
