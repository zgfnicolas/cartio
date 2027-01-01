import { replaceOpeningHoursRequestSchema } from '@cartio/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { server } from '../../../test/msw-server';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession } from '../../../test/session';
import { ProfileScreen } from '../profile/profile-screen';
import { OwnerMenuSection } from './owner-menu-section';
import { OwnerMerchantPicker } from './owner-merchant-picker';
import { OwnerPanelShell } from './owner-panel-shell';
import { OwnerProfileScreen } from './owner-profile-screen';
import { OwnerProgramScreen } from './owner-program-screen';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/perfil',
  useSearchParams: () => new URLSearchParams(),
}));

const merchantId = '00000000-0000-4000-8000-000000000001';
const path = `/merchants/${merchantId}`;
const profile = {
  id: merchantId,
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  description: null,
  address: 'Calle 123',
  location: { longitude: -58.4, latitude: -34.6 },
  phone: null,
  whatsapp: null,
  socialLinks: {},
  priceRange: 2,
  services: [],
  paymentMethods: [],
  logoUrl: null,
  coverUrl: null,
  openingHours: [],
  averageScore: null,
  reviewCount: 0,
  isNew: true,
  openNow: false,
};

type Section = 'profile' | 'menu' | 'program';

const screens = {
  profile: <OwnerProfileScreen merchantId={merchantId} />,
  menu: <OwnerMenuSection merchantId={merchantId} />,
  program: <OwnerProgramScreen merchantId={merchantId} />,
};

const panel = (section: Section = 'profile') => (
  <OwnerPanelShell merchantId={merchantId}>{screens[section]}</OwnerPanelShell>
);

function makeMetricsResponse(
  totalVisits = 5,
  deliveredCount = 2,
  reviewOverrides: Partial<{
    cumulativeAverageScore: number | null;
    cumulativeReviewCount: number;
    isNew: boolean;
  }> = {},
) {
  const anchor = Date.now();
  const byDay = Array.from({ length: 30 }, (_, index) => ({
    date: new Date(anchor - (29 - index) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    count: index === 0 ? totalVisits : 0,
  }));
  return {
    period: { days: 30 as const, from: byDay[0]!.date, to: byDay[29]!.date },
    visits: { total: totalVisits, byDay },
    redemptions: { deliveredCount },
    reviews: {
      periodAverageScore: 4.5,
      periodReviewCount: 2,
      cumulativeAverageScore: 4.7,
      cumulativeReviewCount: 12,
      isNew: false,
      ...reviewOverrides,
    },
  };
}

function setup(role: 'owner' | 'staff' = 'owner', section: Section = 'profile', tab = createTab()) {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({
        items: [{ merchantId, name: 'Café Sur', role, active: true }],
      }),
    ),
    http.get(apiUrl(`${path}/owner-profile`), () => HttpResponse.json(profile)),
    http.get(apiUrl(`${path}/metrics`), () => HttpResponse.json(makeMetricsResponse())),
  );
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup();
  renderWithSession(panel(section), tab);
  return user;
}

const categoryId = '00000000-0000-4000-8000-000000000002';
const itemId = '00000000-0000-4000-8000-000000000003';
const otherItemId = '00000000-0000-4000-8000-000000000004';
const rewardId = '00000000-0000-4000-8000-000000000005';
const archivedItemId = '00000000-0000-4000-8000-000000000006';
const archivedAtSample = '2026-12-14T12:00:00.000Z';
const item = {
  id: itemId,
  categoryId,
  name: 'Café',
  description: null,
  priceCents: 120000,
  photoUrl: null,
  tags: [],
  available: true,
  sortOrder: 0,
  averageScore: null,
  reviewCount: 0,
  isNew: true,
};
const menuPath = `${path}/menu`;
const category = { id: categoryId, name: 'Bebidas', sortOrder: 0 };
const menu = (
  items: (typeof item & { archivedAt: string | null })[] = [{ ...item, archivedAt: null }],
) => ({
  merchantId,
  categories: [{ ...category, items }],
});

it.each([
  {
    scenario: 'conserva una desactivación externa',
    archived: false,
    toggle: false,
    initialActive: true,
  },
  {
    scenario: 'impide la reactivación de un producto archivado',
    archived: true,
    toggle: false,
    initialActive: false,
  },
  {
    scenario: 'envía una desactivación elegida por el dueño',
    archived: false,
    toggle: true,
    initialActive: true,
  },
])(
  'hu16 y rn26 al editar una recompensa $scenario',
  async ({ archived, toggle, initialActive }) => {
    let reward = {
      id: rewardId,
      merchantId,
      menuItemId: itemId,
      name: 'Café gratis',
      description: null,
      stampCost: 10,
      active: initialActive,
    };
    const patch = vi.fn(async ({ request }: { request: Request }) => {
      expect(await request.json()).toEqual({
        name: 'Café gratis',
        stampCost: 11,
        ...(toggle ? { active: false } : {}),
      });
      reward = { ...reward, active: false, stampCost: 11 };
      return HttpResponse.json(reward);
    });
    server.use(
      http.get(apiUrl(`${menuPath}/management`), () =>
        HttpResponse.json(menu([{ ...item, archivedAt: archived ? archivedAtSample : null }])),
      ),
      http.get(apiUrl(`${path}/rewards`), () => HttpResponse.json({ items: [reward] })),
      http.patch(apiUrl(`${path}/rewards/${rewardId}`), patch),
      http.get(apiUrl(`${path}/stamp-program`), () =>
        HttpResponse.json({ expirationDays: 180, updatedAt: null }),
      ),
    );
    const user = setup('owner', 'program');
    const edit = await screen.findByRole('button', { name: 'Editar Café gratis' });
    await waitFor(() => expect(edit.matches(':disabled')).toBe(false));
    await user.click(edit);
    const active = screen.getByRole<HTMLInputElement>('switch', { name: 'Recompensa activa' });
    expect(active.disabled).toBe(archived);
    expect(screen.queryByRole('combobox')).toBeNull();
    if (toggle) await user.click(active);
    else reward = { ...reward, active: false };
    if (archived) await expectNoAxeViolations(screen.getByRole('main'));
    await user.click(screen.getByRole('button', { name: 'Un sello más' }));
    await user.click(screen.getByRole('button', { name: 'Guardar recompensa' }));
    await screen.findByText('Guardaste «Café gratis».');
    expect(screen.getByText('Desactivada')).toBeTruthy();
    expect(patch).toHaveBeenCalledOnce();
  },
);

