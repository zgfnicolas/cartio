import { photoUploadResponseSchema, type ProfileResponse } from '@cartio/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserNav } from '@/components/auth/user-nav';

import ProfilePage, { metadata } from '../../../app/perfil/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { fakePrepareImage, imageFile } from '../../../test/images';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import { apiUrl, createTab, heldPost, renderWithSession } from '../../../test/session';
import { ProfileScreen } from './profile-screen';

const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => router }));

beforeEach(() => {
  history.replaceState(null, '', '/perfil');
});

afterEach(() => {
  router.replace.mockReset();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

const userId = '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b';
const objectPath = `avatars/${userId}/7d1e2c3b-4a5f-4e6d-8c7b-9a0f1e2d3c4b.webp`;
const storagePath = `/storage/v1/object/upload/sign/${objectPath}`;
const photoUrl = `https://storage.test/storage/v1/object/public/imagenes/${objectPath}`;

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

/** `GET /me` con el perfil dado; devuelve el handler para contar los pedidos. */
function serveMe(profile: ProfileResponse = buildProfile()) {
  const handler = vi.fn(() => HttpResponse.json(profile));
  server.use(http.get(apiUrl('/me'), handler));
  return handler;
}

function renderProfile(tab = signedInTab()) {
  return renderWithSession(<ProfileScreen prepareImage={fakePrepareImage} />, tab);
}

/** Texto que el lector de pantalla lee como descripción del campo (jsdom no lo calcula). */
function describedBy(element: HTMLElement): string {
  const ids = element.getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
}

const statusOf = (section: HTMLElement) => within(section).getByRole('status');
const photoSection = () => screen.getByRole('region', { name: 'Tu foto' });
const dataSection = () => screen.getByRole('region', { name: 'Tus datos' });

// Pantallas completas: escriben en varios campos y corren axe, que en jsdom es lento. Con la
// máquina cargada (el CI, la API con Testcontainers en paralelo) 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('/perfil: acceso y carga', screenTimeout, () => {
  it('no se indexa: es una pantalla con sesión', () => {
    expect(metadata.robots).toEqual({ index: false });
  });

  it('sin sesión lleva al login y vuelve al perfil', async () => {
    renderWithSession(<ProfilePage />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/ingresar?next=%2Fperfil'));
    expect(screen.queryByRole('heading', { name: 'Tu perfil' })).toBeNull();
  });

  it('rn22 muestra el nombre, el email como texto con su aclaración y la inicial sin foto', async () => {
    serveMe();
    const { container } = renderProfile();

    const name = await screen.findByLabelText<HTMLInputElement>('Nombre');
    expect(name.value).toBe('Ana');
    screen.getByRole('heading', { level: 1, name: 'Tu perfil' });
    const data = dataSection();
    within(data).getByText('ana@example.com');
    within(data).getByText('El email no se puede cambiar.');
    expect(within(data).queryByRole('textbox', { name: /email/i })).toBeNull();
    const initial = container.querySelector('[data-slot="avatar-initial"]');
    expect(initial?.textContent).toBe('A');
    expect(initial?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('img')).toBeNull();
    screen.getByLabelText('Agregar foto');
    expect(screen.queryByRole('button', { name: 'Quitar foto' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('con foto muestra la imagen con su texto alternativo', async () => {
    serveMe(buildProfile({ photoUrl }));
    renderProfile();

    const image = await screen.findByRole('img', { name: 'Tu foto de perfil' });
    expect(image.getAttribute('src')).toBe(photoUrl);
    screen.getByLabelText('Cambiar foto');
    screen.getByRole('button', { name: 'Quitar foto' });
  });

  it('mientras carga el perfil muestra el esqueleto, sin el formulario', async () => {
    const gate = Promise.withResolvers<void>();
    server.use(
      http.get(apiUrl('/me'), async () => {
        await gate.promise;
        return HttpResponse.json(buildProfile());
      }),
    );
    const { container } = renderProfile();

    await screen.findByText('Cargando tu perfil…');
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByLabelText('Nombre')).toBeNull();

    gate.resolve();

    await screen.findByLabelText('Nombre');
    expect(screen.queryByText('Cargando tu perfil…')).toBeNull();
  });

  it('si el perfil no carga, avisa y deja reintentar', async () => {
    let attempts = 0;
    server.use(
      http.get(apiUrl('/me'), () => {
        attempts += 1;
        return attempts === 1 ? problem(500, 'internal_error') : HttpResponse.json(buildProfile());
      }),
    );
    const user = userEvent.setup({ delay: null });
    const { container } = renderProfile();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Algo salió mal de nuestro lado. Probá de nuevo en un momento');
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    await screen.findByLabelText('Nombre');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('/perfil: nombre', screenTimeout, () => {
  it('rn22 un Usuario sin verificar ve y edita su perfil, sin aviso que lo bloquee', async () => {
    serveMe(buildProfile({ emailVerified: false }));
    server.use(
      http.patch(apiUrl('/me'), () =>
        HttpResponse.json(buildProfile({ name: 'Ana María', emailVerified: false })),
      ),
    );
    const user = userEvent.setup({ delay: null });
    renderProfile();

    const name = await screen.findByLabelText('Nombre');
    await user.clear(name);
    await user.type(name, 'Ana María');
    await user.click(screen.getByRole('button', { name: 'Guardar nombre' }));

    await waitFor(() => expect(statusOf(dataSection()).textContent).toBe('Guardamos tu nombre'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['vacío', '   ', 'Escribí tu nombre'],
    ['de 81 caracteres', 'a'.repeat(81), 'Usá 80 caracteres como máximo'],
  ])('un nombre %s se anuncia en el campo sin ir a la red', async (_case, value, message) => {
    // Sin handler de PATCH /me: si saliera el pedido, el test falla.
    serveMe();
    const user = userEvent.setup({ delay: null });
    const { container } = renderProfile();

    const name = await screen.findByLabelText('Nombre');
    await user.clear(name);
    await user.type(name, value);
    await user.click(screen.getByRole('button', { name: 'Guardar nombre' }));

    await waitFor(() => expect(describedBy(name)).toContain(message));
    expect(name.getAttribute('aria-invalid')).toBe('true');
    await expectNoAxeViolations(container);
  });

  it('al guardar actualiza el saludo del inicio sin otro GET /me y anuncia que se guardó', async () => {
    const getMe = serveMe();
    const bodies: unknown[] = [];
    server.use(
      http.patch(apiUrl('/me'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(buildProfile({ name: 'Ana María' }));
      }),
    );
    const user = userEvent.setup({ delay: null });
    renderWithSession(
      <>
        <UserNav />
        <ProfileScreen prepareImage={fakePrepareImage} />
      </>,
      signedInTab(),
    );

    await screen.findByText('Hola, Ana');
    const name = screen.getByLabelText<HTMLInputElement>('Nombre');
    await user.clear(name);
    await user.type(name, '  Ana María  ');
    await user.click(screen.getByRole('button', { name: 'Guardar nombre' }));

    await screen.findByText('Hola, Ana María');
    expect(bodies).toEqual([{ name: 'Ana María' }]);
    expect(getMe).toHaveBeenCalledOnce();
    expect(name.value).toBe('Ana María');
    expect(statusOf(dataSection()).textContent).toBe('Guardamos tu nombre');
  });

  it('el botón queda deshabilitado mientras el nombre no cambie', async () => {
    // Sin handler de PATCH /me: si saliera el pedido, el test falla.
    serveMe();
    const user = userEvent.setup({ delay: null });
    renderProfile();

    const name = await screen.findByLabelText('Nombre');
    const save = screen.getByRole('button', { name: 'Guardar nombre' });
    expect(save.getAttribute('aria-disabled')).toBe('true');

    // Con espacios alrededor sigue siendo el mismo nombre.
    await user.type(name, '  ');
    expect(save.getAttribute('aria-disabled')).toBe('true');
    await user.type(name, '{Enter}');

    await user.type(name, 'x');
    expect(save.getAttribute('aria-disabled')).toBeNull();
  });

  it('un error de la API se muestra arriba del formulario', async () => {
    serveMe();
    server.use(http.patch(apiUrl('/me'), () => problem(429, 'rate_limited')));
    const user = userEvent.setup({ delay: null });
    renderProfile();

    const name = await screen.findByLabelText('Nombre');
    await user.type(name, 'x');
    await user.click(screen.getByRole('button', { name: 'Guardar nombre' }));

    const alert = await within(dataSection()).findByRole('alert');
    expect(alert.textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
  });
});

/** Los tres pasos de la subida; cada uno con la respuesta dada. */
function serveUpload({
  storage = () => HttpResponse.json({ Key: `imagenes/${objectPath}` }),
  uploadUrl = () =>
    HttpResponse.json(
      photoUploadResponseSchema.parse({
        path: objectPath,
        uploadUrl: `https://storage.test${storagePath}?token=firmado`,
        token: 'firmado',
      }),
      { status: 201 },
    ),
  confirm = () => HttpResponse.json(buildProfile({ photoUrl })),
}: { uploadUrl?: () => Response; storage?: () => Response; confirm?: () => Response } = {}) {
  const steps: string[] = [];
  server.use(
    http.post(apiUrl('/me/photo/upload-url'), () => {
      steps.push('upload-url');
      return uploadUrl();
    }),
    http.put(`https://storage.test${storagePath}`, () => {
      steps.push('storage');
      return storage();
    }),
    http.put(apiUrl('/me/photo'), () => {
      steps.push('confirm');
      return confirm();
    }),
  );
  return steps;
}

describe('/perfil: foto', screenTimeout, () => {
  it('elegir una foto recorre los tres pasos, muestra la foto nueva y lo anuncia', async () => {
    serveMe();
    const steps = serveUpload();
    const user = userEvent.setup({ delay: null });
    const { container } = renderProfile();

    await user.upload(await screen.findByLabelText('Agregar foto'), imageFile());

    const image = await screen.findByRole('img', { name: 'Tu foto de perfil' });
    expect(image.getAttribute('src')).toBe(photoUrl);
    expect(steps).toEqual(['upload-url', 'storage', 'confirm']);
    expect(statusOf(photoSection()).textContent).toBe('Guardamos tu foto');
    screen.getByLabelText('Cambiar foto');
    await expectNoAxeViolations(container);
  });

  it.each([
    [
      'rnf08 el cupo agotado',
      { uploadUrl: () => problem(429, 'rate_limited') },
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    ],
    [
      'rn17 una imagen rechazada por la API',
      { confirm: () => problem(400, 'invalid_image') },
      'La imagen tiene que ser JPG, PNG o WebP de 2 MB como máximo',
    ],
    [
      'rn17 una ruta que la API no reconoce',
      { confirm: () => problem(400, 'invalid_photo_path') },
      'No pudimos usar esa foto. Subila de nuevo',
    ],
    [
      'un fallo de Storage al subir el archivo',
      { storage: () => HttpResponse.json({ error: 'x' }, { status: 500 }) },
      'El servicio de imágenes no responde. Probá de nuevo en un momento',
    ],
    [
      'Storage sin configurar',
      { uploadUrl: () => problem(503, 'storage_not_configured') },
      'La carga de imágenes no está disponible',
    ],
  ])('%s muestra su mensaje y deja la inicial', async (_case, responses, message) => {
    serveMe();
    serveUpload(responses);
    const user = userEvent.setup({ delay: null });
    const { container } = renderProfile();

    await user.upload(await screen.findByLabelText('Agregar foto'), imageFile());

    const alert = await within(photoSection()).findByRole('alert');
    expect(alert.textContent).toBe(message);
    expect(screen.queryByRole('img')).toBeNull();
    expect(statusOf(photoSection()).textContent).toBe('');
    await expectNoAxeViolations(container);
  });

  it('rnf08 mientras sube no deja elegir otra foto ni quitar la actual', async () => {
    // El cupo se cobra en el primer paso: una segunda selección gastaría otro.
    serveMe(buildProfile({ photoUrl }));
    const { handler, release } = heldPost('/me/photo/upload-url', () =>
      problem(429, 'rate_limited'),
    );
    const user = userEvent.setup({ delay: null });
    renderProfile();

    await user.upload(await screen.findByLabelText('Cambiar foto'), imageFile());
    await waitFor(() => expect(handler).toHaveBeenCalledOnce());

    expect(statusOf(photoSection()).textContent).toBe('Subiendo tu foto…');
    expect(screen.getByLabelText('Cambiar foto')).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Quitar foto' })).toHaveProperty('disabled', true);

    release();
    await within(photoSection()).findByRole('alert');
    expect(screen.getByLabelText('Cambiar foto')).toHaveProperty('disabled', false);
  });

  it('rn17 un GIF se rechaza en el celular, sin ir a la red', async () => {
    // Sin handlers de la subida: si saliera un pedido, el test falla. `applyAccept: false` simula
    // elegir "Todos los archivos" en el selector.
    serveMe();
    const user = userEvent.setup({ delay: null, applyAccept: false });
    renderProfile();

    await user.upload(
      await screen.findByLabelText('Agregar foto'),
      imageFile('image/gif', 'animada.gif'),
    );

    const alert = await within(photoSection()).findByRole('alert');
    expect(alert.textContent).toBe('La imagen tiene que ser JPG, PNG o WebP de 2 MB como máximo');
  });

  it('rn17 el selector solo ofrece JPG, PNG y WebP', async () => {
    serveMe();
    renderProfile();

    const input = await screen.findByLabelText('Agregar foto');
    expect(input.getAttribute('accept')).toBe('image/jpeg,image/png,image/webp');
  });
});

describe('/perfil: quitar la foto', screenTimeout, () => {
  it('"Cancelar" cierra el diálogo sin llamar a la API y devuelve el foco', async () => {
    // Sin handler de DELETE /me/photo: si saliera el pedido, el test falla.
    serveMe(buildProfile({ photoUrl }));
    const user = userEvent.setup({ delay: null });
    const { container } = renderProfile();

    const trigger = await screen.findByRole('button', { name: 'Quitar foto' });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: '¿Quitar tu foto?' });
    await expectNoAxeViolations(container.ownerDocument.body);

    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
    screen.getByRole('img', { name: 'Tu foto de perfil' });
  });

  it('"Quitar foto" la quita, vuelve a la inicial y deja el foco en el selector', async () => {
    serveMe(buildProfile({ photoUrl }));
    const remove = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(http.delete(apiUrl('/me/photo'), remove));
    const user = userEvent.setup({ delay: null });
    const { container } = renderProfile();

    await user.click(await screen.findByRole('button', { name: 'Quitar foto' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Quitar foto' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(remove).toHaveBeenCalledOnce();
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('[data-slot="avatar-initial"]')?.textContent).toBe('A');
    const input = screen.getByLabelText('Agregar foto');
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(statusOf(photoSection()).textContent).toBe('Quitamos tu foto');
  });

  it('si no se puede quitar, el error queda en el diálogo y la foto sigue', async () => {
    serveMe(buildProfile({ photoUrl }));
    server.use(http.delete(apiUrl('/me/photo'), () => problem(503, 'storage_unavailable')));
    const user = userEvent.setup({ delay: null });
    const { container } = renderProfile();

    await user.click(await screen.findByRole('button', { name: 'Quitar foto' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Quitar foto' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toBe(
      'El servicio de imágenes no responde. Probá de nuevo en un momento',
    );
    // Con el diálogo abierto, Radix oculta el resto de la página al lector: por eso `hidden`.
    screen.getByRole('img', { name: 'Tu foto de perfil', hidden: true });
    await expectNoAxeViolations(container.ownerDocument.body);
  });
});
