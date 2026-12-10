import { afterEach, describe, expect, it, vi } from 'vitest';

import { GENERIC_MERCHANT_METADATA, buildMerchantMetadata } from './metadata';

const validProfile = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  description: 'Café de especialidad y pastelería artesanal.',
  address: 'Av. Corrientes 1234',
  location: { longitude: -58.3816, latitude: -34.6037 },
  phone: '+54 11 4321-0000',
  whatsapp: null,
  socialLinks: {},
  priceRange: 2,
  services: ['wifi'],
  paymentMethods: ['cash'],
  logoUrl: null,
  coverUrl: 'https://demo.supabase.co/storage/v1/object/public/cartio/cafe-sur.jpg',
  openingHours: [],
  averageScore: 4.6,
  reviewCount: 14,
  isNew: false,
  openNow: true,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('buildMerchantMetadata (ADR 0013)', () => {
  it('rechaza un slug inválido sin llamar a la API', async () => {
    const fetchFn = vi.fn<typeof fetch>();

    const metadata = await buildMerchantMetadata('../admin', {
      apiOrigin: 'https://api.cartio.test',
      proxySecret: 'secreto',
      fetchFn,
    });

    expect(fetchFn).not.toHaveBeenCalled();
    expect(metadata).toEqual(GENERIC_MERCHANT_METADATA);
  });

  it('pide el perfil con tope de 2 s, X-Proxy-Secret, 1 h de caché y devuelve Open Graph con portada', async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout');
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(validProfile), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const metadata = await buildMerchantMetadata('cafe-sur', {
      apiOrigin: 'https://api.cartio.test/',
      proxySecret: 'mi-secreto',
      fetchFn,
    });

    expect(timeoutSpy).toHaveBeenCalledWith(2_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('https://api.cartio.test/api/v1/merchants/cafe-sur');
    expect(init?.headers).toEqual({
      Accept: 'application/json',
      'X-Proxy-Secret': 'mi-secreto',
    });
    expect(init?.next).toEqual({ revalidate: 3600 });
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    expect(metadata.title).toBe('Café Sur · Cartio');
    expect(metadata.description).toBe('Café de especialidad y pastelería artesanal.');
    expect(metadata.openGraph).toMatchObject({
      title: 'Café Sur · Cartio',
      images: [{ url: validProfile.coverUrl, alt: 'Café Sur' }],
    });
  });

  it('arma descripción por defecto y omite images cuando faltan description y coverUrl', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ...validProfile, description: null, coverUrl: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const metadata = await buildMerchantMetadata('cafe-sur', {
      apiOrigin: 'https://api.cartio.test',
      fetchFn,
    });

    expect(metadata.description).toContain('Cafetería en Av. Corrientes 1234');
    expect(metadata.openGraph).not.toHaveProperty('images');
  });

  it('devuelve respaldo genérico ante 404, 500, JSON inválido, timeout o falta de API_ORIGIN', async () => {
    const notFoundFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 404 }));
    expect(
      await buildMerchantMetadata('no-existe', {
        apiOrigin: 'https://api.cartio.test',
        fetchFn: notFoundFetch,
      }),
    ).toEqual(GENERIC_MERCHANT_METADATA);

    const serverErrorFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 500 }));
    expect(
      await buildMerchantMetadata('cafe-sur', {
        apiOrigin: 'https://api.cartio.test',
        fetchFn: serverErrorFetch,
      }),
    ).toEqual(GENERIC_MERCHANT_METADATA);

    const invalidPayloadFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ invalid: true }), { status: 200 }));
    expect(
      await buildMerchantMetadata('cafe-sur', {
        apiOrigin: 'https://api.cartio.test',
        fetchFn: invalidPayloadFetch,
      }),
    ).toEqual(GENERIC_MERCHANT_METADATA);

    const timeoutFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new DOMException('Timeout', 'TimeoutError'));
    expect(
      await buildMerchantMetadata('cafe-sur', {
        apiOrigin: 'https://api.cartio.test',
        fetchFn: timeoutFetch,
      }),
    ).toEqual(GENERIC_MERCHANT_METADATA);

    expect(await buildMerchantMetadata('cafe-sur', { apiOrigin: '' })).toEqual(
      GENERIC_MERCHANT_METADATA,
    );
  });
});
