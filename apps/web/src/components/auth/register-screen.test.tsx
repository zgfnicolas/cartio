import { merchantCategoryLeadersResponseSchema, registerResponseSchema } from '@cartio/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import RegisterPage from '../../../app/registrarse/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';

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
});

const accepted = () =>
  HttpResponse.json(registerResponseSchema.parse({ message: 'Revisá tu email para continuar' }), {
    status: 202,
  });

/** Captura el cuerpo de cada `POST /auth/register` y responde con `respond`. */
function serveRegister(respond: () => Response) {
  const bodies: unknown[] = [];
  server.use(
    http.post(apiUrl('/auth/register'), async ({ request }) => {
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

const terms = () => screen.getByRole('checkbox', { name: /Acepto los términos/ });

type Values = { name?: string; email?: string; accept?: boolean };

async function fillAndSubmit({ name = '', email = '', accept = false }: Values) {
  const user = userEvent.setup({ delay: null });
  if (name) await user.type(screen.getByLabelText('Nombre'), name);
  if (email) await user.type(screen.getByLabelText('Email'), email);
  if (accept) await user.click(terms());
  await user.click(screen.getByRole('button', { name: 'Crear cuenta' }));
  return user;
}

const valid = {
  name: 'Ana Pérez',
  email: '  Ana@Example.COM ',
  accept: true,
} satisfies Values;

// Pantallas completas: escriben en varios campos y corren axe, que en jsdom es lento. Con la
// máquina cargada (el CI, la API con Testcontainers en paralelo) 5 s no alcanzan.
const screenTimeout = { timeout: 15_000 };

describe('/registrarse', screenTimeout, () => {
  it('hu01 registra con el email normalizado y muestra "Revisá tu email" con el foco', async () => {
    const bodies = serveRegister(accepted);
    const { tab, container } = renderWithSession(<RegisterPage />);

    await fillAndSubmit(valid);

    const heading = await screen.findByRole('heading', { level: 1, name: 'Revisá tu email' });
    expect(bodies).toEqual([
      {
        name: 'Ana Pérez',
        email: 'ana@example.com',
        termsAccepted: true,
      },
    ]);
    expect(document.activeElement).toBe(heading);
    screen.getByText('ana@example.com');
    screen.getByText(/para crear tu contraseña/);
    screen.getByText(/revisá la carpeta de spam o correo no deseado/);
    screen.getByText(/vence en 24 horas/);
    screen.getByRole('button', { name: 'Reenviar el enlace' });
    screen.getByRole('button', { name: '¿Te equivocaste de email? Volver' });
    // El registro no inicia sesión.
    expect(tab.session.getAccessToken()).toBeNull();
    expect(navigation.replace).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it('rn22 "Reenviar el enlace" pide otro por email sin ingresar y se traba después de pedirlo', async () => {
    serveRegister(accepted);
    const resent: unknown[] = [];
    server.use(
      http.post(apiUrl('/auth/resend-verification'), async ({ request }) => {
        resent.push(await request.json());
        return accepted();
      }),
    );
    renderWithSession(<RegisterPage />);
    const user = await fillAndSubmit(valid);
    await screen.findByRole('heading', { name: 'Revisá tu email' });

    await user.click(screen.getByRole('button', { name: 'Reenviar el enlace' }));
    await screen.findByText(
      'Si el email es correcto, te mandamos un enlace nuevo a ana@example.com.',
    );
    await user.click(screen.getByRole('button', { name: 'Reenviar el enlace' }));
    await flushSession();

    expect(resent).toEqual([{ email: 'ana@example.com' }]);
    expect(
      screen.getByRole('button', { name: 'Reenviar el enlace' }).getAttribute('aria-disabled'),
    ).toBe('true');
  });

  it('rnf08 si el reenvío da 429 lo muestra arriba', async () => {
    serveRegister(accepted);
    server.use(
      http.post(apiUrl('/auth/resend-verification'), () =>
        problem(429, 'rate_limited', { headers: { 'Retry-After': '3600' } }),
      ),
    );
    renderWithSession(<RegisterPage />);
    const user = await fillAndSubmit(valid);
    await screen.findByRole('heading', { name: 'Revisá tu email' });

    await user.click(screen.getByRole('button', { name: 'Reenviar el enlace' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
  });

  it('"Volver" vuelve al formulario vacío con el foco en el título', async () => {
    serveRegister(accepted);
    renderWithSession(<RegisterPage />);

    const user = await fillAndSubmit(valid);
    await screen.findByRole('heading', { name: 'Revisá tu email' });
    await user.click(screen.getByRole('button', { name: '¿Te equivocaste de email? Volver' }));

    const heading = await screen.findByRole('heading', { level: 1, name: 'Crear cuenta' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByLabelText<HTMLInputElement>('Nombre').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('');
    expect(screen.queryByLabelText('Contraseña')).toBeNull();
    expect((terms() as HTMLInputElement).checked).toBe(false);
  });

  it('rnf09 sin aceptar los términos anuncia el error en la casilla y no va a la red', async () => {
    // Sin handler de registro: si saliera el pedido, el test falla.
    const { container } = renderWithSession(<RegisterPage />);

    await fillAndSubmit({ ...valid, accept: false });

    const checkbox = terms();
    await waitFor(() => expect(checkbox.getAttribute('aria-invalid')).toBe('true'));
    expect(describedBy(checkbox)).toBe('Tenés que aceptar los términos para registrarte');
    expect(document.activeElement).toBe(checkbox);
    await expectNoAxeViolations(container);
  });

  it('valida en el navegador: anuncia cada campo, lleva el foco al primero y no va a la red', async () => {
    const { container } = renderWithSession(<RegisterPage />);

    await fillAndSubmit({ name: '   ', email: 'ana@', accept: true });

    const name = screen.getByLabelText('Nombre');
    const email = screen.getByLabelText('Email');
    await waitFor(() => expect(name.getAttribute('aria-invalid')).toBe('true'));
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(terms().getAttribute('aria-invalid')).toBeNull();
    expect(describedBy(name)).toBe('Escribí tu nombre');
    expect(describedBy(email)).toBe('Ingresá un email válido, como nombre@ejemplo.com');
    expect(document.activeElement).toBe(name);
    expect(screen.queryByRole('alert')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rnf08 con 429 rate_limited muestra su mensaje arriba, con el foco', async () => {
    serveRegister(() => problem(429, 'rate_limited', { headers: { 'Retry-After': '3600' } }));
    renderWithSession(<RegisterPage />);

    await fillAndSubmit(valid);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Hiciste demasiados intentos. Esperá un momento y probá de nuevo',
    );
    expect(document.activeElement).toBe(alert);
    screen.getByRole('heading', { name: 'Crear cuenta' });
  });

  it('con otro error lo muestra arriba y conserva lo escrito para reintentar', async () => {
    // Con problem+json el cliente no repite un POST: sale un solo pedido.
    const bodies = serveRegister(() => problem(503, 'service_unavailable'));
    renderWithSession(<RegisterPage />);

    await fillAndSubmit(valid);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'El servicio no está disponible. Probá de nuevo en un momento',
    );
    screen.getByRole('heading', { name: 'Crear cuenta' });
    expect(bodies).toHaveLength(1);
    expect(screen.getByLabelText<HTMLInputElement>('Nombre').value).toBe('Ana Pérez');
    // `type="email"` saca los espacios de los bordes del valor; lo demás queda como se escribió.
    expect(screen.getByLabelText<HTMLInputElement>('Email').value).toBe('Ana@Example.COM');
    expect((terms() as HTMLInputElement).checked).toBe(true);
    screen.getByRole('button', { name: 'Crear cuenta' });
  });

  it('con una sesión abierta vuelve al inicio', async () => {
    const tab = createTab();
    tab.session.setAccessToken('token-actual');

    renderWithSession(<RegisterPage />, tab);

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/'));
  });

  it('el enlace a los términos abre en otra pestaña y lo anuncia', async () => {
    renderWithSession(<RegisterPage />);

    const link = screen.getByRole('link', {
      name: 'términos y la política de privacidad (se abre en otra pestaña)',
    });
    expect(link.getAttribute('href')).toBe('/terminos-y-privacidad');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
    await flushSession();
  });

  it('los campos piden lo que espera el navegador, no piden contraseña y enlaza al login', async () => {
    renderWithSession(<RegisterPage />);

    expect(screen.getByLabelText('Nombre').getAttribute('autocomplete')).toBe('name');
    const email = screen.getByLabelText('Email');
    expect(email.getAttribute('type')).toBe('email');
    expect(email.getAttribute('autocomplete')).toBe('email');
    // RN-22, #434: la contraseña se elige desde el enlace del mail, no acá.
    expect(screen.queryByLabelText('Contraseña')).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Cuenta' });
    const login = within(nav).getByRole('link', { name: 'Iniciar sesión' });
    expect(login.getAttribute('href')).toBe('/ingresar');
    expect(login.getAttribute('aria-current')).toBeNull();
    expect(
      within(nav).getByRole('link', { name: 'Crear cuenta' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(screen.queryByRole('link', { name: 'Ver el menú sin cuenta' })).toBeNull();
    expect(screen.queryByRole('link', { name: '¿Tenés un comercio? Sumalo a Cartio' })).toBeNull();
    expect(screen.queryByText(/Los menús se ven sin registrarte/)).toBeNull();
    await flushSession();
  });

  it('sin errores no tiene violaciones de accesibilidad', async () => {
    const { container } = renderWithSession(<RegisterPage />);

    screen.getByRole('heading', { level: 1, name: 'Crear cuenta' });
    await expectNoAxeViolations(container);
  });
});
