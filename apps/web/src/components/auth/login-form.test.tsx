import { merchantCategoryLeadersResponseSchema } from '@cartio/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LoginPage from '../../../app/ingresar/page';
import { routes } from '@/lib/routes';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import {
  apiUrl,
  createTab,
  flushSession,
  renderWithSession,
  sessionResponse,
} from '../../../test/session';

const navigation = vi.hoisted(() => ({ replace: vi.fn(), search: '' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

beforeEach(() => {
  server.use(
    http.get(apiUrl('/merchants/category-leaders'), () =>
      HttpResponse.json(
        merchantCategoryLeadersResponseSchema.parse({
          categories: [],
          leaders: [],
          stampsPodium: [],
        }),
      ),
    ),
  );
});

afterEach(() => {
  navigation.replace.mockReset();
  navigation.search = '';
  localStorage.clear();
  vi.unstubAllEnvs();
});

/** Captura el cuerpo de cada `POST /auth/login` y responde con `respond`. */
function serveLogin(respond: () => Response) {
  const bodies: unknown[] = [];
  server.use(
    http.post(apiUrl('/auth/login'), async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
  );
  return bodies;
}

/** Texto que el lector de pantalla lee como descripción del campo (jsdom no lo calcula). */
function describedBy(element: HTMLElement): string {
  const ids = element.getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
}

async function fillAndSubmit(email: string, password: string) {
  const user = userEvent.setup({ delay: null });
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (password) await user.type(screen.getByLabelText('Contraseña'), password);
  await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  return user;
}

// Pantallas completas: escriben en varios campos y corren axe, que en jsdom es lento. Con la
// máquina cargada (el CI, la API con Testcontainers en paralelo) 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('/ingresar', screenTimeout, () => {
  it('con credenciales correctas manda el email normalizado, guarda la sesión y vuelve a next', async () => {
    navigation.search = '?next=%2Fperfil%3Fpesta%C3%B1a%3Dsellos';
    const bodies = serveLogin(() => sessionResponse('nuevo'));
    const { tab } = renderWithSession(<LoginPage />);

    await fillAndSubmit('  Ana@Example.COM ', 'secreta-123');

    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/perfil?pesta%C3%B1a=sellos'),
    );
    expect(bodies).toEqual([{ email: 'ana@example.com', password: 'secreta-123' }]);
    expect(tab.session.getAccessToken()).toBe('nuevo');
    expect(tab.hint.has()).toBe(true);
  });

  it.each([['//evil.com'], ['https://evil.com'], ['']])(
    'con next=%j vuelve al inicio',
    async (next) => {
      navigation.search = `?${new URLSearchParams({ next }).toString()}`;
      serveLogin(() => sessionResponse('nuevo'));
      renderWithSession(<LoginPage />);

      await fillAndSubmit('ana@example.com', 'secreta-123');

      await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/'));
    },
  );

  it('si ya hay sesión al entrar, redirige sin mostrar errores', async () => {
    navigation.search = '?next=%2Fperfil';
    const tab = createTab();
    tab.session.setAccessToken('token-actual');

    renderWithSession(<LoginPage />, tab);

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/perfil'));
  });

  it('con 401 invalid_credentials muestra un solo mensaje arriba, con el foco, sin marcar campos', async () => {
    // Sin handler de refresh: si el 401 del login disparara uno, el test falla.
    serveLogin(() => problem(401, 'invalid_credentials'));
    const { tab, container } = renderWithSession(<LoginPage />);

    await fillAndSubmit('ana@example.com', 'equivocada');

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('El email o la contraseña no son correctos');
    expect(document.activeElement).toBe(alert);
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBeNull();
    expect(screen.getByLabelText('Contraseña').getAttribute('aria-invalid')).toBeNull();
    expect(tab.session.getAccessToken()).toBeNull();
    expect(tab.hint.has()).toBe(false);
    expect(navigation.replace).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it('un segundo intento fallido vuelve a llevar el foco al aviso', async () => {
    serveLogin(() => problem(401, 'invalid_credentials'));
    renderWithSession(<LoginPage />);

    const user = await fillAndSubmit('ana@example.com', 'equivocada');
    await screen.findByRole('alert');
    await user.click(screen.getByLabelText('Contraseña'));
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('alert')));
  });

  it('rnf08 con 429 rate_limited muestra su mensaje', async () => {
    serveLogin(() => problem(429, 'rate_limited', { headers: { 'Retry-After': '900' } }));
    renderWithSession(<LoginPage />);

    await fillAndSubmit('ana@example.com', 'secreta-123');

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
  });

  it('valida en el navegador: anuncia cada campo, lleva el foco al primero y no va a la red', async () => {
    // Sin handler de login: si saliera el pedido, el test falla.
    const { container } = renderWithSession(<LoginPage />);

    await fillAndSubmit('ana@', '');

    const email = screen.getByLabelText('Email');
    const password = screen.getByLabelText('Contraseña');
    await waitFor(() => expect(email.getAttribute('aria-invalid')).toBe('true'));
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(email)).toBe('Ingresá un email válido, como nombre@ejemplo.com');
    expect(describedBy(password)).toBe('Ingresá tu contraseña');
    expect(document.activeElement).toBe(email);
    expect(screen.queryByRole('alert')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('los campos piden lo que esperan los gestores de contraseñas', async () => {
    renderWithSession(<LoginPage />);

    const email = screen.getByLabelText('Email');
    expect(email.getAttribute('type')).toBe('email');
    expect(email.getAttribute('inputmode')).toBe('email');
    expect(email.getAttribute('autocomplete')).toBe('username');
    const password = screen.getByLabelText('Contraseña');
    expect(password.getAttribute('type')).toBe('password');
    expect(password.getAttribute('autocomplete')).toBe('current-password');
    await flushSession();
  });

  it('el botón de mostrar la contraseña la alterna y dice su estado con aria-pressed', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithSession(<LoginPage />);
    const toggle = screen.getByRole('button', { name: 'Mostrar contraseña' });
    const password = screen.getByLabelText('Contraseña');

    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(password.getAttribute('type')).toBe('text');
    await user.click(toggle);
    expect(password.getAttribute('type')).toBe('password');
  });

  it('enlaza a la recuperación de contraseña', async () => {
    renderWithSession(<LoginPage />);

    expect(screen.getByRole('link', { name: 'Me olvidé la contraseña' }).getAttribute('href')).toBe(
      '/recuperar-contrasena',
    );
    await flushSession();
  });

  it('la barra de cuenta tiene "Iniciar sesión" actual, enlaza al registro y omite textos y pie duplicados (#412)', async () => {
    renderWithSession(<LoginPage />);

    const nav = screen.getByRole('navigation', { name: 'Cuenta' });
    expect(
      within(nav).getByRole('link', { name: 'Iniciar sesión' }).getAttribute('aria-current'),
    ).toBe('page');
    const register = within(nav).getByRole('link', { name: 'Crear cuenta' });
    expect(register.getAttribute('href')).toBe('/registrarse');
    expect(register.getAttribute('aria-current')).toBeNull();
    expect(screen.queryByText('Tus sellos, en una sola cuenta')).toBeNull();
    expect(screen.queryByText(/Entrá para sumar sellos/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ver el menú sin cuenta' })).toBeNull();
    expect(screen.queryByRole('link', { name: '¿Tenés un comercio? Sumalo a Cartio' })).toBeNull();
    expect(screen.queryByText(/Los menús se ven sin registrarte/)).toBeNull();
    await flushSession();
  });

  it('sin errores no tiene violaciones de accesibilidad, conserva h1 sr-only y muestra la vitrina sin divisor duplicado', async () => {
    const { container } = renderWithSession(<LoginPage />);

    const heading = screen.getByRole('heading', { level: 1, name: 'Iniciar sesión' });
    expect(heading.classList).toContain('sr-only');
    const aside = await screen.findByRole('complementary', {
      name: 'Comercios abiertos mejor puntuados',
    });
    expect(aside.querySelector('.cartio-checker-band')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('oculta el acceso de demo por defecto y lo muestra como "Probar demo" con ícono cuando NEXT_PUBLIC_DEMO_MODE=true (#290, #412)', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    const { rerender, container } = renderWithSession(<LoginPage />);
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Probar demo en un clic' })).toBeNull();

    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    rerender(<LoginPage />);

    expect(screen.queryByRole('link', { name: 'Probar demo en un clic' })).toBeNull();
    const demoLink = screen.getByRole('link', { name: 'Probar demo' });
    expect(demoLink.getAttribute('href')).toBe(routes.demo);
    expect(demoLink.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    await expectNoAxeViolations(container);
    await flushSession();
  });
});
