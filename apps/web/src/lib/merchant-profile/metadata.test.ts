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
  vi.unstubAllEnvs();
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

  it('fuera del modo demo la ficha se indexa, también si la API no responde', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', '');

    for (const response of [
      new Response(JSON.stringify(validProfile)),
      new Response('', { status: 500 }),
    ]) {
      const metadata = await buildMerchantMetadata('cafe-sur', {
        apiOrigin: 'https://api.cartio.test',
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(response),
      });
      expect(metadata.robots).toBeUndefined();
    }
  });

  it('pide el perfil con tope de 2 s, X-Proxy-Secret, sin caché (rn24) y devuelve Open Graph con portada', async () => {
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
    expect(init?.cache).toBe('no-store');
    expect(init?.next).toBeUndefined();
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    expect(metadata.title).toBe('Café Sur · Cartio');
    expect(metadata.description).toBe('Café de especialidad y pastelería artesanal.');
    expect(metadata.openGraph).toMatchObject({
      title: 'Café Sur · Cartio',
      images: [{ url: validProfile.coverUrl, alt: 'Café Sur' }],
    });
  });

  it('sin description ni coverUrl arma la descripción y usa la imagen por defecto', async () => {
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
    expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url: '/og.jpg' })]);
    expect(metadata.alternates?.canonical).toBe('/comercios/cafe-sur');
  });

  it('rn24 un comercio inexistente o desactivado no se indexa ni lleva canonical', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 404 }));

    const metadata = await buildMerchantMetadata('no-existe', {
      apiOrigin: 'https://api.cartio.test',
      fetchFn,
    });

    expect(metadata).toEqual({ ...GENERIC_MERCHANT_METADATA, robots: { index: false } });
  });

  it.each([
    ['un 500', () => Promise.resolve(new Response(null, { status: 500 }))],
    ['un JSON que no cumple el esquema', () => Promise.resolve(new Response('{}'))],
    ['un timeout', () => Promise.reject(new DOMException('Timeout', 'TimeoutError'))],
  ])('ante %s usa el respaldo genérico con su canonical', async (_label, response) => {
    const metadata = await buildMerchantMetadata('cafe-sur', {
      apiOrigin: 'https://api.cartio.test',
      fetchFn: vi.fn<typeof fetch>().mockImplementation(response),
    });

    expect(metadata).toMatchObject({
      ...GENERIC_MERCHANT_METADATA,
      alternates: { canonical: '/comercios/cafe-sur' },
      openGraph: { url: '/comercios/cafe-sur' },
      twitter: { card: 'summary_large_image' },
    });
  });

  it('en modo demo la ficha no se indexa', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(validProfile)));

    const metadata = await buildMerchantMetadata('cafe-sur', {
      apiOrigin: 'https://api.cartio.test',
      fetchFn,
    });

    expect(metadata.title).toBe('Café Sur · Cartio');
    expect(metadata.robots).toEqual({ index: false });
  });
});
