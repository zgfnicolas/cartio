// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GET as llms } from '../../../app/llms.txt/route';
import robots from '../../../app/robots';
import sitemap from '../../../app/sitemap';
import { protectedPathPrefixes } from '../auth/route-protection';
import { faqJsonLd, merchantJsonLd } from './json-ld';
import { listMerchantSlugs } from './list-merchant-slugs';
import { absoluteUrl, indexablePaths, siteUrl } from './site';

const merchant = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe' as const,
  description: null,
  address: 'Av. Costanera 1234',
  location: { longitude: -58.83, latitude: -27.47 },
  phone: null,
  whatsapp: null,
  socialLinks: {},
  priceRange: 2,
  services: [],
  paymentMethods: [],
  logoUrl: null,
  coverUrl: null,
  openingHours: [{ dayOfWeek: 0, opensAt: '00:00', closesAt: '00:00' }],
  averageScore: 4.6,
  reviewCount: 3,
  isNew: false,
  openNow: true,
};

const card = (slug: string) => ({
  id: '00000000-0000-4000-8000-000000000001',
  slug,
  name: slug,
  typeSlug: 'cafe',
  address: 'Calle 1',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  averageScore: null,
  reviewCount: 0,
  isNew: true,
  openNow: true,
  featuredReward: null,
});

const page = (items: object[], nextCursor: string | null) =>
  new Response(JSON.stringify({ items, nextCursor }), { status: 200 });

const api = { apiOrigin: 'https://api.cartio.test' };

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', '');
  vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', '');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function stubApi() {
  vi.stubEnv('API_ORIGIN', api.apiOrigin);
  const fetchFn = vi
    .fn<typeof fetch>()
    .mockImplementation(() => Promise.resolve(page([card('cafe-sur')], null)));
  vi.stubGlobal('fetch', fetchFn);
  return fetchFn;
}

describe('SEO y AEO (#449)', () => {
  it('toma la dirección de producción de Vercel y en local usa la de desarrollo', () => {
    expect(siteUrl('cartio-ar.vercel.app')).toBe('https://cartio-ar.vercel.app');
    expect(siteUrl('')).toBe('http://localhost:5173');
  });

  it('arma las URL con el host de producción que define Vercel', () => {
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'cartio-ar.vercel.app');

    expect(absoluteUrl('/platos')).toBe('https://cartio-ar.vercel.app/platos');
  });

  it('robots excluye las pantallas privadas sin tapar ninguna página pública', () => {
    const { rules, sitemap: sitemapUrl } = robots();
    const disallow = (rules as { disallow: string[] }).disallow;

    expect(disallow).toEqual([...protectedPathPrefixes, '/api/']);
    for (const path of indexablePaths) {
      expect(disallow.filter((prefix) => path.startsWith(prefix))).toEqual([]);
    }
    expect(sitemapUrl).toBe('http://localhost:5173/sitemap.xml');
  });

  it('el sitemap recorre todas las páginas del listado', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([card('uno')], 'siguiente'))
      .mockResolvedValueOnce(page([card('dos')], null));

    await expect(listMerchantSlugs({ ...api, fetchFn })).resolves.toEqual(['uno', 'dos']);
    expect(fetchFn.mock.calls[1]![0]).toBe(
      'https://api.cartio.test/api/v1/merchants?limit=50&cursor=siguiente',
    );
    // El listado del sitemap se guarda 1 h.
    const init = fetchFn.mock.calls[0]![1];
    expect(init?.next).toEqual({ revalidate: 3600 });
    expect(init?.cache).toBeUndefined();
  });

  it('si una página del listado falla, no devuelve comercios', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([card('uno')], 'siguiente'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));

    await expect(listMerchantSlugs({ ...api, fetchFn })).resolves.toEqual([]);
  });

  it('si el recorrido del listado pasa el plazo, no devuelve comercios', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(() => {
      vi.advanceTimersByTime(6_000);
      return Promise.resolve(page([card('uno')], 'siguiente'));
    });

    await expect(listMerchantSlugs({ ...api, fetchFn })).resolves.toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('#449 fuera del modo demo el sitemap lista las fichas del listado público', async () => {
    stubApi();

    const urls = (await sitemap()).map(({ url }) => url);

    expect(urls).toHaveLength(indexablePaths.length + 1);
    expect(urls).toContain('http://localhost:5173/comercios/cafe-sur');
  });

  it('en modo demo el sitemap no lista fichas ni se las pide a la API', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    const fetchFn = stubApi();

    const urls = (await sitemap()).map(({ url }) => url);

    expect(urls).toHaveLength(indexablePaths.length);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('llms.txt describe el sitio, no lista comercios y en modo demo lo aclara', async () => {
    const fetchFn = stubApi();

    const text = await llms().text();
    expect(text).toContain('(http://localhost:5173/platos)');
    expect(text).toContain('(http://localhost:5173/sitemap.xml)');
    expect(text).not.toContain('demostración');
    expect(fetchFn).not.toHaveBeenCalled();

    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    expect(await llms().text()).toContain('ficticios');
  });

  // El promedio va en los dos casos: el mínimo tiene que frenarlo por sí solo.
  it('rn14 con 2 reseñas no publica la Puntuación', () => {
    const data = merchantJsonLd({ ...merchant, reviewCount: 2, averageScore: 4.6666 });

    expect(data).not.toHaveProperty('aggregateRating');
  });

  it('rn14 con 3 reseñas la publica, con un decimal', () => {
    const data = merchantJsonLd({ ...merchant, reviewCount: 3, averageScore: 4.6666 });

    expect(data.aggregateRating).toMatchObject({ ratingValue: 4.7, reviewCount: 3 });
  });

  it('describe el comercio con su tipo, y 24 horas sale como el día completo', () => {
    const data = merchantJsonLd(merchant);

    expect(data['@type']).toBe('CafeOrCoffeeShop');
    expect(data.priceRange).toBe('$$');
    expect(data.openingHoursSpecification).toEqual([
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: 'https://schema.org/Sunday',
        opens: '00:00',
        closes: '23:59',
      },
    ]);
  });

  it('un horario común conserva la apertura y el cierre', () => {
    const data = merchantJsonLd({
      ...merchant,
      openingHours: [{ dayOfWeek: 1, opensAt: '08:00', closesAt: '20:00' }],
    });

    expect(data.openingHoursSpecification[0]).toMatchObject({
      dayOfWeek: 'https://schema.org/Monday',
      opens: '08:00',
      closes: '20:00',
    });
  });

  it('arma las preguntas frecuentes', () => {
    expect(faqJsonLd([{ question: '¿Qué?', answer: 'Esto.' }]).mainEntity).toEqual([
      {
        '@type': 'Question',
        name: '¿Qué?',
        acceptedAnswer: { '@type': 'Answer', text: 'Esto.' },
      },
    ]);
  });
});
