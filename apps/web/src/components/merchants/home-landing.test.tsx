import {
  favoriteListResponseSchema,
  merchantCategoryLeadersResponseSchema,
  merchantListResponseSchema,
  profileResponseSchema,
  publicMenuItemCatalogResponseSchema,
} from '@cartio/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import {
  apiUrl,
  createTab,
  fakeAccessToken,
  heldPost,
  sessionResponse,
  sessionWrapper,
  type Tab,
} from '../../../test/session';
import { HomeLanding } from './home-landing';

const pushMock = vi.fn();
let currentSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useSearchParams: () => currentSearchParams,
  useRouter: () => ({ push: pushMock }),
}));

vi.mock('./merchant-map', () => ({
  MerchantMap: () => <section aria-label="Mapa de comercios" />,
}));

const sampleMerchant = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe' as const,
  address: 'Av. Corrientes 1234',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  averageScore: 4.5,
  reviewCount: 12,
  isNew: false,
  openNow: true,
  featuredReward: { name: 'Café de especialidad', stampCost: 5 },
};

const sampleMenuItem = {
  id: '00000000-0000-4000-8000-000000000010',
  name: 'Chipá relleno',
  description: 'Queso criollo recién horneado',
  priceCents: 220000,
  photoUrl: null,
  tags: ['gluten_free' as const],
  categoryName: 'Panadería',
  averageScore: 4.8,
  reviewCount: 9,
  isNew: false,
  merchant: {
    id: sampleMerchant.id,
    slug: sampleMerchant.slug,
    name: sampleMerchant.name,
    typeSlug: sampleMerchant.typeSlug,
    address: sampleMerchant.address,
    priceRange: sampleMerchant.priceRange,
    logoUrl: null,
    openNow: true,
    featuredReward: sampleMerchant.featuredReward,
  },
};

function renderLanding(tab: Tab = createTab()) {
  return render(<HomeLanding />, { wrapper: sessionWrapper(tab) });
}

beforeEach(() => {
  currentSearchParams = new URLSearchParams();
  pushMock.mockReset();
  server.use(
    http.get(apiUrl('/merchants/category-leaders'), () =>
      HttpResponse.json(
        merchantCategoryLeadersResponseSchema.parse({
          categories: [{ slug: 'cafe', name: 'Cafetería', activeCount: 1, openCount: 1 }],
          leaders: [
            {
              category: { slug: 'cafe', name: 'Cafetería' },
              merchant: sampleMerchant,
            },
          ],
          stampsPodium: [sampleMerchant],
        }),
      ),
    ),
    http.get(apiUrl('/merchants'), () =>
      HttpResponse.json(
        merchantListResponseSchema.parse({ items: [sampleMerchant], nextCursor: null }),
      ),
    ),
    http.get(apiUrl('/menu-items'), () =>
      HttpResponse.json(
        publicMenuItemCatalogResponseSchema.parse({ items: [sampleMenuItem], nextCursor: null }),
      ),
    ),
    http.get(apiUrl('/me/favorites'), () =>
      HttpResponse.json(favoriteListResponseSchema.parse({ items: [] })),
    ),
    http.get(apiUrl('/me'), () =>
      HttpResponse.json(
        profileResponseSchema.parse({
          id: '00000000-0000-4000-8000-000000000099',
          name: 'Ana Demo',
          email: 'ana@cartio-demo.invalid',
          role: 'customer',
          emailVerified: true,
          photoUrl: null,
        }),
      ),
    ),
  );
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllEnvs();
});

