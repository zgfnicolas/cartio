import {
  favoriteListResponseSchema,
  merchantCategoryLeadersResponseSchema,
  homeHighlightsResponseSchema,
  profileResponseSchema,
} from '@cartio/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AssistantPanel } from '@/components/assistant/assistant-panel';
import { AssistantProvider } from '@/components/assistant/assistant-provider';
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

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
  useRouter: () => ({ push: pushMock }),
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

function renderLanding(tab: Tab = createTab(), hasSessionCookie = false) {
  return render(<HomeLanding hasSessionCookie={hasSessionCookie} />, {
    wrapper: sessionWrapper(tab),
  });
}

beforeEach(() => {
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
    http.get(apiUrl('/home/highlights'), () =>
      HttpResponse.json(
        homeHighlightsResponseSchema.parse({
          merchants: [sampleMerchant],
          menuItems: [sampleMenuItem],
        }),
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
          sharedAccount: false,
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
  it('rn47 para visitantes muestra hero por categoría, cinta de categorías, destacados, explicación, simulador, roles y CTA único y pasa axe', async () => {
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
    screen.getByRole('heading', { level: 2, name: 'Dos roles, una misma mesa' });
    screen.getByRole('heading', { level: 2, name: '¿Tenés un comercio gastronómico?' });

    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    expect(screen.queryByRole('link', { name: 'Ver todos' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Crear cuenta gratis' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Conocé cómo sumar tu comercio' })).toBeNull();

    expect(screen.getByRole('link', { name: 'Explorar platos' }).getAttribute('href')).toBe(
      '/platos',
    );
    expect(screen.getByRole('link', { name: 'Probar demo' }).getAttribute('href')).toBe('/demo');
    expect(screen.queryByRole('link', { name: 'Explorar ahora' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Probar demo en un clic' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Cómo funciona' })).toBeNull();
    const aiButton = screen.getByRole('button', { name: 'Preguntar a la IA' });
    await user.click(aiButton);
    expect(pushMock).toHaveBeenCalledWith('/asistente');
    const onboardingLinks = screen.getAllByRole('link', { name: 'Sumá tu comercio' });
    expect(onboardingLinks).toHaveLength(1);

    expect(screen.queryByText('Sin hardware extra · Desde cualquier navegador')).toBeNull();
    await screen.findByRole('heading', { level: 4, name: 'Café Sur' });
    screen.getByRole('heading', { level: 4, name: 'Chipá relleno' });
    expect(screen.getByRole('link', { name: 'Ver todos los comercios' }).getAttribute('href')).toBe(
      '/comercios',
    );
    expect(screen.getByRole('link', { name: 'Ver todos los platos' }).getAttribute('href')).toBe(
      '/platos',
    );
    expect(screen.queryByRole('button', { name: /Cargar más|Ver más platos/ })).toBeNull();

    const stampBtn = await screen.findByRole('button', { name: 'Estampar sello de prueba' });
    await user.click(stampBtn);
    await user.click(stampBtn);
    screen.getByText('Recompensa lista · Café gratis');
    screen.getByRole('button', { name: 'Reiniciar ejemplo' });

    await expectNoAxeViolations(container);
  });

  it('rn47 el buscador de la portada lleva al catálogo de comercios con la búsqueda', async () => {
    const user = userEvent.setup();
    renderLanding();
    await screen.findByRole('heading', { level: 4, name: 'Café Sur' });

    await user.type(
      screen.getByRole('searchbox', { name: 'Buscar comercio o dirección' }),
      '  parrilla  {Enter}',
    );

    expect(pushMock).toHaveBeenCalledWith('/comercios?q=parrilla');
  });

  it('rn47 sin comercios ni platos publicados lo dice en cada lista', async () => {
    server.use(
      http.get(apiUrl('/home/highlights'), () =>
        HttpResponse.json({ merchants: [], menuItems: [] }),
      ),
    );
    renderLanding();

    await screen.findByText('Todavía no hay comercios publicados');
    screen.getByText('Todavía no hay platos publicados');
  });

  it('rn47 si fallan los destacados avisa y permite reintentar', async () => {
    let fail = true;
    server.use(
      http.get(apiUrl('/home/highlights'), () =>
        fail
          ? new HttpResponse('', { status: 500 })
          : HttpResponse.json({ merchants: [sampleMerchant], menuItems: [] }),
      ),
    );
    const user = userEvent.setup();
    renderLanding();

    await screen.findByText('No pudimos cargar los destacados', undefined, { timeout: 5000 });
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    await screen.findByRole('heading', { level: 4, name: 'Café Sur' });
  });

  it('para visitantes sin demo reemplaza el CTA por Ver mapa', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    renderLanding();

    await screen.findByRole('heading', {
      level: 1,
      name: 'Elegí qué comer hoy, sumá sellos y canjeá recompensas',
    });
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ver mapa' }).getAttribute('href')).toBe(
      '/comercios?view=map',
    );
    screen.getByRole('button', { name: 'Preguntar a la IA' });
  });

  it('mientras se verifica la sesión muestra cabecera compacta y hub sin marketing de visitantes', () => {
    const refresh = heldPost('/auth/refresh', () => sessionResponse(fakeAccessToken('u1')));
    const tab = createTab();
    tab.hint.set();
    renderLanding(tab, true);

    screen.getByRole('heading', { level: 1, name: '¿Qué comemos hoy?' });
    screen.getByRole('heading', { level: 2, name: 'Explorá tu zona' });
    expect(screen.queryByRole('heading', { name: 'Juntá sellos en cada visita' })).toBeNull();
    expect(
      screen.queryByRole('heading', { name: 'Cómo funcionan los sellos y canjes' }),
    ).toBeNull();
    expect(screen.queryByRole('heading', { name: '¿Tenés un comercio gastronómico?' })).toBeNull();
    refresh.release();
  });

  it('rnf03 sin la cookie de sesión arma la portada del visitante sin esperar a la sesión', () => {
    const refresh = heldPost('/auth/refresh', () => sessionResponse(fakeAccessToken('u1')));
    const tab = createTab();
    tab.hint.set();
    renderLanding(tab);

    screen.getByRole('heading', {
      level: 1,
      name: 'Elegí qué comer hoy, sumá sellos y canjeá recompensas',
    });
    refresh.release();
  });

  it('con sesión iniciada muestra cabecera compacta sin accesos duplicados y los destacados y pasa axe', async () => {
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
            sharedAccount: false,
            photoUrl: null,
          }),
        ),
      ),
    );
    const tab = createTab();
    tab.hint.set();

    const { container } = renderLanding(tab);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /¿Qué comemos hoy, Cliente\?/ }),
      ).toBeTruthy();
    });
    expect(screen.queryByRole('navigation', { name: 'Accesos rápidos' })).toBeNull();
    await screen.findByText(
      'Explorá comercios abiertos, platos mejor puntuados y tus sellos en un solo lugar.',
    );
    expect(screen.queryByText('Sin hardware extra · Desde cualquier navegador')).toBeNull();
    await screen.findByRole('heading', { level: 4, name: 'Café Sur' });
    screen.getByRole('heading', { level: 4, name: 'Chipá relleno' });
    expect(screen.getByRole('link', { name: 'Ver todos los comercios' }).getAttribute('href')).toBe(
      '/comercios',
    );
    expect(screen.getByRole('link', { name: 'Ver todos los platos' }).getAttribute('href')).toBe(
      '/platos',
    );
    expect(screen.queryByRole('button', { name: /Cargar más|Ver más platos/ })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn27 no muestra menciones de sellos ni accesos de cliente a administradores', async () => {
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
            sharedAccount: false,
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
    expect(screen.queryByRole('navigation', { name: 'Accesos rápidos' })).toBeNull();
    expect(screen.queryByText(/tus sellos/i)).toBeNull();
    screen.getByText('Explorá comercios abiertos y platos publicados en el directorio.');
  });

  it('rn27 y rn30 dentro de AssistantProvider "Preguntar a la IA" abre el panel de visitante sin navegar a /asistente', async () => {
    const user = userEvent.setup();
    const tab = createTab();
    render(
      <AssistantProvider>
        <HomeLanding hasSessionCookie={false} />
        <AssistantPanel />
      </AssistantProvider>,
      { wrapper: sessionWrapper(tab) },
    );

    const aiButton = await screen.findByRole('button', { name: 'Preguntar a la IA' });
    await user.click(aiButton);
    expect(pushMock).not.toHaveBeenCalled();
    await screen.findByRole('heading', { name: 'Preguntale a Cartio dónde comer' });
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
