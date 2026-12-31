'use client';

import { homeHighlightsResponseSchema, type HomeHighlightsResponse } from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api/client';

import { homeKeys } from './home-keys';

/** Los 10 comercios y los 10 platos de la portada (RN-47). */
export function useHomeHighlights() {
  return useQuery<HomeHighlightsResponse>({
    queryKey: homeKeys.highlights,
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      apiClient.get('/home/highlights', { response: homeHighlightsResponseSchema, signal }),
  });
}
