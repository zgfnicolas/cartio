'use client';

import {
  menuResponseSchema,
  merchantProfileResponseSchema,
  type MenuResponse,
  type MerchantProfileResponse,
} from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';

import { apiClient } from '../api/client';

export const merchantProfileKeys = {
  all: ['merchant-profile'] as const,
  detail: (slug: string) => [...merchantProfileKeys.all, 'detail', slug] as const,
  menu: (slug: string) => [...merchantProfileKeys.all, 'menu', slug] as const,
  reviews: (slug: string) => [...merchantProfileKeys.all, 'reviews', slug] as const,
};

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
