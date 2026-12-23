'use client';

import {
  assistantMemoryListResponseSchema,
  assistantMemorySettingsRequestSchema,
  type AssistantMemoryListResponse,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession, useSessionApiClient } from '../auth/session-provider';

export const assistantMemoryKeys = {
  list: ['me', 'assistant', 'memories'] as const,
};

/**
 * Memoria de preferencias del asistente (RN-43). Son datos sensibles: se piden siempre frescos y no
 * se reutilizan entre sesiones (la caché se destruye al cambiar de usuario).
 */
export function useAssistantMemories(enabled = true) {
  const { status } = useSession();
  const client = useSessionApiClient();
  return useQuery<AssistantMemoryListResponse>({
    queryKey: assistantMemoryKeys.list,
    queryFn: ({ signal }) =>
      client.get('/assistant/memories', {
        auth: true,
        response: assistantMemoryListResponseSchema,
        signal,
      }),
    enabled: enabled && status === 'authenticated',
    staleTime: 0,
  });
}

/** Activa o apaga la memoria. Apagarla borra todo lo guardado: la respuesta trae el estado nuevo. */
export function useSetAssistantMemoryEnabled() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) =>
      client.put('/assistant/memories/settings', {
        auth: true,
        request: assistantMemorySettingsRequestSchema,
        body: { enabled },
        response: assistantMemoryListResponseSchema,
      }),
    onSuccess: (next) => queryClient.setQueryData(assistantMemoryKeys.list, next),
  });
}

export function useDeleteAssistantMemory() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (memoryId: string) =>
      client.delete(`/assistant/memories/${encodeURIComponent(memoryId)}`, { auth: true }),
    onSuccess: (_result, memoryId) =>
      queryClient.setQueryData<AssistantMemoryListResponse>(
        assistantMemoryKeys.list,
        (list) =>
          list && {
            ...list,
            memories: list.memories.filter((memory) => memory.id !== memoryId),
            facts: list.facts.filter((fact) => fact.id !== memoryId),
          },
      ),
  });
}

export function useDeleteAllAssistantMemories() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => client.delete('/assistant/memories', { auth: true }),
    onSuccess: () =>
      queryClient.setQueryData<AssistantMemoryListResponse>(
        assistantMemoryKeys.list,
        (list) => list && { ...list, memories: [], facts: [] },
      ),
  });
}
