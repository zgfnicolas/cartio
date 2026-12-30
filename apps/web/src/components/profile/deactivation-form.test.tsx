import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { currentUserQueryKey } from '@/lib/auth/use-current-user';
import { privacyContactEmail } from '@/lib/contact';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile } from '../../../test/profile';
import {
  apiUrl,
  createTab,
  flushSession,
  heldPost,
  renderWithSession,
} from '../../../test/session';
import { DeactivationScreen } from './deactivation-screen';

const router = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/perfil/baja',
}));

beforeEach(() => {
  history.replaceState(null, '', '/perfil/baja');
  server.use(http.get(apiUrl('/me/merchant-memberships'), () => HttpResponse.json({ items: [] })));
});

afterEach(() => {
  router.replace.mockReset();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

function renderProfile(profile = buildProfile(), tab = signedInTab()) {
  server.use(http.get(apiUrl('/me'), () => HttpResponse.json(profile)));
  return renderWithSession(<DeactivationScreen />, tab);
}

/** Si alguna mutación de la caché todavía guarda `password` en sus variables. */
function mutationCacheHolds(tab: ReturnType<typeof createTab>, password: string): boolean {
  return tab.queryClient
    .getMutationCache()
    .getAll()
    .some((mutation) => JSON.stringify(mutation.state.variables ?? null).includes(password));
}

/** Cuerpo de cada `POST /me/deactivate`; responde con `respond`. */
function serveDeactivation(
  respond: () => Response = () => new HttpResponse(null, { status: 204 }),
) {
  const bodies: unknown[] = [];
  server.use(
    http.post(apiUrl('/me/deactivate'), async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
  );
  return bodies;
}

/** Texto que el lector de pantalla lee como descripción del elemento (jsdom no lo calcula). */
function describedBy(element: HTMLElement): string {
  const ids = element.getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
}

const keepOption = () => screen.getByRole('radio', { name: /Conservarlas/ });
const deleteOption = () => screen.getByRole('radio', { name: /Borrarlas/ });
const submitButton = () => screen.getByRole('button', { name: 'Darme de baja' });

/** Completa el formulario y lo envía; deja abierto el diálogo de confirmación. */
async function fillAndSubmit(choice: 'keep' | 'delete' | null, password = 'secreta-123') {
  const user = userEvent.setup({ delay: null });
  const field = await screen.findByLabelText('Confirmá con tu contraseña');
  if (password) await user.type(field, password);
  if (choice === 'keep') await user.click(keepOption());
  if (choice === 'delete') await user.click(deleteOption());
  await user.click(submitButton());
  return user;
}

const confirmButton = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: 'Sí, darme de baja' });

// Pantallas completas: escriben en varios campos y corren axe, que en jsdom es lento. Con la
// máquina cargada (el CI, la API con Testcontainers en paralelo) 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('/perfil/baja: acceso y carga', screenTimeout, () => {
  it('sin sesión lleva al login y vuelve a la baja, sin mostrar el formulario', async () => {
    renderWithSession(<DeactivationScreen />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/ingresar?next=%2Fperfil%2Fbaja'),
    );
    expect(screen.queryByRole('heading', { name: 'Darme de baja' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Darme de baja' })).toBeNull();
    await flushSession();
  });

  it('mientras carga el perfil muestra el esqueleto, sin el formulario', async () => {
    const gate = Promise.withResolvers<void>();
    server.use(
      http.get(apiUrl('/me'), async () => {
        await gate.promise;
        return HttpResponse.json(buildProfile());
      }),
    );
    const { container } = renderWithSession(<DeactivationScreen />, signedInTab());

    await screen.findByText('Cargando…');
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    gate.resolve();
    await screen.findByRole('radio', { name: /Conservarlas/ });
  });

  it('si falla la carga del perfil avisa, ofrece reintentar y no muestra el formulario', async () => {
    let attempts = 0;
    server.use(
      http.get(apiUrl('/me'), () => {
        attempts += 1;
        return attempts === 1 ? problem(500, 'internal_error') : HttpResponse.json(buildProfile());
      }),
    );
    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<DeactivationScreen />, signedInTab());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Algo salió mal de nuestro lado. Probá de nuevo en un momento');
    expect(screen.queryByRole('radio')).toBeNull();
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    await screen.findByRole('radio', { name: /Conservarlas/ });
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('/perfil/baja: formulario', screenTimeout, () => {
  it('rn23 avisa de la seudonimización antes de elegir, asociado a "Conservarlas", y no marca nada', async () => {
    const { container } = renderProfile();

    await screen.findByLabelText('Confirmá con tu contraseña');
    expect(describedBy(keepOption())).toBe(
      'Siguen publicadas, firmadas como «Usuario dado de baja». Revisá que el texto no tenga datos tuyos.',
    );
    expect(screen.getByRole('radio', { name: /Conservarlas/ })).toHaveProperty('checked', false);
    expect(deleteOption()).toHaveProperty('checked', false);
    screen.getByRole('group', { name: 'Tus reseñas' });
    await expectNoAxeViolations(container);
  });

  it('rn23 antes de decidir avisa que es definitivo y todo lo que se pierde', async () => {
    renderProfile();

    await screen.findByLabelText('Confirmá con tu contraseña');
    // B2 y B3: el banner de irreversible y la lista de lo que se pierde, sin cantidades.
    screen.getByText('La baja es irreversible.');
    screen.getByText('No vas a poder recuperar tu cuenta.');
    screen.getByRole('heading', { level: 2, name: 'Qué pasa al darte de baja' });
    for (const consequence of [
      'Se cierran todas tus sesiones.',
      'Tu nombre y tu email se reemplazan por datos anónimos.',
      'Perdés tus sellos.',
      'Se cancelan tus canjes pendientes.',
      'Se borran tus favoritos y tus consultas al asistente.',
      'Si sos empleado de un comercio, perdés el acceso a su panel.',
      'Si sos dueño de un comercio, primero hay que transferirlo a otra persona.',
    ]) {
      screen.getByText(consequence);
    }
    // B1 y B5: "← Darme de baja" vuelve al perfil y "Cancelar" también.
    screen.getByRole('heading', { level: 1, name: 'Darme de baja' });
    expect(screen.getByRole('link', { name: 'Volver' }).getAttribute('href')).toBe('/perfil');
    expect(screen.getByRole('link', { name: 'Cancelar' }).getAttribute('href')).toBe('/perfil');
  });

  it('rn23 sin elegir qué hacer con las reseñas, el error se anuncia en el grupo y no sale nada', async () => {
    // Sin handler de POST /me/deactivate: si saliera el pedido, el test falla.
    const { container } = renderProfile();

    await fillAndSubmit(null);

    const group = screen.getByRole('group', { name: 'Tus reseñas' });
    await waitFor(() => expect(describedBy(group)).toBe('Elegí qué hacemos con tus reseñas'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rn23 sin contraseña el error se anuncia en el campo y no sale nada', async () => {
    renderProfile();

    await fillAndSubmit('keep', '');

    const password = screen.getByLabelText('Confirmá con tu contraseña');
    await waitFor(() => expect(describedBy(password)).toContain('Ingresá tu contraseña'));
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('con un administrador no se muestra el formulario de baja', async () => {
    renderProfile(buildProfile({ role: 'admin' }));

    await screen.findByText('Como administrador, no podés darte de baja desde la web.');
    expect(screen.queryByLabelText('Confirmá con tu contraseña')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Darme de baja' })).toBeNull();
  });
});

describe('/perfil/baja: confirmación', screenTimeout, () => {
  it.each([
    ['keep', 'Tus reseñas quedan publicadas, firmadas como «Usuario dado de baja».'],
    ['delete', 'Tus reseñas se borran, con sus fotos.'],
  ] as const)(
    'rn23 el diálogo resume la elección %s y "Cancelar" no llama a la API',
    async (choice, summary) => {
      // Sin handler de POST /me/deactivate: si saliera el pedido, el test falla.
      const { container } = renderProfile();

      const user = await fillAndSubmit(choice);

      const dialog = await screen.findByRole('dialog', {
        name: '¿Seguro que querés darte de baja?',
      });
      within(dialog).getByText('Esta acción no se puede deshacer.');
      within(dialog).getByText(summary);
      await expectNoAxeViolations(container.ownerDocument.body);

      await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(document.activeElement).toBe(submitButton());
      expect(screen.getByLabelText('Confirmá con tu contraseña')).toHaveProperty(
        'value',
        'secreta-123',
      );
    },
  );

  it.each(['keep', 'delete'] as const)(
    'rn23 confirmar con %s manda { currentPassword, reviews } y deja el estado final sin pasar por el login',
    async (choice) => {
      const bodies = serveDeactivation();
      const tab = signedInTab();
      tab.queryClient.setQueryData(currentUserQueryKey, buildProfile());
      const { container } = renderProfile(buildProfile(), tab);

      const user = await fillAndSubmit(choice);
      const dialog = await screen.findByRole('dialog');
      await user.click(confirmButton(dialog));

      const heading = await screen.findByRole('heading', { level: 1, name: 'Te diste de baja' });
      expect(bodies).toEqual([{ currentPassword: 'secreta-123', reviews: choice }]);
      expect(document.activeElement).toBe(heading);
      expect(screen.getByRole('link', { name: 'Ir al inicio' }).getAttribute('href')).toBe('/');
      expect(screen.queryByLabelText('Confirmá con tu contraseña')).toBeNull();
      expect(screen.queryByRole('dialog')).toBeNull();
      // Sin token, sin marca de sesión y sin caché; las otras pestañas se enteran.
      expect(tab.session.getAccessToken()).toBeNull();
      expect(tab.hint.has()).toBe(false);
      expect(tab.queryClient.getQueryData(currentUserQueryKey)).toBeUndefined();
      expect(tab.posted).toEqual(['logout']);
      // Sin sesión, `RequireSession` mandaría al login: no está montado.
      await flushSession();
      expect(router.replace).not.toHaveBeenCalled();
      await expectNoAxeViolations(container);
    },
  );

  it('mientras sale el pedido no se puede cancelar ni repetir', async () => {
    const { handler, release } = heldPost(
      '/me/deactivate',
      () => new HttpResponse(null, { status: 204 }),
    );
    const tab = signedInTab();
    renderProfile(buildProfile(), tab);

    const user = await fillAndSubmit('delete');
    const dialog = await screen.findByRole('dialog');
    await user.click(confirmButton(dialog));
    await waitFor(() => expect(handler).toHaveBeenCalledOnce());
    // Control de `mutationCacheHolds`: mientras el pedido sale, la contraseña sí está en la caché.
    expect(mutationCacheHolds(tab, 'secreta-123')).toBe(true);

    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(confirmButton(dialog).getAttribute('aria-busy')).toBe('true');
    await user.click(confirmButton(dialog));
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(handler).toHaveBeenCalledOnce();

    release();
    await screen.findByRole('heading', { name: 'Te diste de baja' });
  });

  it('rn22 un Usuario sin verificar también puede darse de baja', async () => {
    const bodies = serveDeactivation();
    renderProfile(buildProfile({ emailVerified: false }));

    const user = await fillAndSubmit('keep');
    await user.click(confirmButton(await screen.findByRole('dialog')));

    await screen.findByRole('heading', { name: 'Te diste de baja' });
    expect(bodies).toHaveLength(1);
  });
});

describe('/perfil/baja: errores', screenTimeout, () => {
  it('rn23 403 incorrect_password: el error queda en el campo con el foco ahí, el diálogo se cierra y la sesión sigue', async () => {
    serveDeactivation(() => problem(403, 'incorrect_password'));
    const tab = signedInTab();
    const { container } = renderProfile(buildProfile(), tab);

    const user = await fillAndSubmit('keep', 'equivocada-1');
    await user.click(confirmButton(await screen.findByRole('dialog')));

    const password = screen.getByLabelText('Confirmá con tu contraseña');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(password));
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(password)).toContain('La contraseña no es correcta');
    // La contraseña no queda en el campo ni en la caché de mutaciones después de un error.
    expect(password).toHaveProperty('value', '');
    await waitFor(() => expect(mutationCacheHolds(tab, 'equivocada-1')).toBe(false));
    // El error del campo no se repite arriba como alerta.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(tab.session.getAccessToken()).toBe('token-actual');
    expect(tab.hint.has()).toBe(true);
    expect(tab.posted).toEqual([]);
    await expectNoAxeViolations(container);
  });

  it('rn23 409 merchant_owner: explica cómo pedir la transferencia, con el contacto, y la sesión sigue', async () => {
    serveDeactivation(() => problem(409, 'merchant_owner'));
    const tab = signedInTab();
    const { container } = renderProfile(buildProfile(), tab);

    const user = await fillAndSubmit('delete');
    await user.click(confirmButton(await screen.findByRole('dialog')));

    const alert = await screen.findByRole('alert');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(alert.textContent).toContain(
      'No podés darte de baja mientras tu comercio no se transfiera a otra persona',
    );
    expect(alert.textContent).toContain(
      'Pedile al administrador de Cartio que transfiera tu comercio a otra persona antes de darte de baja',
    );
    const contact = within(alert).getByRole('link', { name: privacyContactEmail });
    expect(contact.getAttribute('href')).toBe(`mailto:${privacyContactEmail}`);
    expect(screen.queryByRole('heading', { name: 'Te diste de baja' })).toBeNull();
    expect(tab.session.getAccessToken()).toBe('token-actual');
    expect(tab.queryClient.getQueryData(currentUserQueryKey)).toEqual(buildProfile());
    // B6 (`12f`): el formulario se reemplaza por el aviso, el botón deshabilitado y la salida.
    screen.getByText(
      'Cuando el administrador transfiera el comercio a otra cuenta, vas a poder darte de baja desde acá.',
    );
    expect(screen.getByRole('button', { name: 'Darme de baja' })).toHaveProperty('disabled', true);
    expect(screen.queryByLabelText('Confirmá con tu contraseña')).toBeNull();
    expect(screen.getByRole('link', { name: 'Volver al perfil' }).getAttribute('href')).toBe(
      '/perfil',
    );
    await expectNoAxeViolations(container);
  });

  it('cualquier otro error se muestra arriba, con el foco, y la sesión sigue', async () => {
    serveDeactivation(() => problem(500, 'internal_error'));
    const tab = signedInTab();
    renderProfile(buildProfile(), tab);

    const user = await fillAndSubmit('keep');
    await user.click(confirmButton(await screen.findByRole('dialog')));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Algo salió mal de nuestro lado. Probá de nuevo en un momento');
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(within(alert).queryByRole('link')).toBeNull();
    expect(screen.getByLabelText('Confirmá con tu contraseña')).toHaveProperty('value', '');
    await waitFor(() => expect(mutationCacheHolds(tab, 'secreta-123')).toBe(false));
    expect(tab.session.getAccessToken()).toBe('token-actual');
  });

  it('después de un error se puede volver a intentar', async () => {
    let attempts = 0;
    server.use(
      http.post(apiUrl('/me/deactivate'), () => {
        attempts += 1;
        return attempts === 1
          ? problem(403, 'incorrect_password')
          : new HttpResponse(null, { status: 204 });
      }),
    );
    renderProfile();

    const user = await fillAndSubmit('keep', 'equivocada-1');
    await user.click(confirmButton(await screen.findByRole('dialog')));
    const password = screen.getByLabelText('Confirmá con tu contraseña');
    await waitFor(() => expect(document.activeElement).toBe(password));

    await user.clear(password);
    await user.type(password, 'secreta-123');
    await user.click(submitButton());
    await user.click(confirmButton(await screen.findByRole('dialog')));

    await screen.findByRole('heading', { name: 'Te diste de baja' });
    expect(attempts).toBe(2);
  });
});
