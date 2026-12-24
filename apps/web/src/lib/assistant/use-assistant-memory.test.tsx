import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import {
  assistantMemoryKeys,
  useAssistantMemories,
  useDeleteAllAssistantMemories,
  useDeleteAssistantMemory,
  useSetAssistantMemoryEnabled,
} from './use-assistant-memory';

const MEMORY_ID = '11111111-1111-4111-8111-111111111111';
const memory = {
  id: MEMORY_ID,
  kind: 'preference',
  key: 'diet',
  value: 'vegan',
  source: 'explicit',
  status: 'active',
  label: 'sos vegano',
  lastUsedAt: '2026-12-22T15:00:00.000Z',
  expiresAt: '2027-03-22T15:00:00.000Z',
} as const;

function setup() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return { tab, wrapper: sessionWrapper(tab) };
}

describe('memoria del asistente (RN-43)', () => {
  it('rn43 pide la lista con el access token y valida la respuesta', async () => {
    let authorization: string | null = null;
    server.use(
      http.get(apiUrl('/assistant/memories'), ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ enabled: true, memories: [memory] });
      }),
    );
    const { wrapper } = setup();

    const { result } = renderHook(() => useAssistantMemories(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(authorization).toBe('Bearer token-actual');
    expect(result.current.data?.memories).toHaveLength(1);
  });

  it('rn43 una respuesta que no cumple el contrato es un error, no datos', async () => {
    server.use(
      http.get(apiUrl('/assistant/memories'), () =>
        HttpResponse.json({ enabled: true, memories: [{ id: 'x' }] }),
      ),
    );
    const { wrapper } = setup();

    const { result } = renderHook(() => useAssistantMemories(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });

  it('rn43 activar manda { enabled } y deja el estado nuevo en la caché', async () => {
    let body: unknown;
    server.use(
      http.put(apiUrl('/assistant/memories/settings'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ enabled: true, memories: [] });
      }),
    );
    const { tab, wrapper } = setup();
    const { result } = renderHook(() => useSetAssistantMemoryEnabled(), { wrapper });

    await act(() => result.current.mutateAsync(true));

    expect(body).toEqual({ enabled: true });
    expect(tab.queryClient.getQueryData(assistantMemoryKeys.list)).toEqual({
      enabled: true,
      memories: [],
      facts: [],
    });
  });

  it('rn43 borrar una preferencia la saca de la lista cacheada y no toca las demás', async () => {
    const other = { ...memory, id: '22222222-2222-4222-8222-222222222222', key: 'avoid' };
    let deleted: string | undefined;
    server.use(
      http.delete(apiUrl(`/assistant/memories/${MEMORY_ID}`), ({ request }) => {
        deleted = new URL(request.url).pathname;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { tab, wrapper } = setup();
    tab.queryClient.setQueryData(assistantMemoryKeys.list, {
      enabled: true,
      memories: [memory, other],
      facts: [],
    });
    const { result } = renderHook(() => useDeleteAssistantMemory(), { wrapper });

    await act(() => result.current.mutateAsync(MEMORY_ID));

    expect(deleted).toBe(`/api/v1/assistant/memories/${MEMORY_ID}`);
    expect(tab.queryClient.getQueryData(assistantMemoryKeys.list)).toEqual({
      enabled: true,
      memories: [other],
      facts: [],
    });
  });

  it('rn43 borrar un dato libre lo saca de la lista cacheada y no toca las preferencias', async () => {
    const FACT_ID = '33333333-3333-4333-8333-333333333333';
    const fact = {
      id: FACT_ID,
      text: 'Evita los lugares ruidosos',
      source: 'explicit',
      status: 'active',
      lastUsedAt: '2026-12-22T15:00:00.000Z',
      expiresAt: '2027-06-20T15:00:00.000Z',
    };
    server.use(
      http.delete(
        apiUrl(`/assistant/memories/${FACT_ID}`),
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    const { tab, wrapper } = setup();
    tab.queryClient.setQueryData(assistantMemoryKeys.list, {
      enabled: true,
      memories: [memory],
      facts: [fact],
    });
    const { result } = renderHook(() => useDeleteAssistantMemory(), { wrapper });

    await act(() => result.current.mutateAsync(FACT_ID));

    expect(tab.queryClient.getQueryData(assistantMemoryKeys.list)).toEqual({
      enabled: true,
      memories: [memory],
      facts: [],
    });
  });

  it('rn43 borrar todo vacía la lista y deja la memoria activada', async () => {
    server.use(
      http.delete(apiUrl('/assistant/memories'), () => new HttpResponse(null, { status: 204 })),
    );
    const { tab, wrapper } = setup();
    tab.queryClient.setQueryData(assistantMemoryKeys.list, {
      enabled: true,
      memories: [memory],
      facts: [],
    });
    const { result } = renderHook(() => useDeleteAllAssistantMemories(), { wrapper });

    await act(() => result.current.mutateAsync());

    expect(tab.queryClient.getQueryData(assistantMemoryKeys.list)).toEqual({
      enabled: true,
      memories: [],
      facts: [],
    });
  });

  it('rn43 con un error no cambia lo que se ve', async () => {
    server.use(
      http.delete(apiUrl(`/assistant/memories/${MEMORY_ID}`), () =>
        problem(404, 'memory_not_found'),
      ),
    );
    const { tab, wrapper } = setup();
    tab.queryClient.setQueryData(assistantMemoryKeys.list, {
      enabled: true,
      memories: [memory],
      facts: [],
    });
    const { result } = renderHook(() => useDeleteAssistantMemory(), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync(MEMORY_ID)).rejects.toMatchObject({
        code: 'memory_not_found',
      });
    });

    expect(tab.queryClient.getQueryData(assistantMemoryKeys.list)).toEqual({
      enabled: true,
      memories: [memory],
      facts: [],
    });
  });
});