it('rn06 sincroniza el plazo vigente y conserva un borrador al actualizar la consulta', async () => {
  const tab = createTab();
  server.use(
    http.get(apiUrl(`${menuPath}/management`), () => HttpResponse.json(menu())),
    http.get(apiUrl(`${path}/rewards`), () => HttpResponse.json({ items: [] })),
    http.get(apiUrl(`${path}/stamp-program`), () =>
      HttpResponse.json({ expirationDays: 180, updatedAt: null }),
    ),
  );
  const user = setup('owner', 'program', tab);
  const input = await screen.findByRole<HTMLInputElement>('spinbutton');
  const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Guardar vencimiento' });
  expect(save.disabled).toBe(true);
  const key = ['owner-stamp-program', merchantId];
  act(() => {
    tab.queryClient.setQueryData(key, { expirationDays: 210, updatedAt: archivedAtSample });
  });
  await waitFor(() => expect(input.valueAsNumber).toBe(210));
  await user.clear(input);
  await user.type(input, '220');
  act(() => {
    tab.queryClient.setQueryData(key, { expirationDays: 240, updatedAt: archivedAtSample });
  });
  await waitFor(() =>
    expect(screen.getByRole<HTMLInputElement>('spinbutton').valueAsNumber).toBe(220),
  );
  expect(save.disabled).toBe(false);
});

it('hu15 carga el menú privado, ordena solo productos vigentes y confirma el archivado', async () => {
  let archivedAt: string | null = null;
  const order = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ itemIds: [otherItemId, itemId] });
    return new HttpResponse(null, { status: 204 });
  });
  const archive = vi.fn(() => {
    archivedAt = '2026-12-14T12:00:00.000Z';
    return new HttpResponse(null, { status: 204 });
  });
  server.use(
    http.get(apiUrl(`${menuPath}/management`), ({ request }) => {
      expect(request.headers.get('Authorization')).toBe('Bearer token-operador');
      return HttpResponse.json({
        merchantId,
        categories: [
          {
            ...category,
            items: [
              { ...item, archivedAt },
              {
                ...item,
                id: otherItemId,
                name: 'Té',
                sortOrder: 1,
                available: false,
                archivedAt: null,
              },
              { ...item, id: archivedItemId, name: 'Mate', archivedAt: archivedAtSample },
            ],
          },
        ],
      });
    }),
    http.put(apiUrl(`${menuPath}/categories/${categoryId}/items/order`), order),
    http.post(apiUrl(`${menuPath}/items/${itemId}/archive`), archive),
  );
  const user = setup('owner', 'menu');
  expect(await screen.findByText('Agotado')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Programa de sellos' }).getAttribute('href')).toBe(
    `/panel/${merchantId}/programa`,
  );
  await user.click(screen.getByRole('button', { name: 'Bajar Café' }));
  await screen.findByText('Guardaste el orden de los productos.');
  expect(order).toHaveBeenCalledOnce();
  const archiveButton = screen.getByRole('button', { name: 'Archivar Café' });
  await waitFor(() => expect(archiveButton.matches(':disabled')).toBe(false));
  await user.click(archiveButton);
  expect(archive).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Confirmar archivado' }));
  await screen.findByText('Archivaste «Café».');
  await screen.findByText('Archivados (2)');
  expect(archive).toHaveBeenCalledOnce();
});

