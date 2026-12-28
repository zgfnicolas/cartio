'use client';

import {
  NEARBY_DEFAULT_RADIUS_METERS,
  nearbyMerchantsRequestSchema,
  nearbyMerchantsResponseSchema,
  roundLocationTo100m,
  type MerchantLocation,
  type NearbyMerchantsRequest,
  type NearbyMerchantsResponse,
} from '@cartio/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import { apiClient } from '../api/client';
import type { MerchantFilters } from './filters';
import { merchantKeys } from './use-merchants-list';

export type UseNearbyMerchantsListOptions = {
  enabled?: boolean | undefined;
  radiusMeters?: number | undefined;
};

/** Arma el cuerpo del `POST /api/v1/merchants/nearby` sin claves `undefined` y con ubicación redondeada. */
export function toNearbyMerchantsRequestBody(
  filters: MerchantFilters,
  location: MerchantLocation,
  cursor?: string,
  radiusMeters: number = NEARBY_DEFAULT_RADIUS_METERS,
): NearbyMerchantsRequest {
  const body: NearbyMerchantsRequest = {
    location: roundLocationTo100m(location),
    radiusMeters,
    limit: 20,
  };

  if (filters.q) body.q = filters.q;
  if (filters.type) body.type = filters.type;
  if (filters.openNow) body.openNow = true;
  if (filters.minScore !== undefined) body.minScore = filters.minScore;
  if (filters.priceRange && filters.priceRange.length > 0) {
    body.priceRange = [...new Set(filters.priceRange)].sort((a, b) => a - b);
  }
  if (filters.tags && filters.tags.length > 0) {
    body.tags = [...new Set(filters.tags)].sort();
  }
  if (cursor) body.cursor = cursor;

  return body;
}

export function useNearbyMerchantsList(
  filters: MerchantFilters,
  location: MerchantLocation | null,
  options: UseNearbyMerchantsListOptions = {},
) {
  const { enabled = true, radiusMeters = NEARBY_DEFAULT_RADIUS_METERS } = options;
  const roundedLocation = location ? roundLocationTo100m(location) : null;
  const isEnabled = enabled && roundedLocation !== null;

  return useInfiniteQuery<NearbyMerchantsResponse>({
    queryKey: merchantKeys.nearby(filters, roundedLocation, radiusMeters),
    initialPageParam: undefined as string | undefined,
    enabled: isEnabled,
    queryFn: ({ pageParam, signal }) => {
      if (!roundedLocation) {
        return Promise.reject(new Error('Ubicación requerida'));
      }
      const cursor = typeof pageParam === 'string' ? pageParam : undefined;
      return apiClient.post('/merchants/nearby', {
        request: nearbyMerchantsRequestSchema,
        body: toNearbyMerchantsRequestBody(filters, roundedLocation, cursor, radiusMeters),
        response: nearbyMerchantsResponseSchema,
        signal,
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}
