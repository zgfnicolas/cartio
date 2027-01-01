import {
  favoriteListResponseSchema,
  menuResponseSchema,
  merchantProfileResponseSchema,
  publicReviewListResponseSchema,
} from '@cartio/shared';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import {
  apiUrl,
  createTab,
  fakeAccessToken,
  sessionWrapper,
  type Tab,
} from '../../../test/session';
import { MerchantProfileScreen } from './merchant-profile-screen';

const pushMock = vi.fn();
const replaceMock = vi.fn((url: string) => {
  currentSearch = url.startsWith('?') ? url.slice(1) : '';
});
let currentSearch = '';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  useSearchParams: () => new URLSearchParams(currentSearch),
}));

const fullProfile = merchantProfileResponseSchema.parse({
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  description: 'Café de especialidad y pastelería casera.',
  address: 'Av. Corrientes 1234',
  location: { longitude: -58.3816, latitude: -34.6037 },
  phone: '+54 11 4321-0000',
  whatsapp: '+54 9 11 5555-0000',
  socialLinks: { Instagram: 'https://instagram.com/cafesur' },
  priceRange: 2,
  services: ['wifi', 'outdoor_seating'],
  paymentMethods: ['cash', 'transfer'],
  logoUrl: 'https://demo.supabase.co/storage/v1/object/public/cartio/logo.png',
  coverUrl: 'https://demo.supabase.co/storage/v1/object/public/cartio/cover.jpg',
  openingHours: [
    { dayOfWeek: 1, opensAt: '08:00', closesAt: '20:00' },
    { dayOfWeek: 6, opensAt: '00:00', closesAt: '00:00' },
  ],
  averageScore: 4.7,
  reviewCount: 18,
  isNew: false,
  openNow: true,
});

// Categorías e ítems desordenados por `sortOrder` + una categoría vacía que no debe mostrarse.
const fullMenu = menuResponseSchema.parse({
  merchantId: fullProfile.id,
  slug: 'cafe-sur',
  categories: [
    {
      id: '00000000-0000-4000-8000-000000000012',
      name: 'Sin ítems',
      sortOrder: 0,
      items: [],
    },
    {
      id: '00000000-0000-4000-8000-000000000011',
      name: 'Pastelería',
      sortOrder: 2,
      items: [
        {
          id: '00000000-0000-4000-8000-000000000021',
          categoryId: '00000000-0000-4000-8000-000000000011',
          name: 'Medialuna sin TACC',
          description: null,
          priceCents: 150000,
          photoUrl: null,
          tags: ['gluten_free'],
          available: false,
          sortOrder: 0,
          averageScore: null,
          reviewCount: 1,
          isNew: true,
        },
      ],
    },
    {
      id: '00000000-0000-4000-8000-000000000010',
      name: 'Cafetería',
      sortOrder: 1,
      items: [
        {
          id: '00000000-0000-4000-8000-000000000022',
          categoryId: '00000000-0000-4000-8000-000000000010',
          name: 'Cortado',
          description: null,
          priceCents: 290000,
          photoUrl: null,
          tags: [],
          available: true,
          sortOrder: 2,
          averageScore: null,
          reviewCount: 0,
          isNew: true,
        },
        {
          id: '00000000-0000-4000-8000-000000000020',
          categoryId: '00000000-0000-4000-8000-000000000010',
          name: 'Flat White',
          description: 'Doble espresso con leche vaporizada',
          priceCents: 380000,
          photoUrl: 'https://demo.supabase.co/storage/v1/object/public/cartio/flat-white.jpg',
          tags: ['vegan'],
          available: true,
          sortOrder: 1,
          averageScore: 4.8,
          reviewCount: 10,
          isNew: false,
        },
      ],
    },
  ],
});

const emptyReviews = publicReviewListResponseSchema.parse({
  items: [],
  nextCursor: null,
});