it('hu15 crea una categoría y guarda un producto agotado con precio en centavos y etiquetas', async () => {
  let categoryCreated = false;
  let itemCreated = false;
  const createCategory = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ name: 'Bebidas' });
    categoryCreated = true;
    return HttpResponse.json(category, { status: 201 });
  });
  const createItem = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({
      categoryId,
      name: 'Café',
      description: null,
      priceCents: 120050,
      tags: ['vegan'],
      available: false,
    });
    itemCreated = true;
    return HttpResponse.json({ ...item, available: false }, { status: 201 });
  });
  server.use(
    http.get(apiUrl(`${menuPath}/management`), () =>
      HttpResponse.json(
        categoryCreated
          ? menu(itemCreated ? [{ ...item, available: false, archivedAt: null }] : [])
          : { merchantId, categories: [] },
      ),
    ),
    http.post(apiUrl(`${menuPath}/categories`), createCategory),
    http.post(apiUrl(`${menuPath}/items`), createItem),
  );
  const user = setup('owner', 'menu');
  await user.click(await screen.findByRole('button', { name: 'Nueva categoría' }));
  await user.type(screen.getByLabelText('Nombre de la categoría'), 'Bebidas');
  await user.click(screen.getByRole('button', { name: 'Guardar categoría' }));
  const add = screen.getByRole('button', { name: 'Agregar producto' });
  await waitFor(() => expect(add.matches(':disabled')).toBe(false));
  await user.click(add);
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Nuevo producto' }));
  await expectNoAxeViolations(screen.getByRole('main'));
  await user.click(screen.getByRole('button', { name: 'Guardar producto' }));
  expect(
    await screen.findByText('Ingresá un precio válido, por ejemplo 4200 o 4200,50.'),
  ).toBeTruthy();
  await user.type(screen.getByLabelText('Nombre', { exact: true }), 'Café');
  await user.type(screen.getByLabelText('Precio (ARS)'), '1200,50');
  await user.click(screen.getByRole('checkbox', { name: 'Vegano' }));
  await user.click(screen.getByRole('switch', { name: 'Disponible' }));
  await user.click(screen.getByRole('button', { name: 'Guardar producto' }));
  expect(await screen.findByText('Guardaste «Café». Figura como agotado.')).toBeTruthy();
  expect(createCategory).toHaveBeenCalledOnce();
  expect(createItem).toHaveBeenCalledOnce();
  expect(
    (await screen.findByText('Nuevo')).closest('li')?.classList.contains('border-success'),
  ).toBe(true);
});

it('hu15 conserva el estado agotado de otro operador al editar solo el precio', async () => {
  const patch = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({
      categoryId,
      name: 'Café',
      description: null,
      tags: [],
      priceCents: 130000,
    });
    return HttpResponse.json({ ...item, priceCents: 130000, available: false });
  });
  server.use(
    http.get(apiUrl(`${menuPath}/management`), () => HttpResponse.json(menu())),
    http.patch(apiUrl(`${menuPath}/items/${itemId}`), patch),
  );
  const user = setup('owner', 'menu');
  await user.click(await screen.findByRole('button', { name: 'Editar Café' }));
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Editar producto' }));
  const price = screen.getByLabelText('Precio (ARS)');
  await user.clear(price);
  await user.type(price, '1300');
  await user.click(screen.getByRole('button', { name: 'Guardar producto' }));
  await screen.findByText('Guardaste «Café». Figura como agotado.');
  expect(patch).toHaveBeenCalledOnce();
});

it('hu15 reintenta una foto fallida sobre el producto ya creado', async () => {
  const create = vi.fn(() => HttpResponse.json(item, { status: 201 }));
  const edit = vi.fn(() => HttpResponse.json(item));
  const confirm = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ path: 'menu/cafe.png' });
    return HttpResponse.json({ photoUrl: 'https://storage.example/cafe.png' });
  });
  let attempts = 0;
  const upload = vi.fn(({ request }: { request: Request }) => {
    expect(request.headers.has('Authorization')).toBe(false);
    expect(request.headers.has('Cookie')).toBe(false);
    expect(request.headers.get('Content-Type')).toBe('image/png');
    attempts++;
    return new HttpResponse(null, { status: attempts === 1 ? 500 : 200 });
  });
  const photoPath = `${menuPath}/items/${itemId}/photo`;
  server.use(
    http.get(apiUrl(`${menuPath}/management`), () => HttpResponse.json(menu([]))),
    http.post(apiUrl(`${menuPath}/items`), create),
    http.patch(apiUrl(`${menuPath}/items/${itemId}`), edit),
    http.post(apiUrl(`${photoPath}/upload-url`), () =>
      HttpResponse.json(
        { path: 'menu/cafe.png', uploadUrl: 'https://storage.example/menu', token: 'firma' },
        { status: 201 },
      ),
    ),
    http.put('https://storage.example/menu', upload),
    http.put(apiUrl(photoPath), confirm),
  );
  const user = setup('owner', 'menu');
  await user.click(await screen.findByRole('button', { name: 'Agregar producto' }));
  await user.type(screen.getByLabelText('Nombre', { exact: true }), 'Café');
  await user.type(screen.getByLabelText('Precio (ARS)'), '1200');
  await user.upload(
    screen.getByLabelText('Subir foto'),
    new File(['imagen'], 'cafe.png', { type: 'image/png' }),
  );
  const save = screen.getByRole('button', { name: 'Guardar producto' });
  await user.click(save);
  expect(
    await screen.findByText(
      'El producto se guardó. Reintentá para completar la subida de la foto.',
    ),
  ).toBeTruthy();
  expect(confirm).not.toHaveBeenCalled();
  await waitFor(() => expect(save.matches(':disabled')).toBe(false));
  await user.click(save);
  await screen.findByText('Guardaste «Café».');
  expect(create).toHaveBeenCalledOnce();
  expect(edit).toHaveBeenCalledOnce();
  expect(upload).toHaveBeenCalledTimes(2);
  expect(confirm).toHaveBeenCalledOnce();
});

