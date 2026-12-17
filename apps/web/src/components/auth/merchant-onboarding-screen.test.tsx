import { ONBOARDING_REQUEST_ACCEPTED_MESSAGE } from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import MerchantOnboardingPage from '../../../app/sumar-comercio/page';
import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';

afterEach(() => {
  localStorage.clear();
});

function serveOnboarding(respond: () => Response | Promise<Response>) {
  const bodies: unknown[] = [];
  server.use(
    http.post(apiUrl('/merchants/onboarding-requests'), async ({ request }) => {
      bodies.push(await request.json());
      return respond();
    }),
  );
  return bodies;
}

function describedBy(element: HTMLElement): string {
  const ids = element.getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
}

const screenTimeout = { timeout: 15_000 };

describe('/sumar-comercio (#291)', screenTimeout, () => {
  it('valida en el navegador con mensajes vinculados vía aria-describedby antes de llamar a la API', async () => {
    const bodies = serveOnboarding(() =>
      HttpResponse.json({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }, { status: 202 }),
    );
    const { container } = renderWithSession(<MerchantOnboardingPage />);
    const user = userEvent.setup({ delay: null });

    await user.type(screen.getByLabelText('Teléfono o WhatsApp (opcional)'), '123');
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    expect(bodies).toHaveLength(0);
    const merchantNameInput = screen.getByLabelText('Nombre del comercio');
    const addressInput = screen.getByLabelText('Dirección');
    const ownerNameInput = screen.getByLabelText('Tu nombre');
    const ownerEmailInput = screen.getByLabelText('Email de contacto');
    const phoneInput = screen.getByLabelText('Teléfono o WhatsApp (opcional)');

    expect(document.activeElement).toBe(merchantNameInput);
    expect(merchantNameInput.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(merchantNameInput)).toContain(
      'Escribí el nombre del comercio (al menos 2 caracteres)',
    );
    expect(describedBy(addressInput)).toContain('Escribí la dirección del comercio');
    expect(describedBy(ownerNameInput)).toContain('Escribí tu nombre');
    expect(describedBy(ownerEmailInput)).toContain(
      'Ingresá un email válido, como nombre@ejemplo.com',
    );
    expect(describedBy(phoneInput)).toContain('Ingresá entre 6 y 40 caracteres');
    expect(screen.getByRole('link', { name: 'Términos y privacidad' }).getAttribute('href')).toBe(
      '/terminos-y-privacidad',
    );
    await expectNoAxeViolations(container);
  });

  it('permite enviar como visitante, enfoca la confirmación y deja enviar otra solicitud', async () => {
    const bodies = serveOnboarding(() =>
      HttpResponse.json({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }, { status: 202 }),
    );
    const { container } = renderWithSession(<MerchantOnboardingPage />);
    const user = userEvent.setup({ delay: null });

    await user.type(screen.getByLabelText('Nombre del comercio'), '  Café Andén  ');
    await user.selectOptions(screen.getByLabelText('Tipo de comercio'), 'cafe');
    await user.type(screen.getByLabelText('Dirección'), 'Junín 1420, Corrientes');
    await user.type(screen.getByLabelText('Tu nombre'), 'Lucía Gómez');
    await user.type(screen.getByLabelText('Email de contacto'), '  LUCIA@Example.COM ');
    await user.type(screen.getByLabelText('Teléfono o WhatsApp (opcional)'), '+54 379 4401122');
    await user.type(
      screen.getByLabelText('Comentarios (opcional)'),
      '  Abrimos de lunes a sábado  ',
    );
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Recibimos tu solicitud',
    });
    expect(document.activeElement).toBe(heading);
    screen.getByText(ONBOARDING_REQUEST_ACCEPTED_MESSAGE);
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/');
    expect(bodies).toEqual([
      {
        merchantName: 'Café Andén',
        typeSlug: 'cafe',
        address: 'Junín 1420, Corrientes',
        ownerName: 'Lucía Gómez',
        ownerEmail: 'lucia@example.com',
        phone: '+54 379 4401122',
        notes: 'Abrimos de lunes a sábado',
      },
    ]);
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Enviar otra solicitud' }));
    screen.getByRole('heading', { level: 1, name: 'Sumá tu comercio a Cartio' });
    expect(screen.getByLabelText<HTMLInputElement>('Nombre del comercio').value).toBe('');
  });

  it('rnf08 bloquea el doble envío mientras la solicitud está en curso', async () => {
    let resolveRequest: (() => void) | undefined;
    const bodies = serveOnboarding(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = () =>
            resolve(
              HttpResponse.json({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }, { status: 202 }),
            );
        }),
    );
    renderWithSession(<MerchantOnboardingPage />);
    const user = userEvent.setup({ delay: null });

    await user.type(screen.getByLabelText('Nombre del comercio'), 'Café Andén');
    await user.type(screen.getByLabelText('Dirección'), 'Junín 1420');
    await user.type(screen.getByLabelText('Tu nombre'), 'Lucía Gómez');
    await user.type(screen.getByLabelText('Email de contacto'), 'lucia@example.com');

    const submitButton = screen.getByRole('button', { name: 'Enviar solicitud' });
    try {
      await user.click(submitButton);
      await waitFor(() => expect(submitButton.getAttribute('aria-busy')).toBe('true'));
      expect(submitButton.getAttribute('aria-disabled')).toBe('true');

      await user.click(submitButton);
      expect(bodies).toHaveLength(1);
    } finally {
      resolveRequest?.();
    }

    await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud' });
  });

  it('prellena cliente con sesión sin pisar ediciones y conserva el prellenado al enviar otra solicitud', async () => {
    const tab = createTab();
    tab.session.setAccessToken('jwt-cliente');
    let resolveProfile: (() => void) | undefined;
    server.use(
      http.get(
        apiUrl('/me'),
        () =>
          new Promise<Response>((resolve) => {
            resolveProfile = () =>
              resolve(
                HttpResponse.json({
                  id: '5acf62c6-bad3-4b52-88d1-50214def5e54',
                  name: 'Ana Pérez',
                  email: 'ana@cartio-demo.invalid',
                  role: 'customer',
                  emailVerified: true,
                  photoUrl: null,
                }),
              );
          }),
      ),
    );
    serveOnboarding(() =>
      HttpResponse.json({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE }, { status: 202 }),
    );
    renderWithSession(<MerchantOnboardingPage />, tab);
    const user = userEvent.setup({ delay: null });

    try {
      await user.type(screen.getByLabelText('Tu nombre'), 'Nombre propio');
    } finally {
      resolveProfile?.();
    }

    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Email de contacto').value).toBe(
        'ana@cartio-demo.invalid',
      ),
    );
    expect(screen.getByLabelText<HTMLInputElement>('Tu nombre').value).toBe('Nombre propio');

    await user.type(screen.getByLabelText('Nombre del comercio'), 'Café Andén');
    await user.type(screen.getByLabelText('Dirección'), 'Junín 1420');
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud' });
    await user.click(screen.getByRole('button', { name: 'Enviar otra solicitud' }));

    expect(screen.getByLabelText<HTMLInputElement>('Tu nombre').value).toBe('Ana Pérez');
    expect(screen.getByLabelText<HTMLInputElement>('Email de contacto').value).toBe(
      'ana@cartio-demo.invalid',
    );
    await flushSession();
  });

  it('rn27 no prellena datos si la sesión es de administrador', async () => {
    const tab = createTab();
    tab.session.setAccessToken('jwt-admin');
    server.use(
      http.get(apiUrl('/me'), () =>
        HttpResponse.json({
          id: '5acf62c6-bad3-4b52-88d1-50214def5e54',
          name: 'Admin Cartio',
          email: 'admin@cartio-demo.invalid',
          role: 'admin',
          emailVerified: true,
          photoUrl: null,
        }),
      ),
    );
    renderWithSession(<MerchantOnboardingPage />, tab);

    await flushSession();
    expect(screen.getByLabelText<HTMLInputElement>('Tu nombre').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('Email de contacto').value).toBe('');
  });

  it.each([
    [
      503,
      'onboarding_unavailable',
      'El formulario para sumar comercios no está disponible en este momento',
    ],
    [429, 'rate_limited', 'Hiciste demasiados intentos. Esperá un momento y probá de nuevo'],
  ] as const)(
    'rnf08 ante %i %s enfoca la alerta de error accesible',
    async (status, code, message) => {
      serveOnboarding(() => problem(status, code));
      const { container } = renderWithSession(<MerchantOnboardingPage />);
      const user = userEvent.setup({ delay: null });

      await user.type(screen.getByLabelText('Nombre del comercio'), 'Helados Polo');
      await user.type(screen.getByLabelText('Dirección'), 'San Martín 500');
      await user.type(screen.getByLabelText('Tu nombre'), 'Carlos Pérez');
      await user.type(screen.getByLabelText('Email de contacto'), 'carlos@example.com');
      await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

      const alert = await screen.findByRole('alert');
      expect(alert.textContent).toBe(message);
      expect(document.activeElement).toBe(alert);
      await expectNoAxeViolations(container);
    },
  );
});
