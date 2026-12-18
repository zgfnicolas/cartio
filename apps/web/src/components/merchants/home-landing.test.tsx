import { favoriteListResponseSchema, merchantListResponseSchema } from '@cartio/shared';
import { render, screen, waitFor } from '@testing-library/react';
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

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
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

function renderLanding(tab: Tab = createTab()) {
  return render(<HomeLanding />, { wrapper: sessionWrapper(tab) });
}

beforeEach(() => {
  server.use(
    http.get(apiUrl('/merchants'), () =>
      HttpResponse.json(
        merchantListResponseSchema.parse({ items: [sampleMerchant], nextCursor: null }),
      ),
    ),
    http.get(apiUrl('/me/favorites'), () =>
      HttpResponse.json(favoriteListResponseSchema.parse({ items: [] })),
    ),
  );
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllEnvs();
});

describe('HomeLanding', () => {
  it('para visitantes con demo habilitada muestra el hero, cómo funciona, el directorio, el CTA final y pasa axe', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    const { container } = renderLanding();

    await screen.findByRole('heading', {
      level: 1,
      name: 'Descubrí menús de tu barrio, sumá sellos y canjeá recompensas',
    });
    screen.getByRole('heading', { level: 2, name: 'Cómo funciona Cartio' });
    const directoryHeading = screen.getByRole('heading', { level: 2, name: 'Comercios' });
    expect(directoryHeading.closest('#comercios')).not.toBeNull();
    screen.getByRole('heading', { level: 2, name: '¿Tenés un comercio gastronómico?' });

    expect(screen.getByRole('link', { name: 'Probar demo en un clic' }).getAttribute('href')).toBe(
      '/demo',
    );
    expect(screen.getByRole('link', { name: 'Ver comercios' }).getAttribute('href')).toBe(
      '#comercios',
    );
    const onboardingLinks = screen.getAllByRole('link', { name: 'Sumá tu comercio' });
    expect(onboardingLinks).toHaveLength(2);
    for (const link of onboardingLinks) {
      expect(link.getAttribute('href')).toBe('/sumar-comercio');
    }

    await screen.findByRole('heading', { level: 3, name: 'Café Sur' });
    await expectNoAxeViolations(container);
  });

  it('para visitantes sin demo reemplaza el CTA primario por Explorar comercios', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    renderLanding();

    await screen.findByRole('heading', {
      level: 1,
      name: 'Descubrí menús de tu barrio, sumá sellos y canjeá recompensas',
    });
    expect(screen.queryByRole('link', { name: 'Probar demo en un clic' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Explorar comercios' }).getAttribute('href')).toBe(
      '#comercios',
    );
  });

  it('mientras se verifica la sesión muestra directo Comercios como h1 sin hero', () => {
    const refresh = heldPost('/auth/refresh', () => sessionResponse(fakeAccessToken('u1')));
    const tab = createTab();
    tab.hint.set();
    renderLanding(tab);

    screen.getByRole('heading', { level: 1, name: 'Comercios' });
    expect(screen.queryByRole('heading', { name: 'Cómo funciona Cartio' })).toBeNull();
    refresh.release();
  });

  it('con sesión iniciada muestra directo el catálogo sin bandas para visitantes y pasa axe', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    server.use(http.post(apiUrl('/auth/refresh'), () => sessionResponse(fakeAccessToken('u1'))));
    const tab = createTab();
    tab.hint.set();

    const { container } = renderLanding(tab);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Comercios' })).toBeTruthy();
    });
    await screen.findByRole('heading', { level: 2, name: 'Café Sur' });
    expect(screen.queryByRole('heading', { name: 'Cómo funciona Cartio' })).toBeNull();
    expect(screen.queryByRole('heading', { name: '¿Tenés un comercio gastronómico?' })).toBeNull();
    await expectNoAxeViolations(container);
  });
});