it('hu16, rn06 y rn26 crea una recompensa y limita el vencimiento al guardar', async () => {
  let rewards: object[] = [];
  const createReward = vi.fn(async ({ request }: { request: Request }) => {
    expect(request.headers.get('Authorization')).toBe('Bearer token-operador');
    const body: unknown = await request.json();
    expect(body).toEqual({ menuItemId: itemId, name: 'Café gratis', stampCost: 11, active: false });
    const reward = {
      id: rewardId,
      merchantId,
      menuItemId: itemId,
      name: 'Café gratis',
      stampCost: 11,
      active: false,
      description: null,
    };
    rewards = [reward];
    return HttpResponse.json(reward, { status: 201 });
  });
  const saveExpiration = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ expirationDays: 365 });
    return HttpResponse.json({ expirationDays: 365, updatedAt: '2026-12-14T12:00:00.000Z' });
  });
  server.use(
    http.get(apiUrl(`${menuPath}/management`), () => HttpResponse.json(menu())),
    http.get(apiUrl(`${path}/rewards`), () => HttpResponse.json({ items: rewards })),
    http.post(apiUrl(`${path}/rewards`), createReward),
    http.get(apiUrl(`${path}/stamp-program`), () =>
      HttpResponse.json({ expirationDays: 180, updatedAt: null }),
    ),
    http.put(apiUrl(`${path}/stamp-program`), saveExpiration),
  );
  const user = setup('owner', 'program');
  const add = await screen.findByRole('button', { name: 'Nueva recompensa' });
  await waitFor(() => expect(add.matches(':disabled')).toBe(false));
  await user.click(add);
  await user.selectOptions(screen.getByLabelText('Producto que se regala (cantidad 1)'), itemId);
  await user.type(screen.getByLabelText('Nombre de la recompensa'), 'Café gratis');
  await user.click(screen.getByRole('button', { name: 'Un sello más' }));
  expect(screen.getByText('Tu cartón 3/11')).toBeTruthy();
  await user.click(screen.getByRole('switch', { name: 'Recompensa activa' }));
  await user.click(screen.getByRole('button', { name: 'Guardar recompensa' }));
  await screen.findByText('Guardaste «Café gratis».');
  expect(screen.getByText('Desactivada')).toBeTruthy();
  const expiry = screen.getByRole<HTMLInputElement>('spinbutton');
  expect(expiry.valueAsNumber).toBe(180);
  for (const invalid of ['29', '366', '180.5']) {
    await user.clear(expiry);
    await user.type(expiry, invalid);
    await user.click(screen.getByRole('button', { name: 'Guardar vencimiento' }));
    expect(await screen.findByText('Ingresá una cantidad entera de 30 a 365 días.')).toBeTruthy();
  }
  expect(saveExpiration).not.toHaveBeenCalled();
  await user.clear(expiry);
  await user.type(expiry, '365');
  await user.click(screen.getByRole('button', { name: 'Guardar vencimiento' }));
  await screen.findByText('Guardaste el vencimiento de los sellos.');
  expect(saveExpiration).toHaveBeenCalledOnce();
});

it('rn22 el empleado no puede cargar las secciones de menú ni programa', async () => {
  const getMenu = vi.fn();
  server.use(http.get(apiUrl(`${menuPath}/management`), getMenu));
  setup('staff', 'program');
  expect(await screen.findByText('No tenés acceso a este comercio.')).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
  expect(getMenu).not.toHaveBeenCalled();
});

it('hu27 muestra el rango de precio legible en pesos y guarda los cambios de perfil y horarios', async () => {
  const patch = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toMatchObject({ address: 'Calle 456', services: ['wifi'] });
    return HttpResponse.json({ ...profile, address: 'Calle 456', services: ['wifi'] });
  });
  const hours = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({
      openingHours: [{ dayOfWeek: 0, opensAt: '09:00', closesAt: '17:00' }],
    });
    return HttpResponse.json({
      ...profile,
      address: 'Calle 456',
      services: ['wifi'],
      openingHours: [{ dayOfWeek: 0, opensAt: '09:00', closesAt: '17:00' }],
    });
  });
  server.use(http.patch(apiUrl(path), patch), http.put(apiUrl(`${path}/hours`), hours));
  const user = setup();
  const address = await screen.findByLabelText('Dirección');
  const priceSelect = screen.getByLabelText<HTMLSelectElement>('Rango de precio');
  expect([...priceSelect.options].map((option) => option.textContent)).toEqual([
    'Hasta $8.000 por persona',
    'Hasta $15.000 por persona',
    'Hasta $25.000 por persona',
    'Más de $25.000 por persona',
  ]);
  await user.clear(address);
  await user.type(address, 'Calle 456');
  await user.click(screen.getByLabelText('Wi-Fi'));
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Guardamos los cambios.')).toBeTruthy();
  expect(patch).toHaveBeenCalledOnce();
  expect(hours).toHaveBeenCalledOnce();
});

it('rn21 rechaza el acceso al empleado', async () => {
  setup('staff');
  expect(await screen.findByText('No tenés acceso a este comercio.')).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
});

it('rn41 rechaza franjas superpuestas antes de guardar', async () => {
  const save = vi.fn();
  server.use(http.put(apiUrl(`${path}/hours`), save));
  const user = setup();
  await screen.findByLabelText('Dirección');
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Esta franja se superpone con/)).toHaveLength(2);
  expect(save).not.toHaveBeenCalled();
});

