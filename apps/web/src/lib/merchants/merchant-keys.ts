// Claves de TanStack Query del directorio de comercios. Viven en un módulo sin `'use client'` para
// que el Server Component que precarga la primera página (#302) use las mismas claves que los
// hooks del navegador: si difirieran, el estado hidratado no se encontraría.

import type { MerchantLocation } from '@cartio/shared';

import type { MerchantFilters } from './filters';
import type { MapViewport } from './map';

export const merchantKeys = {
  all: ['merchants'] as const,
  lists: () => [...merchantKeys.all, 'list'] as const,
  list: (filters: MerchantFilters) => [...merchantKeys.lists(), filters] as const,
  nearbyLists: () => [...merchantKeys.all, 'nearby'] as const,
  nearby: (filters: MerchantFilters, location: MerchantLocation | null) =>
    [...merchantKeys.nearbyLists(), filters, location] as const,
  mapAreas: () => [...merchantKeys.all, 'map'] as const,
  map: (filters: MerchantFilters, viewport: MapViewport | null) =>
    [...merchantKeys.mapAreas(), filters, viewport] as const,
};