const fullReviews = publicReviewListResponseSchema.parse({
  items: [
    {
      id: '00000000-0000-4000-8000-000000000101',
      merchantId: fullProfile.id,
      authorName: 'Lucía',
      overall: 5,
      food: null,
      service: null,
      ambience: null,
      cleanliness: null,
      valueForMoney: null,
      mealTime: null,
      serviceMode: null,
      occasion: null,
      spendPerPersonCents: null,
      waitTime: null,
      tags: ['friendly_staff'],
      title: 'Muy recomendable',
      body: 'Excelente café de especialidad y atención súper cordial, volveríamos sin dudas.',
      wouldReturn: true,
      items: [
        {
          id: '00000000-0000-4000-8000-000000000201',
          menuItemId: '00000000-0000-4000-8000-000000000020',
          name: 'Flat White',
          score: 5,
          tags: [],
          comment: null,
          recommends: true,
        },
      ],
      photos: [],
      reply: {
        body: '¡Gracias por visitarnos!',
        createdAt: '2026-12-09T20:00:00.000Z',
        editedAt: null,
      },
      createdAt: '2026-12-09T18:00:00.000Z',
      editedAt: null,
    },
  ],
  nextCursor: null,
});

function renderScreen(slug = 'cafe-sur', tab: Tab = createTab()) {
  return render(<MerchantProfileScreen slug={slug} />, { wrapper: sessionWrapper(tab) });
}

const screenTimeout = { timeout: 15_000 };

afterEach(() => {
  // Por si un test que fija la fecha falla antes de restaurarla: que no se filtre a los siguientes.
  vi.useRealTimers();
  currentSearch = '';
  localStorage.clear();
  window.history.replaceState({}, '', '/');
  pushMock.mockClear();
});

