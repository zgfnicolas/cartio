'use client';

import {
  menuResponseSchema,
  merchantProfileResponseSchema,
  type MenuResponse,
  type MerchantProfileResponse,
} from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';

import { apiClient } from '../api/client';
import { merchantProfileKeys } from './profile-keys';

// Las claves viven en `profile-keys.ts` (sin `'use client'`) para que las use el servidor (#302).
export { merchantProfileKeys };

export function useMerchantProfile(slug: string) {
  return useQuery<MerchantProfileResponse>({
    queryKey: merchantProfileKeys.detail(slug),
    queryFn: ({ signal }) =>
      apiClient.get(`/merchants/${encodeURIComponent(slug)}`, {
        response: merchantProfileResponseSchema,
        signal,
      }),
  });
}

export function useMerchantMenu(slug: string) {
  return useQuery<MenuResponse>({
    queryKey: merchantProfileKeys.menu(slug),
    queryFn: ({ signal }) =>
      apiClient.get(`/merchants/${encodeURIComponent(slug)}/menu`, {
        response: menuResponseSchema,
        signal,
      }),
  });
}