it('rn41 guarda horarios nocturnos y franjas de 24 horas', async () => {
  const hours = vi.fn(async ({ request }: { request: Request }) => {
    const body = replaceOpeningHoursRequestSchema.parse(await request.json());
    expect(body).toEqual({
      openingHours: [
        { dayOfWeek: 0, opensAt: '20:00', closesAt: '02:00' },
        { dayOfWeek: 2, opensAt: '00:00', closesAt: '00:00' },
      ],
    });
    return HttpResponse.json({
      ...profile,
      openingHours: body.openingHours,
    });
  });
  server.use(http.put(apiUrl(`${path}/hours`), hours));
  const user = setup();
  await screen.findByLabelText('Dirección');
  const add = screen.getAllByRole('button', { name: 'Agregar franja' });
  await user.click(add[0]!);
  await user.click(add[2]!);
  const opens = screen.getAllByLabelText('Apertura');
  const closes = screen.getAllByLabelText('Cierre');
  fireEvent.change(opens[0]!, { target: { value: '20:00' } });
  fireEvent.change(closes[0]!, { target: { value: '02:00' } });
  fireEvent.change(opens[1]!, { target: { value: '00:00' } });
  fireEvent.change(closes[1]!, { target: { value: '00:00' } });
  expect(screen.getByText('Abierto 24 h')).toBeTruthy();
  expect(screen.getByText('Hasta el Lunes 02:00')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Guardamos los cambios.');
  expect(hours).toHaveBeenCalledOnce();
});

it('conserva el perfil guardado y permite reintentar los horarios', async () => {
  const patch = vi.fn(() => HttpResponse.json({ ...profile, address: 'Calle 456' }));
  const hours = vi
    .fn()
    .mockImplementationOnce(() => problem(500, 'internal_error'))
    .mockImplementationOnce(() =>
      HttpResponse.json({
        ...profile,
        address: 'Calle 456',
        openingHours: [{ dayOfWeek: 0, opensAt: '09:00', closesAt: '17:00' }],
      }),
    );
  server.use(http.patch(apiUrl(path), patch), http.put(apiUrl(`${path}/hours`), hours));
  const user = setup();
  const address = await screen.findByLabelText('Dirección');
  await user.clear(address);
  await user.type(address, 'Calle 456');
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Guardamos el perfil. No pudimos guardar los horarios; reintentá.');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Guardamos los cambios.');
  expect(patch).toHaveBeenCalledOnce();
  expect(hours).toHaveBeenCalledTimes(2);
});

it('sube y confirma el logo antes de indicar que se guardó', async () => {
  const confirm = vi.fn(() =>
    HttpResponse.json({ logoUrl: 'https://storage.example/logo.png', coverUrl: null }),
  );
  server.use(
    http.post(apiUrl(`${path}/images/logo/upload-url`), () =>
      HttpResponse.json(
        {
          path: 'merchants/logo.png',
          uploadUrl: 'https://storage.example/signed',
          token: 'token',
        },
        { status: 201 },
      ),
    ),
    http.put('https://storage.example/signed', () => new HttpResponse(null, { status: 200 })),
    http.put(apiUrl(`${path}/images/logo`), confirm),
  );
  const user = setup();
  const input = await screen.findByLabelText('Logo');
  await user.upload(input, new File(['imagen'], 'logo.png', { type: 'image/png' }));
  await screen.findByText('Guardamos la imagen.');
  expect(confirm).toHaveBeenCalledOnce();
});

it('mantiene los cambios si una actualización en segundo plano falla', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({ items: [{ merchantId, name: 'Café Sur', role: 'owner', active: true }] }),
    ),
    http.get(apiUrl(`${path}/owner-profile`), () => HttpResponse.json(profile)),
    http.get(apiUrl(`${path}/metrics`), () => HttpResponse.json(makeMetricsResponse())),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  const user = userEvent.setup();
  renderWithSession(panel(), tab);
  const input = await screen.findByLabelText('Dirección');
  await user.clear(input);
  await user.type(input, 'Cambio sin guardar');
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  server.use(
    http.get(apiUrl('/me'), () => problem(500, 'internal_error')),
    http.get(apiUrl('/me/merchant-memberships'), () => problem(500, 'internal_error')),
    http.get(apiUrl(`${path}/owner-profile`), () => problem(500, 'internal_error')),
  );
  await act(() =>
    Promise.all([
      tab.queryClient.refetchQueries({ queryKey: ['me'] }),
      tab.queryClient.refetchQueries({ queryKey: ['owner-profile', merchantId] }),
    ]),
  );
  expect(screen.getByLabelText<HTMLInputElement>('Dirección').value).toBe('Cambio sin guardar');
  expect(screen.getByLabelText<HTMLInputElement>('Apertura').value).toBe('09:00');
});

it('bloquea el panel cuando la lectura confirma pérdida de acceso', async () => {
  const user = setup();
  await screen.findByLabelText('Dirección');
  server.use(http.patch(apiUrl(path), () => problem(404, 'not_found')));
  await user.clear(screen.getByLabelText('Dirección'));
  await user.type(screen.getByLabelText('Dirección'), 'Nueva dirección');
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByText('Ya no tenés acceso a este comercio.')).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
});