describe('HomeLanding', () => {
  it('para visitantes muestra hero por categoría, cinta de categorías, hub unificado, explicación, simulador, roles y CTA único y pasa axe', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    const user = userEvent.setup();
    const { container } = renderLanding();

    await screen.findByRole('heading', {
      level: 1,
      name: 'Elegí qué comer hoy, sumá sellos y canjeá recompensas',
    });
    screen.getByRole('heading', { level: 2, name: 'Explorá tu zona' });
    screen.getByRole('heading', { level: 2, name: 'Cómo funcionan los sellos y canjes' });
    screen.getByRole('heading', { level: 2, name: 'Juntá sellos en cada visita' });
    screen.getByRole('heading', { level: 2, name: 'Mejor puntuados' });
    screen.getByRole('heading', { level: 2, name: 'Dos roles, una misma mesa' });
    screen.getByRole('heading', { level: 2, name: '¿Tenés un comercio gastronómico?' });

    const modeGroup = screen.getByRole('group', { name: 'Tipo de búsqueda' });
    within(modeGroup).getByRole('button', { name: /Comercios · Lista/ });
    within(modeGroup).getByRole('button', { name: 'Platos', pressed: false });
    expect(screen.queryByRole('tablist', { name: 'Vista de comercios' })).toBeNull();
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Ver todos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Crear cuenta gratis' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Conocé cómo sumar tu comercio' })).toBeNull();

    expect(screen.getByRole('link', { name: 'Explorar ahora' }).getAttribute('href')).toBe(
      '#explorar',
    );
    expect(screen.getByRole('link', { name: 'Probar demo en un clic' }).getAttribute('href')).toBe(
      '/demo',
    );
    const onboardingLinks = screen.getAllByRole('link', { name: 'Sumá tu comercio' });
    expect(onboardingLinks).toHaveLength(1);

    expect(screen.queryByText('Sin hardware extra · Desde cualquier navegador')).toBeNull();
    await screen.findByRole('heading', { level: 3, name: 'Café Sur' });

    const stampBtn = screen.getByRole('button', { name: 'Estampar sello de prueba' });
    await user.click(stampBtn);
    await user.click(stampBtn);
    screen.getByText('Recompensa lista · Café gratis');
    screen.getByRole('button', { name: 'Reiniciar ejemplo' });

    await expectNoAxeViolations(container);
  });

  it('cuando la URL tiene ?mode=platos abre el modo Platos con filtros estandarizados', async () => {
    currentSearchParams = new URLSearchParams('mode=platos');
    renderLanding();

    const modeGroup = screen.getByRole('group', { name: 'Tipo de búsqueda' });
    within(modeGroup).getByRole('button', { name: 'Platos', pressed: true });
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    await screen.findByRole('heading', { level: 3, name: 'Chipá relleno' });
  });

  it('para visitantes sin demo reemplaza el CTA por Ver mapa', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    renderLanding();

    await screen.findByRole('heading', {
      level: 1,
      name: 'Elegí qué comer hoy, sumá sellos y canjeá recompensas',
    });
    expect(screen.queryByRole('link', { name: 'Probar demo en un clic' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver mapa' }).getAttribute('href')).toBe(
      '/?view=map#explorar',
    );
  });

  it('mientras se verifica la sesión muestra cabecera compacta y hub sin marketing de visitantes', () => {
    const refresh = heldPost('/auth/refresh', () => sessionResponse(fakeAccessToken('u1')));
    const tab = createTab();
    tab.hint.set();
    renderLanding(tab);

    screen.getByRole('heading', { level: 1, name: '¿Qué comemos hoy?' });
    screen.getByRole('heading', { level: 2, name: 'Explorá tu zona' });
    expect(screen.queryByRole('heading', { name: 'Juntá sellos en cada visita' })).toBeNull();
    expect(
      screen.queryByRole('heading', { name: 'Cómo funcionan los sellos y canjes' }),
    ).toBeNull();
    expect(screen.queryByRole('heading', { name: '¿Tenés un comercio gastronómico?' })).toBeNull();
    refresh.release();
  });

  it('con sesión iniciada muestra accesos rápidos y el hub unificado y pasa axe', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    server.use(
      http.post(apiUrl('/auth/refresh'), () => sessionResponse(fakeAccessToken('u1'))),
      http.get(apiUrl('/me'), () =>
        HttpResponse.json(
          profileResponseSchema.parse({
            id: '00000000-0000-4000-8000-000000000077',
            name: 'Cliente Demo',
            email: 'cliente@cartio-demo.invalid',
            role: 'customer',
            emailVerified: true,
            photoUrl: null,
          }),
        ),
      ),
    );
    const tab = createTab();
    tab.hint.set();

    const { container } = renderLanding(tab);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /¿Qué comemos hoy/ })).toBeTruthy();
    });
    expect((await screen.findByRole('link', { name: 'Mis sellos' })).getAttribute('href')).toBe(
      '/mis-sellos',
    );
    expect(screen.getByRole('link', { name: 'Mi QR' }).getAttribute('href')).toBe('/mi-qr');
    expect(screen.getByRole('link', { name: 'Favoritos' }).getAttribute('href')).toBe('/favoritos');
    expect(screen.queryByText('Sin hardware extra · Desde cualquier navegador')).toBeNull();
    await screen.findByRole('heading', { level: 3, name: 'Café Sur' });
    await expectNoAxeViolations(container);
  });

  it('rn27 no muestra accesos de cliente (Mis sellos, Mi QR, Favoritos) a administradores', async () => {
    server.use(
      http.post(apiUrl('/auth/refresh'), () => sessionResponse(fakeAccessToken('admin-1'))),
      http.get(apiUrl('/me'), () =>
        HttpResponse.json(
          profileResponseSchema.parse({
            id: '00000000-0000-4000-8000-000000000088',
            name: 'Admin Demo',
            email: 'admin@cartio-demo.invalid',
            role: 'admin',
            emailVerified: true,
            photoUrl: null,
          }),
        ),
      ),
    );
    const tab = createTab();
    tab.hint.set();
    renderLanding(tab);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /¿Qué comemos hoy, Admin\?/ }),
      ).toBeTruthy();
    });
    expect(screen.queryByRole('link', { name: 'Mis sellos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Mi QR' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Favoritos' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Explorar' }).getAttribute('href')).toBe('#explorar');
  });

  it('si falla category-leaders muestra error con Reintentar en el podio', async () => {
    server.use(
      http.get(apiUrl('/merchants/category-leaders'), () =>
        HttpResponse.json({ title: 'error' }, { status: 500 }),
      ),
    );
    renderLanding();
    await screen.findByText('No pudimos cargar los comercios destacados');
    screen.getByRole('button', { name: 'Reintentar' });
  });
});