describe('MerchantProfileScreen', screenTimeout, () => {
  it('muestra esqueleto mientras carga y pasa axe', async () => {
    const deferred = Promise.withResolvers<void>();
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', async () => {
        await deferred.promise;
        return HttpResponse.json(fullProfile);
      }),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(emptyReviews)),
    );

    const { container } = renderScreen();

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-busy')).toBe('true');
    screen.getByText('Cargando comercio…');
    await expectNoAxeViolations(container);

    deferred.resolve();
    await screen.findByRole('heading', { level: 1, name: 'Café Sur' });
  });

  it('el esqueleto reserva la portada aunque el comercio no tenga, para que nada salte', async () => {
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () =>
        HttpResponse.json({ ...fullProfile, coverUrl: null }),
      ),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(emptyReviews)),
    );
    const { container } = renderScreen();
    expect(container.querySelector('[data-slot="skeleton"].h-44')).not.toBeNull();
    await screen.findByRole('heading', { level: 1, name: 'Café Sur' });
    // Sin portada: el bloque de la misma altura con las iniciales.
    const coverBlock = container.querySelector('.h-44');
    expect(coverBlock?.textContent).toBe('CS');
  });

  it('rn14 rn41 muestra la ficha del tablero: encabezado, datos, acciones y pestañas, y pasa axe', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Lunes 14/12/2026 a las 10:00 de Argentina.
    vi.setSystemTime(new Date('2026-12-14T13:00:00Z'));
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(fullProfile)),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(fullReviews)),
    );

    const { container } = renderScreen();
    const article = (
      await screen.findByRole('heading', { level: 1, name: 'Café Sur' })
    ).closest<HTMLElement>('article')!;
    vi.useRealTimers();

    // Encabezado: "←" y "Favorito" (P1). Ya no está "Volver a comercios".
    expect(within(article).getByRole('link', { name: 'Volver' }).getAttribute('href')).toBe(
      '/comercios',
    );
    expect(screen.queryByText('Volver a comercios')).toBeNull();

    // Nombre, tipo, precio y Puntuación (P3).
    // "Cafetería" es el tipo (badge) y también una categoría del menú.
    expect(
      within(article)
        .getAllByText('Cafetería')
        .some((element) => element.closest('[data-slot="badge"]')),
    ).toBe(true);
    within(article).getByText('Rango de precio: hasta $15.000 por persona');
    within(article).getByText('Hasta $15.000 por persona', { ignore: '.sr-only' });
    expect(within(article).queryByText('$$')).toBeNull();
    expect(article.textContent).toContain('Puntuación 4,7');
    within(article).getByText('(18 reseñas)');
    within(article).getByText('Café de especialidad y pastelería casera.');

    // Datos en líneas (P4, P5): dirección, abierto con el horario de hoy, servicios y pagos.
    within(article).getByText('Av. Corrientes 1234');
    within(article).getByText('Abierto');
    within(article).getByText('· hoy de 08:00 a 20:00');
    within(article).getByText('Ver todos los horarios');
    // En el celular la semana empieza plegada.
    expect(within(article).getByText('Ver todos los horarios').closest('details')!.open).toBe(
      false,
    );
    within(article).getByText('08:00 a 20:00');
    within(article).getByText('24 hs');
    expect(article.textContent).toContain('Wi-Fi · Mesas afuera');
    expect(article.textContent).toContain('Efectivo · Transferencia o QR');

    // Acciones (P6 / HU-05): "Cómo llegar", "Llamar", WhatsApp y redes.
    const directionsLink = screen.getByRole('link', { name: 'Cómo llegar' });
    expect(directionsLink.getAttribute('href')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-34.6037%2C-58.3816',
    );
    expect(directionsLink.getAttribute('target')).toBe('_blank');
    expect(directionsLink.getAttribute('rel')).toBe('noopener noreferrer');
    expect(
      screen.getByRole('link', { name: 'Llamar al +54 11 4321-0000' }).getAttribute('href'),
    ).toBe('tel:+541143210000');
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe(
      'https://wa.me/5491155550000',
    );
    expect(screen.getByRole('link', { name: 'Instagram' }).getAttribute('href')).toBe(
      'https://instagram.com/cafesur',
    );

    // Portada y logo cargan de inmediato.
    const images = [...container.querySelectorAll('img')];
    expect(
      images.some(
        (img) =>
          img.getAttribute('src') === fullProfile.coverUrl &&
          img.getAttribute('loading') === 'eager',
      ),
    ).toBe(true);
    expect(images.some((img) => img.getAttribute('src') === fullProfile.logoUrl)).toBe(true);

    // Pestañas (P7): Menú por defecto, con las categorías ordenadas y la vacía filtrada.
    screen.getByRole('tab', { name: 'Menú', selected: true });
    screen.getByRole('tab', { name: 'Reseñas (18)', selected: false });
    const menuPanel = screen.getByRole('tabpanel', { name: 'Menú' });
    expect(menuPanel.querySelector('[class~="sticky"], [class*=":sticky"]')).toBeNull();
    await within(menuPanel).findByRole('heading', { level: 2, name: 'Cafetería' });
    expect(
      within(menuPanel)
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual(['Cafetería', 'Pastelería']);
    expect(
      within(menuPanel)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(['Flat White', 'Cortado', 'Medialuna sin TACC']);
    expect(
      within(menuPanel).getByRole('heading', { level: 3, name: 'Medialuna sin TACC' }).className,
    ).toContain('line-through');
    expect(screen.queryByText('Muy recomendable')).toBeNull();

    await expectNoAxeViolations(container);
  });

  it('cambiar a "Reseñas" muestra solo las reseñas y deja la pestaña en la URL', async () => {
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(fullProfile)),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(fullReviews)),
    );
    const user = userEvent.setup();
    const { rerender } = renderScreen();

    await user.click(await screen.findByRole('tab', { name: 'Reseñas (18)' }));
    expect(replaceMock).toHaveBeenCalledWith('?tab=resenas', { scroll: false });
    rerender(<MerchantProfileScreen slug="cafe-sur" />);

    const reviewsPanel = await screen.findByRole('tabpanel', { name: 'Reseñas (18)' });
    within(reviewsPanel).getByRole('heading', { level: 2, name: 'Reseñas verificadas' });
    await within(reviewsPanel).findByText('Muy recomendable');
    screen.getByText('¡Gracias por visitarnos!');
    expect(screen.queryByRole('heading', { name: 'Cafetería' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Menú' }));
    expect(replaceMock).toHaveBeenLastCalledWith('/', { scroll: false });
  });

  it('rn14 filtra platos del menú por búsqueda, destacados y etiqueta, y permite limpiar filtros (#419)', async () => {
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(fullProfile)),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(emptyReviews)),
    );
    const user = userEvent.setup();
    renderScreen();

    const search = await screen.findByRole('searchbox', { name: 'Buscar platos en el menú' });
    await user.type(search, 'Flat');
    expect(screen.getByRole('heading', { level: 3, name: 'Flat White' })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: 'Cortado' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    await user.click(screen.getByRole('button', { name: 'Destacados' }));
    expect(screen.getByRole('heading', { level: 3, name: 'Flat White' })).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 3, name: 'Cortado' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Sin TACC' }));
    await screen.findByText('No encontramos platos con esos filtros');
    await user.click(screen.getAllByRole('button', { name: 'Limpiar filtros' })[0]!);
    expect(screen.getByRole('heading', { level: 3, name: 'Cortado' })).toBeTruthy();
  });

  it('rn41 en pantallas anchas la semana de horarios se ve entera, el sidebar sincroniza categorías y se contrae reteniendo foco (#419)', async () => {
    // jsdom no trae `matchMedia`: se simula un viewport con soporte para el evento `change`.
    let isWide = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return isWide && query === '(min-width: 64rem)';
      },
      media: query,
      addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
    }));
    try {
      server.use(
        http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(fullProfile)),
        http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
        http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(fullReviews)),
      );
      const user = userEvent.setup();
      const firstRender = renderScreen();
      await screen.findByRole('heading', { level: 1, name: 'Café Sur' });
      const details = screen.getByText('Ver todos los horarios').closest('details')!;
      expect(details.open).toBe(true);
      const aside = screen.getByRole('complementary', { name: 'Datos del comercio' });
      // #423: el sidebar no duplica el logo ni el nombre del comercio (viven junto al h1).
      expect(within(aside).queryByText('Café Sur')).toBeNull();
      expect(aside.querySelector('img')).toBeNull();
      expect(
        screen
          .getByRole('heading', { level: 1, name: 'Café Sur' })
          .parentElement?.querySelector('img'),
      ).not.toBeNull();
      const categoriesNav = await within(aside).findByRole('navigation', {
        name: 'Categorías del menú',
      });
      expect(
        within(categoriesNav)
          .getByRole('link', { name: /Cafetería/ })
          .getAttribute('href'),
      ).toBe(
        `#categoria-${fullMenu.categories.find((category) => category.name === 'Cafetería')!.id}`,
      );
      expect(within(categoriesNav).getByRole('link', { name: /Pastelería/ })).toBeTruthy();

      // Al filtrar el menú, el sidebar oculta las categorías sin coincidencias para no dejar anclas muertas.
      await user.type(screen.getByRole('searchbox', { name: 'Buscar platos en el menú' }), 'Flat');
      expect(within(aside).queryByRole('link', { name: /Pastelería/ })).toBeNull();
      await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
      expect(within(aside).getByRole('link', { name: /Pastelería/ })).toBeTruthy();

      // Controles de "Secciones" en el sidebar: cambiar a Reseñas quita "Categorías".
      const sectionsNav = within(aside).getByRole('navigation', { name: 'Secciones de la ficha' });
      await user.click(within(sectionsNav).getByRole('button', { name: /Reseñas/ }));
      expect(replaceMock).toHaveBeenLastCalledWith('?tab=resenas', { scroll: false });
      currentSearch = 'tab=resenas';
      firstRender.rerender(<MerchantProfileScreen slug="cafe-sur" />);
      expect(within(aside).queryByRole('navigation', { name: 'Categorías del menú' })).toBeNull();

      // Contraer y expandir conservando el foco y mostrando las acciones compactas completas.
      const toggleButton = within(aside).getByRole('button', { name: 'Contraer barra lateral' });
      await user.click(toggleButton);
      expect(aside.getAttribute('data-collapsed')).toBe('true');
      expect(aside.querySelector('img')).toBeNull();
      expect(document.activeElement).toBe(toggleButton);
      expect(
        within(aside).getByRole('link', { name: 'Cómo llegar' }).getAttribute('href'),
      ).toContain('google.com/maps');
      expect(
        within(aside)
          .getByRole('link', { name: 'Llamar al +54 11 4321-0000' })
          .getAttribute('href'),
      ).toBe('tel:+541143210000');
      expect(within(aside).getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe(
        'https://wa.me/5491155550000',
      );
      expect(localStorage.getItem('cartio:workspace-sidebar-collapsed')).toBe('true');
      await user.click(toggleButton);
      expect(aside.getAttribute('data-collapsed')).toBe('false');
      expect(localStorage.getItem('cartio:workspace-sidebar-collapsed')).toBe('false');

      // Al pasar a < lg con localStorage = 'true', el sidebar no colapsa y las categorías vuelven inline.
      localStorage.setItem('cartio:workspace-sidebar-collapsed', 'true');
      currentSearch = '';
      firstRender.unmount();
      isWide = false;
      renderScreen();
      await screen.findByRole('heading', { level: 1, name: 'Café Sur' });
      const mobileAside = screen.getByRole('complementary', { name: 'Datos del comercio' });
      expect(mobileAside.getAttribute('data-collapsed')).toBe('false');
      expect(within(mobileAside).queryByRole('button', { name: /barra lateral/ })).toBeNull();
      expect(
        within(mobileAside).queryByRole('navigation', { name: 'Categorías del menú' }),
      ).toBeNull();
      await screen.findByRole('navigation', { name: 'Ir a categoría del menú' });

      // El evento `change` de matchMedia vuelve a modo escritorio con la preferencia guardada.
      isWide = true;
      for (const listener of listeners) listener();
      expect(
        await within(mobileAside).findByRole('button', { name: 'Expandir barra lateral' }),
      ).toBeTruthy();
      expect(mobileAside.getAttribute('data-collapsed')).toBe('true');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('abre en "Reseñas" si la URL lo pide', async () => {
    currentSearch = 'tab=resenas';
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(fullProfile)),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(fullReviews)),
    );
    renderScreen();
    await screen.findByRole('tab', { name: 'Reseñas (18)', selected: true });
    await screen.findByText('Muy recomendable');
  });

  it('rn14 rn41 muestra un comercio "Nuevo" cerrado sin horarios, menú, servicios, pagos ni imágenes', async () => {
    const minimalProfile = merchantProfileResponseSchema.parse({
      ...fullProfile,
      slug: 'nuevo-local',
      name: 'Panadería Sol',
      typeSlug: 'bakery',
      description: null,
      phone: null,
      whatsapp: null,
      socialLinks: {},
      services: [],
      paymentMethods: [],
      logoUrl: null,
      coverUrl: null,
      openingHours: [],
      averageScore: null,
      reviewCount: 1,
      isNew: true,
      openNow: false,
    });
    const emptyMenu = menuResponseSchema.parse({
      merchantId: minimalProfile.id,
      slug: 'nuevo-local',
      categories: [],
    });

    server.use(
      http.get('*/api/v1/merchants/nuevo-local', () => HttpResponse.json(minimalProfile)),
      http.get('*/api/v1/merchants/nuevo-local/menu', () => HttpResponse.json(emptyMenu)),
      http.get('*/api/v1/merchants/nuevo-local/reviews', () => HttpResponse.json(emptyReviews)),
    );

    const { container } = renderScreen('nuevo-local');

    const article = (
      await screen.findByRole('heading', { level: 1, name: 'Panadería Sol' })
    ).closest<HTMLElement>('article')!;
    // El badge de tipo lleva el ícono del mapa MERCHANT_TYPE_ICONS, decorativo.
    const typeBadge = within(article).getByText('Panadería');
    expect(typeBadge.querySelector('svg.lucide-croissant')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(
      within(article).getByText('Nuevo').querySelector('svg.lucide-badge-plus'),
    ).not.toBeNull();
    // "Cerrado" (en el badge del encabezado y en la línea de horarios) lleva el candado.
    const closedLabels = within(article).getAllByText('Cerrado');
    expect(closedLabels.length).toBeGreaterThanOrEqual(1);
    for (const label of closedLabels) {
      expect(label.parentElement?.querySelector('svg.lucide-lock')).not.toBeNull();
    }
    within(article).getByText('Este comercio todavía no cargó sus horarios.');
    expect(screen.queryByRole('link', { name: /Llamar/ })).toBeNull();
    // Sin portada ni logo: iniciales en el bloque de la portada y en el círculo.
    expect(within(article).getAllByText('PS')).toHaveLength(2);
    await screen.findByRole('heading', {
      level: 2,
      name: 'Este comercio todavía no cargó su menú',
    });
    expect(container.querySelector('img')).toBeNull();

    await expectNoAxeViolations(container);
  });

  it('rn24 muestra "No encontramos este comercio" si solo /reviews devuelve 404', async () => {
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(fullProfile)),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => problem(404, 'not_found')),
    );

    renderScreen('cafe-sur');

    await screen.findByRole('heading', { level: 1, name: 'No encontramos este comercio' });
  });

  it('rn24 muestra "No encontramos este comercio" para inexistentes o desactivados y pasa axe', async () => {
    server.use(
      http.get('*/api/v1/merchants/desactivado', () => problem(404, 'not_found')),
      http.get('*/api/v1/merchants/desactivado/menu', () => problem(404, 'not_found')),
      http.get('*/api/v1/merchants/desactivado/reviews', () => problem(404, 'not_found')),
    );

    const { container } = renderScreen('desactivado');

    await screen.findByRole('heading', { level: 1, name: 'No encontramos este comercio' });
    expect(screen.queryByRole('button', { name: /Favorito/i })).toBeNull();
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/');
    await expectNoAxeViolations(container);
  });

  it('muestra error en role="alert" con mensaje traducido y permite reintentar perfil y menú', async () => {
    let profileAttempts = 0;
    let menuAttempts = 0;
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => {
        profileAttempts += 1;
        if (profileAttempts === 1) return problem(500, 'internal_error');
        return HttpResponse.json(fullProfile);
      }),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => {
        menuAttempts += 1;
        if (menuAttempts === 1) return problem(500, 'internal_error');
        return HttpResponse.json(fullMenu);
      }),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(emptyReviews)),
    );

    const user = userEvent.setup({ delay: null });
    renderScreen();

    const profileAlert = await screen.findByRole('alert');
    expect(profileAlert.textContent).toContain('No pudimos cargar este comercio');
    expect(profileAlert.textContent).toContain('Algo salió mal de nuestro lado');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('heading', { level: 1, name: 'Café Sur' });

    const menuAlert = await screen.findByRole('alert');
    expect(menuAlert.textContent).toContain('No pudimos cargar el menú');
    expect(menuAlert.textContent).toContain('Algo salió mal de nuestro lado');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 2, name: 'Cafetería' })).toBeTruthy(),
    );
  });

  it('muestra el favorito en la ficha y permite quitarlo con rollback optimista', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('cliente-sin-verificar'));
    let saved = true;
    const gate = Promise.withResolvers<void>();
    const favorite = {
      id: fullProfile.id,
      slug: fullProfile.slug,
      name: fullProfile.name,
      typeSlug: fullProfile.typeSlug,
      address: fullProfile.address,
      priceRange: fullProfile.priceRange,
      logoUrl: fullProfile.logoUrl,
      coverUrl: fullProfile.coverUrl,
      averageScore: fullProfile.averageScore,
      reviewCount: fullProfile.reviewCount,
      isNew: fullProfile.isNew,
      openNow: fullProfile.openNow,
      favoritedAt: '2026-12-10T12:00:00.000Z',
    };
    server.use(
      http.get(apiUrl('/merchants/cafe-sur'), () => HttpResponse.json(fullProfile)),
      http.get(apiUrl('/merchants/cafe-sur/menu'), () => HttpResponse.json(fullMenu)),
      http.get(apiUrl('/merchants/cafe-sur/reviews'), () => HttpResponse.json(emptyReviews)),
      http.get(apiUrl('/me/favorites'), () =>
        HttpResponse.json(favoriteListResponseSchema.parse({ items: saved ? [favorite] : [] })),
      ),
      http.delete(apiUrl(`/me/favorites/${fullProfile.id}`), async () => {
        await gate.promise;
        saved = false;
        return new HttpResponse(null, { status: 204 });
      }),
      http.put(apiUrl(`/me/favorites/${fullProfile.id}`), () => {
        saved = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { container } = renderScreen('cafe-sur', tab);
    const button = await screen.findByRole('button', { name: 'Favorito de Café Sur' });
    expect(button.getAttribute('aria-pressed')).toBe('true');

    await userEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('false'));
    expect(button.getAttribute('aria-busy')).toBe('true');
    gate.resolve();
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBeNull());
    await userEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('true'));
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBeNull());
    await expectNoAxeViolations(container);
  });

  it('el visitante puede ir al login desde la ficha y volver a la misma URL', async () => {
    window.history.replaceState({}, '', '/comercios/cafe-sur');
    server.use(
      http.get(apiUrl('/merchants/cafe-sur'), () => HttpResponse.json(fullProfile)),
      http.get(apiUrl('/merchants/cafe-sur/menu'), () => HttpResponse.json(fullMenu)),
      http.get(apiUrl('/merchants/cafe-sur/reviews'), () => HttpResponse.json(emptyReviews)),
    );
    renderScreen();
    const button = await screen.findByRole('button', {
      name: 'Ingresá para marcar Café Sur como favorito',
    });
    await userEvent.click(button);
    expect(pushMock).toHaveBeenCalledWith('/ingresar?next=%2Fcomercios%2Fcafe-sur');
  });
});