it('mantiene el error del logo al subir y reintentar la portada', async () => {
  let coverAttempts = 0;
  server.use(
    http.post(apiUrl(`${path}/images/logo/upload-url`), () => problem(500, 'internal_error')),
    http.post(apiUrl(`${path}/images/cover/upload-url`), () => {
      coverAttempts++;
      return HttpResponse.json(
        { path: 'merchants/cover.png', uploadUrl: 'https://storage.example/cover', token: 'token' },
        { status: 201 },
      );
    }),
    http.put('https://storage.example/cover', () =>
      coverAttempts === 1
        ? new HttpResponse(null, { status: 500 })
        : new HttpResponse(null, { status: 200 }),
    ),
    http.put(apiUrl(`${path}/images/cover`), () =>
      HttpResponse.json({ logoUrl: null, coverUrl: 'https://storage.example/cover.png' }),
    ),
  );
  const user = setup();
  await user.upload(
    await screen.findByLabelText('Logo'),
    new File(['logo'], 'logo.png', { type: 'image/png' }),
  );
  await screen.findByRole('alert');
  const logoError = screen.getByRole('alert').textContent;
  await user.upload(
    screen.getByLabelText('Portada'),
    new File(['cover'], 'cover.png', { type: 'image/png' }),
  );
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  expect(screen.getAllByText('Vista previa sin confirmar').length).toBeGreaterThan(0);
  await user.upload(
    screen.getByLabelText('Portada'),
    new File(['cover'], 'cover.png', { type: 'image/png' }),
  );
  await screen.findByText('Guardamos la imagen.');
  expect(screen.getByRole('alert').textContent).toBe(logoError);
  expect(coverAttempts).toBe(2);
});

it('ofrece el panel desde el perfil a quien es dueño', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    // RN-43: el perfil del cliente muestra la memoria del asistente (apagada por defecto).
    http.get(apiUrl('/assistant/memories'), () =>
      HttpResponse.json({ enabled: false, memories: [] }),
    ),
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({
        items: [{ merchantId, name: 'Café Sur', role: 'owner', active: true }],
      }),
    ),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(<ProfileScreen />, tab);
  const link = await screen.findByRole<HTMLAnchorElement>('link', { name: 'Panel del dueño' });
  expect(link.getAttribute('href')).toBe('/panel');
});

it('rn24 permite seleccionar solo comercios activos del dueño y ofrece Modo caja solo en activos', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({
        items: [
          { merchantId, name: 'Café Sur', role: 'owner', active: true },
          {
            merchantId: '00000000-0000-4000-8000-000000000002',
            name: 'Otro café',
            role: 'owner',
            active: false,
          },
          {
            merchantId: '00000000-0000-4000-8000-000000000003',
            name: 'Empleado',
            role: 'staff',
            active: true,
          },
        ],
      }),
    ),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(<OwnerMerchantPicker />, tab);
  const activeLink = await screen.findByRole<HTMLAnchorElement>('link', { name: 'Café Sur' });
  expect(activeLink.getAttribute('href')).toBe(`/panel/${merchantId}`);
  const activeCard = activeLink.closest('li')!;
  expect(within(activeCard).getByText('CS')).toBeTruthy();
  expect(activeCard.querySelector('img')).toBeNull();
  expect(within(activeCard).getByText('Activo')).toBeTruthy();
  expect(
    within(activeCard)
      .getByRole<HTMLAnchorElement>('link', { name: 'Abrir Modo caja de Café Sur' })
      .getAttribute('href'),
  ).toBe(`/caja/${merchantId}`);

  const inactiveNotice = screen.getByText('Otro café · Comercio desactivado').closest('li')!;
  expect(within(inactiveNotice).queryByRole('link')).toBeNull();
  expect(within(inactiveNotice).queryByText('Activo')).toBeNull();
  expect(screen.getAllByRole('link', { name: /Modo caja/ })).toHaveLength(1);
  expect(screen.queryByText('Empleado')).toBeNull();
  await expectNoAxeViolations(screen.getByRole('main'));
});

it('rn14 rn41 muestra el pulso rápido de 30 días y se actualiza al guardar horarios (#419)', async () => {
  const user = setup();
  server.use(
    http.put(apiUrl(`${path}/hours`), () =>
      HttpResponse.json({
        ...profile,
        openingHours: [{ dayOfWeek: 0, opensAt: '09:00', closesAt: '17:00' }],
        openNow: true,
      }),
    ),
  );
  const pulse = await screen.findByRole('region', {
    name: 'Pulso rápido de los últimos 30 días',
  });
  const visitsCard = (await within(pulse).findByText('Visitas · 30 días')).closest<HTMLElement>(
    '[data-slot="card"]',
  )!;
  within(visitsCard).getByText('5');
  expect(within(visitsCard).getByRole('link', { name: 'Ver métricas' }).getAttribute('href')).toBe(
    `/panel/${merchantId}/metricas`,
  );
  const redemptionsCard = within(pulse)
    .getByText('Canjes · 30 días')
    .closest<HTMLElement>('[data-slot="card"]')!;
  within(redemptionsCard).getByText('2');
  expect(
    within(redemptionsCard).getByRole('link', { name: 'Ver programa' }).getAttribute('href'),
  ).toBe(`/panel/${merchantId}/programa`);
  const scoreCard = within(pulse)
    .getByText('Puntuación')
    .closest<HTMLElement>('[data-slot="card"]')!;
  expect(within(scoreCard).getByText(/4,7/).textContent).toContain('12 reseñas');
  expect(within(scoreCard).getByRole('link', { name: 'Ver reseñas' }).getAttribute('href')).toBe(
    `/panel/${merchantId}/resenas`,
  );
  const statusCard = within(pulse)
    .getByText('Estado de la ficha')
    .closest<HTMLElement>('[data-slot="card"]')!;
  within(statusCard).getByText('Cerrado');
  within(statusCard).getByText('Cargá tus horarios para mostrar disponibilidad.');
  await expectNoAxeViolations(pulse);

  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await within(statusCard).findByText('Abierto ahora');
  within(statusCard).getByText('Sumá una foto de portada para destacar tu ficha.');
});

