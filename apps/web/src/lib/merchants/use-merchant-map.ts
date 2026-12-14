'use client';

import { merchantMapResponseSchema, type MerchantMapResponse } from '@cartio/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { apiClient } from '../api/client';
import type { MerchantFilters } from './filters';
import { isValidViewport, toMerchantMapApiQuery, type MapViewport } from './map';
import { merchantKeys } from './use-merchants-list';

export type UseMerchantMapOptions = {
  enabled?: boolean | undefined;
};

/** Consulta los pines dentro del viewport actual del mapa respetando los filtros activos. */
export function useMerchantMap(
  filters: MerchantFilters,
  viewport: MapViewport | null,
  options: UseMerchantMapOptions = {},
) {
  const { enabled = true } = options;
  const isEnabled = enabled && viewport !== null && isValidViewport(viewport);

  return useQuery<MerchantMapResponse>({
    queryKey: merchantKeys.map(filters, viewport),
    enabled: isEnabled,
    queryFn: ({ signal }) => {
      if (!viewport) {
        return Promise.reject(new Error('Viewport requerido'));
      }
      return apiClient.get(`/merchants/map${toMerchantMapApiQuery(filters, viewport)}`, {
        response: merchantMapResponseSchema,
        signal,
      });
    },
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}
