import { merchantCategoryLeadersResponseSchema, type DemoRole } from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import DemoPage, { metadata as demoPageMetadata } from '../../../app/demo/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, renderWithSession, sessionResponse } from '../../../test/session';

const navigation = vi.hoisted(() => ({ replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace }),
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
  localStorage.clear();
  vi.unstubAllEnvs();
});

function serveDemoLogin(respond: (body: unknown) => Response | Promise<Response>) {
  const bodies: unknown[] = [];
  server.use(
    http.post(apiUrl('/auth/demo-login'), async ({ request }) => {
      const body = await request.json();
      bodies.push(body);
      return respond(body);
    }),
  );
  return bodies;
}

const screenTimeout = { timeout: 15_000 };

describe('/demo', screenTimeout, () => {
  it('declara robots noindex en los metadatos de la página (#290)', () => {
    expect(demoPageMetadata.robots).toEqual({ index: false, follow: false });
  });

  it('con NEXT_PUBLIC_DEMO_MODE apagado o ausente muestra aviso y oculta los roles (#290)', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    const { container, rerender } = renderWithSession(<DemoPage />);

    screen.getByRole('heading', { level: 1, name: 'Modo demo no disponible' });
    expect(screen.queryByRole('button', { name: /Entrar como/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' }).getAttribute('href')).toBe(
      '/ingresar',
    );
    expect(screen.getByRole('link', { name: 'Ver comercios' }).getAttribute('href')).toBe(
      '/comercios',
    );
    await expectNoAxeViolations(container);

    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'false');
    rerender(<DemoPage />);
    screen.getByRole('heading', { level: 1, name: 'Modo demo no disponible' });
    expect(screen.queryByRole('button', { name: /Entrar como/ })).toBeNull();
  });

  it.each<[DemoRole, string, string]>([
    ['customer', 'Entrar como cliente', '/'],
    ['owner', 'Entrar como dueño', '/panel'],
    ['staff', 'Entrar como empleado', '/caja'],
  ])(
    'permite ingresar como %s, guarda la sesión y redirige a %s (#290)',
    async (role, buttonLabel, expectedDestination) => {
      vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
      const bodies = serveDemoLogin(() => sessionResponse(`jwt-${role}`));
      const { tab } = renderWithSession(<DemoPage />);
      const user = userEvent.setup({ delay: null });

      await user.click(screen.getByRole('button', { name: buttonLabel }));

      await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith(expectedDestination));
      expect(bodies).toEqual([{ role }]);
      expect(tab.session.getAccessToken()).toBe(`jwt-${role}`);
      expect(tab.hint.has()).toBe(true);
    },
  );

  it('muestra la vitrina dinámica, las tres tarjetas accesibles y los textos actualizados sin pie (#290, #417)', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    const { container } = renderWithSession(<DemoPage />);

    screen.getByRole('heading', { level: 1, name: 'Probá Cartio en un clic' });
    screen.getByText(
      'Elegí un rol para recorrer la app con cuentas de ejemplo. Podés volver acá y cambiar de rol en cualquier momento.',
    );
    expect(screen.queryByText(/del seed/i)).toBeNull();
    expect(screen.getAllByRole('button', { name: /Entrar como/ })).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /administrador/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'ingresá con la cuenta de admin' })).toBeNull();
    const adminLogin = screen.getByRole('link', { name: 'ingresá acá' });
    expect(adminLogin.getAttribute('href')).toBe('/ingresar');
    expect(screen.queryByRole('link', { name: 'Ver el menú sin cuenta' })).toBeNull();
    expect(screen.queryByText(/Cuentas de demostración con datos ficticios/)).toBeNull();
    const aside = await screen.findByRole('complementary', {
      name: 'Comercios abiertos mejor puntuados',
    });
    expect(aside.querySelector('.cartio-checker-band')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it.each([
    [503, 'demo_account_unavailable', 'Esta cuenta de demo no está disponible en este entorno'],
    [429, 'rate_limited', 'Hiciste demasiados intentos. Esperá un momento y probá de nuevo'],
    [404, 'not_found', 'No encontramos lo que buscás'],
  ] as const)(
    'ante %i %s enfoca la alerta accesible sin redirigir y permite reintentar (#290)',
    async (status, code, expectedMessage) => {
      vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
      let attempt = 0;
      serveDemoLogin(() => {
        attempt += 1;
        return attempt === 1 ? problem(status, code) : sessionResponse('jwt-recuperado');
      });
      const { tab, container } = renderWithSession(<DemoPage />);
      const user = userEvent.setup({ delay: null });

      await user.click(screen.getByRole('button', { name: 'Entrar como dueño' }));

      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(expectedMessage);
      expect(document.activeElement).toBe(alert);
      expect(tab.session.getAccessToken()).toBeNull();
      expect(navigation.replace).not.toHaveBeenCalled();
      await expectNoAxeViolations(container);

      await user.click(screen.getByRole('button', { name: 'Entrar como dueño' }));
      await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/panel'));
      expect(tab.session.getAccessToken()).toBe('jwt-recuperado');
    },
  );

  it('deshabilita los demás roles y bloquea doble envío mientras la solicitud está en curso (#290)', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    let resolveRequest!: () => void;
    const bodies = serveDemoLogin(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = () => resolve(sessionResponse('jwt-pendiente'));
        }),
    );
    renderWithSession(<DemoPage />);
    const user = userEvent.setup({ delay: null });

    const customerButton = screen.getByRole('button', { name: 'Entrar como cliente' });
    const ownerButton = screen.getByRole('button', { name: 'Entrar como dueño' });
    const staffButton = screen.getByRole('button', { name: 'Entrar como empleado' });

    try {
      await user.click(customerButton);
      await waitFor(() => expect(customerButton.getAttribute('aria-busy')).toBe('true'));
      expect(ownerButton.hasAttribute('disabled')).toBe(true);
      expect(staffButton.hasAttribute('disabled')).toBe(true);

      await user.click(customerButton);
      expect(bodies).toHaveLength(1);
    } finally {
      resolveRequest();
    }

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/'));
  });
});