it('rn14 rn41 muestra esqueleto accesible, badge Nuevo y hint completo en el pulso rápido (#419)', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  const gate = Promise.withResolvers<void>();
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({ items: [{ merchantId, name: 'Café Sur', role: 'owner', active: true }] }),
    ),
    http.get(apiUrl(`${path}/owner-profile`), () =>
      HttpResponse.json({
        ...profile,
        coverUrl: 'https://cdn.cartio.test/cover.png',
        openingHours: [{ dayOfWeek: 0, opensAt: '09:00', closesAt: '17:00' }],
        openNow: true,
      }),
    ),
    http.get(apiUrl(`${path}/metrics`), async () => {
      await gate.promise;
      return HttpResponse.json(
        makeMetricsResponse(1234, 0, {
          isNew: true,
          cumulativeAverageScore: null,
          cumulativeReviewCount: 2,
        }),
      );
    }),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(panel(), tab);
  const pulse = await screen.findByRole('region', {
    name: 'Pulso rápido de los últimos 30 días',
  });
  within(pulse).getByText('Cargando métricas…');
  within(pulse).getByText('Abierto ahora');
  within(pulse).getByText('Horarios y portada cargados.');
  gate.resolve();
  const visitsCard = (await within(pulse).findByText('Visitas · 30 días')).closest<HTMLElement>(
    '[data-slot="card"]',
  )!;
  within(visitsCard).getByText('1.234');
  const scoreCard = within(pulse)
    .getByText('Puntuación')
    .closest<HTMLElement>('[data-slot="card"]')!;
  within(scoreCard).getByText('Nuevo');
});

it('degrada sin bloquear si /metrics falla con 500 y permite reintentar (#419)', async () => {
  const user = userEvent.setup();
  let calls = 0;
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({ items: [{ merchantId, name: 'Café Sur', role: 'owner', active: true }] }),
    ),
    http.get(apiUrl(`${path}/owner-profile`), () => HttpResponse.json(profile)),
    http.get(apiUrl(`${path}/metrics`), () => {
      calls++;
      return calls === 1
        ? problem(500, 'internal_error')
        : HttpResponse.json(makeMetricsResponse(9, 1));
    }),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(panel(), tab);
  const pulse = await screen.findByRole('region', {
    name: 'Pulso rápido de los últimos 30 días',
  });
  await within(pulse).findByText(
    'No pudimos cargar las métricas de los últimos 30 días. Podés seguir editando tu ficha.',
  );
  expect(screen.getByLabelText('Dirección')).toBeTruthy();
  expect(within(pulse).queryByText('Visitas · 30 días')).toBeNull();
  await expectNoAxeViolations(pulse);

  await user.click(within(pulse).getByRole('button', { name: 'Reintentar' }));
  await within(pulse).findByText('Visitas · 30 días');
  within(pulse).getByText('9');
});

it('muestra aviso de acceso perdido en el pulso si /metrics responde 403 (#419)', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({ items: [{ merchantId, name: 'Café Sur', role: 'owner', active: true }] }),
    ),
    http.get(apiUrl(`${path}/owner-profile`), () => HttpResponse.json(profile)),
    http.get(apiUrl(`${path}/metrics`), () => problem(403, 'forbidden')),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(panel(), tab);
  const pulse = await screen.findByRole('region', {
    name: 'Pulso rápido de los últimos 30 días',
  });
  await within(pulse).findByText('Ya no tenés acceso a este comercio.');
  expect(within(pulse).queryByText(/Podés seguir editando tu ficha/)).toBeNull();
  expect(within(pulse).getByRole('link', { name: 'Ver mis comercios' }).getAttribute('href')).toBe(
    '/panel',
  );
});

it('permite reintentar la portada si falla su confirmación', async () => {
  const confirm = vi
    .fn()
    .mockImplementationOnce(() => problem(500, 'internal_error'))
    .mockImplementationOnce(() =>
      HttpResponse.json({ logoUrl: null, coverUrl: 'https://storage.example/cover.png' }),
    );
  server.use(
    http.post(apiUrl(`${path}/images/cover/upload-url`), () =>
      HttpResponse.json(
        {
          path: 'merchants/cover.png',
          uploadUrl: 'https://storage.example/signed-cover',
          token: 'token',
        },
        { status: 201 },
      ),
    ),
    http.put('https://storage.example/signed-cover', () => new HttpResponse(null, { status: 200 })),
    http.put(apiUrl(`${path}/images/cover`), confirm),
  );
  const user = setup();
  const input = await screen.findByLabelText('Portada');
  const file = new File(['cover'], 'cover.png', { type: 'image/png' });
  await user.upload(input, file);
  await screen.findByRole('alert');
  expect(screen.getByText('Vista previa sin confirmar')).toBeTruthy();
  await user.upload(input, file);
  await screen.findByText('Guardamos la imagen.');
  expect(confirm).toHaveBeenCalledTimes(2);
});

