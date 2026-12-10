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
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock }) }));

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
    await screen.findByText('Todavía no hay reseñas para este comercio.');
  });

  it('rn14 rn41 muestra ficha completa, horarios, servicios, pagos, contactos, menú ordenado con agotado tachado y pasa axe', async () => {
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(fullProfile)),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
      http.get('*/api/v1/merchants/cafe-sur/reviews', () => HttpResponse.json(fullReviews)),
    );

    const { container } = renderScreen();

    const headerCard = (
      await screen.findByRole('heading', { level: 1, name: 'Café Sur' })
    ).closest<HTMLElement>('[data-slot="card"]')!;
    within(headerCard).getByText('Café de especialidad y pastelería casera.');
    within(headerCard).getByText('Av. Corrientes 1234');
    within(headerCard).getByText('Abierto ahora');
    within(headerCard).getByText('4,7');
    within(headerCard).getByText('(18)');
    expect(within(headerCard).getByLabelText('Rango de precio: 2 de 4').textContent).toBe('$$');

    // Contactos, servicios, medios de pago y horarios
    expect(screen.getByRole('link', { name: '+54 11 4321-0000' }).getAttribute('href')).toBe(
      'tel:+541143210000',
    );
    expect(screen.getByRole('link', { name: 'WhatsApp' }).getAttribute('href')).toBe(
      'https://wa.me/5491155550000',
    );
    expect(screen.getByRole('link', { name: 'Instagram' }).getAttribute('href')).toBe(
      'https://instagram.com/cafesur',
    );
    screen.getByText('Wi-Fi');
    screen.getByText('Mesas afuera');
    screen.getByText('Efectivo');
    screen.getByText('Transferencia o QR');
    screen.getByText('08:00 a 20:00');
    screen.getByText('24 hs');

    // Menú: categorías ordenadas por sortOrder y categoría vacía filtrada
    await screen.findByRole('heading', { level: 3, name: 'Cafetería' });
    const menuSection = screen.getByRole('region', { name: 'Menú' });
    expect(within(menuSection).queryByRole('heading', { level: 3, name: 'Sin ítems' })).toBeNull();
    const categoryHeadings = within(menuSection)
      .getAllByRole('heading', { level: 3 })
      .map((heading) => heading.textContent);
    expect(categoryHeadings).toEqual(['Cafetería', 'Pastelería']);

    // Ítems ordenados y RN-14 en producto con puntuación
    const itemHeadings = screen
      .getAllByRole('heading', { level: 4 })
      .map((heading) => heading.textContent);
    expect(itemHeadings).toEqual(['Flat White', 'Cortado', 'Medialuna sin TACC']);

    const flatWhiteCard = screen
      .getByRole('heading', { level: 4, name: 'Flat White' })
      .closest('li')!;
    within(flatWhiteCard).getByText('$ 3.800');
    within(flatWhiteCard).getByText('4,8');
    within(flatWhiteCard).getByText('(10)');
    within(flatWhiteCard).getByText('Vegano');

    const unavailableHeading = screen.getByRole('heading', {
      level: 4,
      name: 'Medialuna sin TACC',
    });
    expect(unavailableHeading.className).toContain('line-through');
    const unavailableCard = unavailableHeading.closest('li')!;
    within(unavailableCard).getByText('Agotado');
    within(unavailableCard).getByText('Nuevo');
    within(unavailableCard).getByText('Sin TACC');

    // Imágenes: portada y logo eager + foto del plato lazy
    const images = [...container.querySelectorAll('img')];
    expect(
      images.some(
        (img) =>
          img.getAttribute('src') === fullProfile.coverUrl &&
          img.getAttribute('loading') === 'eager',
      ),
    ).toBe(true);
    expect(images.some((img) => img.getAttribute('src') === fullProfile.logoUrl)).toBe(true);
    expect(images.some((img) => img.getAttribute('loading') === 'lazy')).toBe(true);

    // Reseñas en la ficha
    await screen.findByRole('heading', { level: 2, name: 'Reseñas' });
    screen.getByText('Muy recomendable');
    screen.getByText('¡Gracias por visitarnos!');

    await expectNoAxeViolations(container);
  });

  it('rn14 rn41 muestra comercio "Nuevo" cerrado sin horarios, menú, servicios, pagos ni imágenes', async () => {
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

    const headerCard = (
      await screen.findByRole('heading', { level: 1, name: 'Panadería Sol' })
    ).closest<HTMLElement>('[data-slot="card"]')!;
    within(headerCard).getByText('Panadería');
    within(headerCard).getByText('Nuevo');
    within(headerCard).getByText('Cerrado');
    within(headerCard).getByText('P');
    screen.getByText('Este comercio todavía no cargó sus horarios.');
    screen.getByText('Sin servicios informados.');
    screen.getByText('Sin medios de pago informados.');
    await screen.findByText('Este comercio todavía no cargó su menú.');
    await screen.findByText('Todavía no hay reseñas para este comercio.');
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
      expect(screen.getByRole('heading', { level: 3, name: 'Cafetería' })).toBeTruthy(),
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
