import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import LoginPage from '../../../app/ingresar/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { buildProfile, serveProfile } from '../../../test/profile';
import { apiUrl, createTab, renderWithSession, sessionResponse } from '../../../test/session';
import { UserNav } from './user-nav';

const navigation = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  navigation.replace.mockReset();
  localStorage.clear();
});

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

// Pantallas completas: escriben en varios campos y corren axe, que en jsdom es lento. Con la
// máquina cargada (el CI, la API con Testcontainers en paralelo) 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('UserNav', screenTimeout, () => {
  it('sin sesión ofrece ingresar', async () => {
    const { container } = renderWithSession(<UserNav />);

    const link = await screen.findByRole('link', { name: 'Ingresar' });
    expect(link.getAttribute('href')).toBe('/ingresar');
    await expectNoAxeViolations(container);
  });

  it('con sesión muestra el nombre y cerrar sesión', async () => {
    serveProfile();
    const { container } = renderWithSession(<UserNav />, signedInTab());

    await screen.findByText('Hola, Ana');
    expect(screen.getByRole('link', { name: 'Favoritos' }).getAttribute('href')).toBe('/favoritos');
    screen.getByRole('button', { name: 'Cerrar sesión' });
    await expectNoAxeViolations(container);
  });

  it('el saludo lleva al perfil, con la foto', async () => {
    serveProfile(buildProfile({ photoUrl: 'https://storage.test/avatars/ana.webp' }));
    const { container } = renderWithSession(<UserNav />, signedInTab());

    const link = await screen.findByRole('link', { name: 'Hola, Ana' });
    expect(link.getAttribute('href')).toBe('/perfil');
    // La foto es decorativa: el nombre ya está en el enlace.
    expect(link.querySelector('img')?.getAttribute('alt')).toBe('');
    await expectNoAxeViolations(container);
  });

  it('el saludo lleva al perfil, con la inicial cuando no hay foto', async () => {
    serveProfile();
    const { container } = renderWithSession(<UserNav />, signedInTab());

    const link = await screen.findByRole('link', { name: 'Hola, Ana' });
    expect(link.getAttribute('href')).toBe('/perfil');
    expect(link.querySelector('img')).toBeNull();
    const initial = link.querySelector('[data-slot="avatar-initial"]');
    expect(initial?.textContent).toBe('A');
    expect(initial?.getAttribute('aria-hidden')).toBe('true');
    // El subrayado y el azul van en el texto, no en el enlace: si no, la inicial los hereda.
    expect(link.classList).not.toContain('underline');
    expect(link.classList).not.toContain('text-blue');
    expect(screen.getByText('Hola, Ana').classList).toContain('underline');
    // Un nombre largo se corta en una línea, pero el enlace conserva el nombre entero.
    expect(screen.getByText('Hola, Ana').classList).toContain('truncate');
    expect(link.getAttribute('title')).toBe('Ana');
    await expectNoAxeViolations(container);
  });

  it('la sesión sobrevive a recargar: la marca y el refresh la reponen', async () => {
    server.use(
      http.post(apiUrl('/auth/login'), () => sessionResponse('del-login')),
      http.post(apiUrl('/auth/refresh'), () => sessionResponse('del-refresh')),
    );
    serveProfile();
    const user = userEvent.setup({ delay: null });
    const first = renderWithSession(<LoginPage />);
    await user.type(screen.getByLabelText('Email'), 'ana@example.com');
    await user.type(screen.getByLabelText('Contraseña'), 'secreta-123');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/'));

    // Recargar: se desmonta todo y la pestaña nueva arranca sin token, solo con la marca.
    first.unmount();
    const reloaded = createTab();
    expect(reloaded.session.getAccessToken()).toBeNull();
    renderWithSession(<UserNav />, reloaded);

    await screen.findByText('Hola, Ana');
    expect(reloaded.session.getAccessToken()).toBe('del-refresh');
  });

  it('cerrar sesión la cierra y vuelve a ofrecer ingresar', async () => {
    serveProfile();
    server.use(http.post(apiUrl('/auth/logout'), () => new HttpResponse(null, { status: 204 })));
    const user = userEvent.setup({ delay: null });
    const tab = signedInTab();
    renderWithSession(<UserNav />, tab);
    await screen.findByText('Hola, Ana');

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    await screen.findByRole('link', { name: 'Ingresar' });
    expect(tab.session.getAccessToken()).toBeNull();
    expect(tab.hint.has()).toBe(false);
    expect(tab.posted).toEqual(['logout']);
  });

  it('si el logout falla, la sesión sigue abierta y se muestra el error', async () => {
    serveProfile();
    server.use(http.post(apiUrl('/auth/logout'), () => problem(503, 'service_unavailable')));
    const user = userEvent.setup({ delay: null });
    const tab = signedInTab();
    const { container } = renderWithSession(<UserNav />, tab);
    await screen.findByText('Hola, Ana');

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('El servicio no está disponible. Probá de nuevo en un momento');
    expect(document.activeElement).toBe(alert);
    screen.getByText('Hola, Ana');
    expect(tab.session.getAccessToken()).toBe('token-actual');
    expect(tab.hint.has()).toBe(true);
    await expectNoAxeViolations(container);
  });

  it('no muestra favoritos a un Administrador, que no puede usarlos', async () => {
    serveProfile(buildProfile({ role: 'admin' }));
    renderWithSession(<UserNav />, signedInTab());

    await screen.findByText('Hola, Ana');
    expect(screen.queryByRole('link', { name: 'Favoritos' })).toBeNull();
    screen.getByRole('button', { name: 'Cerrar sesión' });
  });

  it('si el perfil no carga, igual deja cerrar sesión', async () => {
    server.use(http.get(apiUrl('/me'), () => problem(500, 'internal_error')));
    renderWithSession(<UserNav />, signedInTab());

    await screen.findByText('Sesión iniciada');
    screen.getByRole('button', { name: 'Cerrar sesión' });
  });
});