it('rn41 identifica la franja que se superpone entre sábado y domingo', async () => {
  const user = setup();
  await screen.findByLabelText('Dirección');
  const buttons = screen.getAllByRole('button', { name: 'Agregar franja' });
  await user.click(buttons[6]!);
  await user.click(buttons[0]!);
  const opens = screen.getAllByLabelText('Apertura');
  const closes = screen.getAllByLabelText('Cierre');
  fireEvent.change(opens[1]!, { target: { value: '20:00' } });
  fireEvent.change(closes[1]!, { target: { value: '02:00' } });
  fireEvent.change(opens[0]!, { target: { value: '01:00' } });
  fireEvent.change(closes[0]!, { target: { value: '03:00' } });
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findAllByText(/Esta franja se superpone con/)).toHaveLength(2);
  expect(screen.getByText(/20:00 a 02:00 del Sábado/)).toBeTruthy();
});

it('rn41 al quitar una franja conserva y guarda la siguiente', async () => {
  const hours = vi.fn(async ({ request }: { request: Request }) => {
    const body = replaceOpeningHoursRequestSchema.parse(await request.json());
    expect(body.openingHours).toEqual([{ dayOfWeek: 0, opensAt: '18:00', closesAt: '22:00' }]);
    return HttpResponse.json({ ...profile, openingHours: body.openingHours });
  });
  server.use(http.put(apiUrl(`${path}/hours`), hours));
  const user = setup();
  await screen.findByLabelText('Dirección');
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  await user.click(screen.getAllByRole('button', { name: 'Agregar franja' })[0]!);
  fireEvent.change(screen.getAllByLabelText('Apertura')[1]!, { target: { value: '18:00' } });
  fireEvent.change(screen.getAllByLabelText('Cierre')[1]!, { target: { value: '22:00' } });
  await user.click(screen.getAllByRole('button', { name: 'Quitar franja' })[0]!);
  await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await screen.findByText('Guardamos los cambios.');
  expect(hours).toHaveBeenCalledOnce();
});

it('muestra placeholders sin imágenes, dispara input file desde el botón custom, cambia priceRange y pasa axe', async () => {
  const patch = vi.fn(async ({ request }: { request: Request }) => {
    expect(await request.json()).toEqual({ priceRange: 3 });
    return HttpResponse.json({ ...profile, priceRange: 3 });
  });
  server.use(http.patch(apiUrl(path), patch));
  const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click');
  try {
    const user = userEvent.setup();
    setup();
    await screen.findByLabelText('Dirección');
    screen.getByText('Sin logo');
    screen.getByText('Sin portada publicada');

    const uploadButtons = screen.getAllByRole('button', { name: 'Subir imagen' });
    expect(uploadButtons).toHaveLength(2);
    await user.click(uploadButtons[0]!);
    expect(clickSpy).toHaveBeenCalledOnce();

    await user.selectOptions(screen.getByLabelText('Rango de precio'), '3');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await screen.findByText('Guardamos los cambios.');
    expect(patch).toHaveBeenCalledOnce();
    await expectNoAxeViolations(screen.getByRole('main'));
  } finally {
    clickSpy.mockRestore();
  }
}, 15_000);

it('muestra Imagen publicada y Cambiar imagen cuando owner-profile tiene logoUrl y coverUrl', async () => {
  serveProfile(buildProfile({ emailVerified: true }));
  server.use(
    http.get(apiUrl('/me/merchant-memberships'), () =>
      HttpResponse.json({ items: [{ merchantId, name: 'Café Sur', role: 'owner', active: true }] }),
    ),
    http.get(apiUrl(`${path}/owner-profile`), () =>
      HttpResponse.json({
        ...profile,
        logoUrl: 'https://cdn.cartio.test/logo.png',
        coverUrl: 'https://cdn.cartio.test/cover.png',
      }),
    ),
    http.get(apiUrl(`${path}/metrics`), () => HttpResponse.json(makeMetricsResponse())),
  );
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  renderWithSession(panel(), tab);
  await screen.findByLabelText('Dirección');
  expect(screen.getAllByText('Imagen publicada')).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: 'Cambiar imagen' })).toHaveLength(2);
  expect(screen.queryByText('Sin logo')).toBeNull();
  expect(screen.queryByText('Sin portada publicada')).toBeNull();
});

it.each([
  ['menu', 'Menú'],
  ['program', 'Programa de sellos'],
] as const)('rnf05 la sección %s sin acceso conserva su h1', async (section, title) => {
  server.use(
    http.get(apiUrl(`${menuPath}/management`), () => problem(404, 'not_found')),
    http.get(apiUrl(`${path}/rewards`), () => problem(404, 'not_found')),
    http.get(apiUrl(`${path}/stamp-program`), () => problem(404, 'not_found')),
  );
  setup('owner', section);

  await screen.findByText('Ya no tenés acceso a este comercio.');
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title);
});

it.each([
  ['menu', 'Menú'],
  ['profile', 'Perfil y horarios'],
] as const)('rnf05 la sección %s cargando ya tiene su h1', async (section, title) => {
  setup('owner', section);
  server.use(http.get(apiUrl(`${path}/owner-profile`), () => new Promise<never>(() => undefined)));

  expect(await screen.findByRole('heading', { level: 1, name: title })).toBeTruthy();
});
