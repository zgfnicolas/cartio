import { menuResponseSchema, merchantProfileResponseSchema } from '@cartio/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { MerchantProfileScreen } from './merchant-profile-screen';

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
  services: ['wifi', 'takeaway'],
  paymentMethods: ['cash', 'debit'],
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

const fullMenu = menuResponseSchema.parse({
  merchantId: fullProfile.id,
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
          description: 'Doble espresso con leche vaporizada',
          priceCents: 380000,
          photoUrl: 'https://demo.supabase.co/storage/v1/object/public/cartio/flat-white.jpg',
          tags: ['vegan'],
          available: true,
          sortOrder: 0,
          averageScore: 4.8,
          reviewCount: 10,
          isNew: false,
        },
        {
          id: '00000000-0000-4000-8000-000000000021',
          categoryId: '00000000-0000-4000-8000-000000000010',
          name: 'Medialuna sin TACC',
          description: null,
          priceCents: 150000,
          photoUrl: null,
          tags: ['gluten_free'],
          available: false,
          sortOrder: 1,
          averageScore: null,
          reviewCount: 1,
          isNew: true,
        },
      ],
    },
  ],
});

function renderScreen(slug = 'cafe-sur') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MerchantProfileScreen slug={slug} />
    </QueryClientProvider>,
  );
}

const screenTimeout = { timeout: 15_000 };

describe('MerchantProfileScreen', screenTimeout, () => {
  it('muestra esqueleto mientras carga y pasa axe', async () => {
    let resolveProfile!: () => void;
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', async () => {
        await new Promise<void>((resolve) => {
          resolveProfile = resolve;
        });
        return HttpResponse.json(fullProfile);
      }),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
    );

    const { container } = renderScreen();

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-busy')).toBe('true');
    screen.getByText('Cargando comercio…');
    await expectNoAxeViolations(container);

    resolveProfile();
    await screen.findByRole('heading', { level: 1, name: 'Café Sur' });
  });

  it('rn14 rn41 muestra ficha completa, horarios, servicios, pagos, contactos, menú con agotado tachado y pasa axe', async () => {
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => HttpResponse.json(fullProfile)),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
    );

    const { container } = renderScreen();

    await screen.findByRole('heading', { level: 1, name: 'Café Sur' });
    screen.getByText('Abierto ahora');
    screen.getByText('4,7');
    screen.getByText('(18)');
    expect(screen.getByLabelText('Rango de precio: 2 de 4').textContent).toBe('$$');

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
    screen.getByText('Para llevar');
    screen.getByText('Efectivo');
    screen.getByText('Débito');
    screen.getByText('08:00 a 20:00');
    screen.getByText('24 hs');

    // Menú por categorías: producto disponible y producto agotado tachado
    await screen.findByRole('heading', { level: 3, name: 'Cafetería' });
    screen.getByText('Flat White');
    screen.getByText('$ 3.800');
    screen.getByText('Vegano');

    const unavailableHeading = screen.getByRole('heading', {
      level: 4,
      name: 'Medialuna sin TACC',
    });
    expect(unavailableHeading.className).toContain('line-through');
    screen.getByText('Agotado');
    screen.getByText('Nuevo');
    screen.getByText('Sin TACC');

    // Imágenes: portada eager + foto del plato lazy
    const images = [...container.querySelectorAll('img')];
    expect(
      images.some(
        (img) =>
          img.getAttribute('src') === fullProfile.coverUrl &&
          img.getAttribute('loading') === 'eager',
      ),
    ).toBe(true);
    expect(images.some((img) => img.getAttribute('loading') === 'lazy')).toBe(true);

    await expectNoAxeViolations(container);
  });

  it('rn24 muestra "No encontramos este comercio" para inexistentes o desactivados y pasa axe', async () => {
    server.use(
      http.get('*/api/v1/merchants/desactivado', () => problem(404, 'not_found')),
      http.get('*/api/v1/merchants/desactivado/menu', () => problem(404, 'not_found')),
    );

    const { container } = renderScreen('desactivado');

    await screen.findByRole('heading', { level: 1, name: 'No encontramos este comercio' });
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/');
    await expectNoAxeViolations(container);
  });

  it('muestra error en role="alert" y permite reintentar', async () => {
    let attempts = 0;
    server.use(
      http.get('*/api/v1/merchants/cafe-sur', () => {
        attempts += 1;
        if (attempts === 1) return problem(500, 'internal_error');
        return HttpResponse.json(fullProfile);
      }),
      http.get('*/api/v1/merchants/cafe-sur/menu', () => HttpResponse.json(fullMenu)),
    );

    const user = userEvent.setup({ delay: null });
    renderScreen();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar este comercio');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Café Sur' })).toBeTruthy(),
    );
  });
});
