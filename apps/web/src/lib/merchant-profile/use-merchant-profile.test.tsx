import { menuResponseSchema, merchantProfileResponseSchema } from '@cartio/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { ApiError } from '../api/api-error';
import { useMerchantMenu, useMerchantProfile } from './use-merchant-profile';

const profilePayload = merchantProfileResponseSchema.parse({
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  description: null,
  address: 'Av. Corrientes 1234',
  location: { longitude: -58.3816, latitude: -34.6037 },
  phone: null,
  whatsapp: null,
  socialLinks: {},
  priceRange: 2,
  services: ['wifi'],
  paymentMethods: ['cash'],
  logoUrl: null,
  coverUrl: null,
  openingHours: [],
  averageScore: 4.5,
  reviewCount: 8,
  isNew: false,
  openNow: true,
});

const menuPayload = menuResponseSchema.parse({
  merchantId: profilePayload.id,
  slug: 'cafe-sur',
  categories: [
    {
      id: '00000000-0000-4000-8000-000000000010',
      name: 'Cafetería',
      sortOrder: 0,
      items: [
        {
          id: '00000000-0000-4000-8000-000000000020',
          categoryId: '00000000-0000-4000-8000-000000000010',
          name: 'Flat White',
          description: 'Doble espresso',
          priceCents: 350000,
          photoUrl: null,
          tags: ['vegan'],
          available: true,
          sortOrder: 0,
          averageScore: null,
          reviewCount: 1,
          isNew: true,
        },
      ],
    },
  ],
});

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useMerchantProfile y useMerchantMenu', () => {
  it('obtiene el perfil y el menú validados contra @cartio/shared', async () => {
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(profilePayload)),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(menuPayload)),
    );

    const wrapper = createWrapper();
    const profile = renderHook(() => useMerchantProfile('cafe-sur'), { wrapper });
    const menu = renderHook(() => useMerchantMenu('cafe-sur'), { wrapper });

    await waitFor(() => expect(profile.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(menu.result.current.isSuccess).toBe(true));

    expect(profile.result.current.data?.name).toBe('Café Sur');
    expect(menu.result.current.data?.categories[0]?.items[0]?.name).toBe('Flat White');
  });

  it('rn24 propaga ApiError 404 sin reintentar cuando el comercio no existe o está desactivado', async () => {
    let calls = 0;
    server.use(
      http.get('*/api/v1/merchants/inexistente', () => {
        calls += 1;
        return problem(404, 'not_found');
      }),
    );

    const { result } = renderHook(() => useMerchantProfile('inexistente'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(calls).toBe(1);
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect((result.current.error as ApiError).status).toBe(404);
  });
});
