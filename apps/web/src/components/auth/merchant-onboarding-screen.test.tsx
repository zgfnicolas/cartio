import {
  merchantCategoryLeadersResponseSchema,
  ONBOARDING_REQUEST_ACCEPTED_MESSAGE,
} from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, flushSession, renderWithSession } from '../../../test/session';
import { fieldMessages } from '@/lib/onboarding/field-messages';
import {
  emptyOnboardingValues,
  type OnboardingAction,
  type OnboardingState,
} from '@/lib/onboarding/onboarding-state';
import { MerchantOnboardingScreen } from './merchant-onboarding-screen';

vi.mock('../../../app/sumar-comercio/actions', () => ({
  submitMerchantOnboarding: vi.fn(),
}));

import MerchantOnboardingPage from '../../../app/sumar-comercio/page';

afterEach(() => {
  localStorage.clear();
});

/** Acción falsa: guarda lo que recibe y contesta lo que pide cada test. */
function fakeAction(respond: (formData: FormData) => OnboardingState | Promise<OnboardingState>) {
  const received: Record<string, string>[] = [];
  const action: OnboardingAction = async (_previous, formData) => {
    received.push(
      Object.fromEntries(
        [...formData].map(([key, value]) => [key, typeof value === 'string' ? value : '']),
      ),
    );
    return respond(formData);
  };
  return { action, received };
}

const sent: OnboardingState = { status: 'sent', message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE };

function describedBy(element: HTMLElement): string {
  const ids = element.getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
}

async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Nombre del comercio'), 'Café Andén');
  await user.type(screen.getByLabelText('Dirección'), 'Junín 1420');
  await user.type(screen.getByLabelText('Tu nombre'), 'Lucía Gómez');
  await user.type(screen.getByLabelText('Email de contacto'), 'lucia@example.com');
}

const screenTimeout = { timeout: 15_000 };

describe('/sumar-comercio (#291, #302)', screenTimeout, () => {
  it('el formulario manda los siete campos por nombre al Server Action', async () => {
    const { action, received } = fakeAction(() => sent);
    const { container } = renderWithSession(<MerchantOnboardingScreen action={action} />);
    const user = userEvent.setup({ delay: null });

    await user.type(screen.getByLabelText('Nombre del comercio'), 'Café Andén');
    await user.selectOptions(screen.getByLabelText('Tipo de comercio'), 'cafe');
    await user.type(screen.getByLabelText('Dirección'), 'Junín 1420, Corrientes');
    await user.type(screen.getByLabelText('Tu nombre'), 'Lucía Gómez');
    await user.type(screen.getByLabelText('Email de contacto'), 'lucia@example.com');
    await user.type(screen.getByLabelText('Teléfono o WhatsApp (opcional)'), '+54 379 4401122');
    await user.type(screen.getByLabelText('Comentarios (opcional)'), 'Abrimos de lunes a sábado');
    await expectNoAxeViolations(container);
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Recibimos tu solicitud',
    });
    expect(document.activeElement).toBe(heading);
    screen.getByText(ONBOARDING_REQUEST_ACCEPTED_MESSAGE);
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/');
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      merchantName: 'Café Andén',
      typeSlug: 'cafe',
      address: 'Junín 1420, Corrientes',
      ownerName: 'Lucía Gómez',
      ownerEmail: 'lucia@example.com',
      phone: '+54 379 4401122',
      notes: 'Abrimos de lunes a sábado',
    });
    await expectNoAxeViolations(container);
  });

  it('muestra los errores por campo vinculados con aria-describedby, enfoca el primero y repuebla lo escrito', async () => {
    const { action } = fakeAction(() => ({
      status: 'error',
      message: null,
      fieldErrors: {
        merchantName: fieldMessages.merchantName,
        ownerEmail: fieldMessages.ownerEmail,
      },
      values: { ...emptyOnboardingValues, address: 'Junín 1420', ownerEmail: 'no-es-email' },
    }));
    const { container } = renderWithSession(<MerchantOnboardingScreen action={action} />);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    const merchantNameInput = await screen.findByLabelText('Nombre del comercio');
    await waitFor(() => expect(document.activeElement).toBe(merchantNameInput));
    expect(merchantNameInput.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy(merchantNameInput)).toContain(fieldMessages.merchantName);
    expect(describedBy(screen.getByLabelText('Email de contacto'))).toContain(
      fieldMessages.ownerEmail,
    );
    expect(screen.getByLabelText<HTMLInputElement>('Dirección').value).toBe('Junín 1420');
    expect(screen.getByLabelText<HTMLInputElement>('Email de contacto').value).toBe('no-es-email');
    expect(screen.getByLabelText('Dirección').getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rnf08 bloquea el doble envío mientras la solicitud está en curso', async () => {
    const gate = Promise.withResolvers<void>();
    const { action, received } = fakeAction(async () => {
      await gate.promise;
      return sent;
    });
    renderWithSession(<MerchantOnboardingScreen action={action} />);
    const user = userEvent.setup({ delay: null });
    await fillRequired(user);

    const submitButton = screen.getByRole('button', { name: 'Enviar solicitud' });
    try {
      await user.click(submitButton);
      await waitFor(() => expect(submitButton.getAttribute('aria-busy')).toBe('true'));
      expect(submitButton.getAttribute('aria-disabled')).toBe('true');

      await user.click(submitButton);
      expect(received).toHaveLength(1);
    } finally {
      gate.resolve();
    }

    await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud' });
  });

  it.each([
    ['El formulario para sumar comercios no está disponible en este momento'],
    ['Hiciste demasiados intentos. Esperá un momento y probá de nuevo'],
  ])('rnf08 el error del servidor "%s" se anuncia en una alerta con el foco', async (message) => {
    const { action } = fakeAction(() => ({
      status: 'error',
      message,
      fieldErrors: {},
      values: { ...emptyOnboardingValues, merchantName: 'Helados Polo' },
    }));
    const { container } = renderWithSession(<MerchantOnboardingScreen action={action} />);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(message);
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(screen.getByLabelText<HTMLInputElement>('Nombre del comercio').value).toBe(
      'Helados Polo',
    );
    await expectNoAxeViolations(container);
  });

  it('"Enviar otra solicitud" vuelve a un formulario vacío', async () => {
    const { action } = fakeAction(() => sent);
    renderWithSession(<MerchantOnboardingScreen action={action} />);
    const user = userEvent.setup({ delay: null });
    await fillRequired(user);
    await user.click(screen.getByRole('button', { name: 'Enviar solicitud' }));
    await screen.findByRole('heading', { level: 1, name: 'Recibimos tu solicitud' });

    await user.click(screen.getByRole('button', { name: 'Enviar otra solicitud' }));

    screen.getByRole('heading', { level: 1, name: 'Sumá tu comercio a Cartio' });
    expect(screen.getByLabelText<HTMLInputElement>('Nombre del comercio').value).toBe('');
  });

  it('prellena cliente con sesión sin pisar ediciones y conserva el prellenado al enviar otra solicitud', async () => {
    const tab = createTab();
    tab.session.setAccessToken('jwt-cliente');
    const profileGate = Promise.withResolvers<void>();
    server.use(
      http.get(apiUrl('/me'), async () => {
        await profileGate.promise;
        return HttpResponse.json({
          id: '5acf62c6-bad3-4b52-88d1-50214def5e54',
          name: 'Ana Pérez',
          email: 'ana@cartio-demo.invalid',
          role: 'customer',
          emailVerified: true,
          sharedAccount: false,
          photoUrl: null,
        });
      }),
    );
    const { action } = fakeAction(() => sent);
    renderWithSession(<MerchantOnboardingScreen action={action} />, tab);
    const user = userEvent.setup({ delay: null });

    try {
      await user.type(screen.getByLabelText('Tu nombre'), 'Nombre propio');
    } finally {
      profileGate.resolve();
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

    await waitFor(() =>
      expect(screen.getByLabelText<HTMLInputElement>('Tu nombre').value).toBe('Ana Pérez'),
    );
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
          sharedAccount: false,
          photoUrl: null,
        }),
      ),
    );
    const { action } = fakeAction(() => sent);
    renderWithSession(<MerchantOnboardingScreen action={action} />, tab);

    await flushSession();
    expect(screen.getByLabelText<HTMLInputElement>('Tu nombre').value).toBe('');
    expect(screen.getByLabelText<HTMLInputElement>('Email de contacto').value).toBe('');
  });

  it('la página deja solo el título arriba, oculta "Ver el menú sin cuenta" y conserva el aviso legal (#412)', async () => {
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
    const { container } = renderWithSession(<MerchantOnboardingPage />);

    screen.getByRole('heading', { level: 1, name: 'Sumá tu comercio a Cartio' });
    expect(screen.queryByText(/Dejanos los datos básicos/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ver el menú sin cuenta' })).toBeNull();
    screen.getByText(/El equipo de Cartio revisa cada solicitud y coordina el alta/);
    expect(screen.getByRole('link', { name: 'Términos y privacidad' }).getAttribute('href')).toBe(
      '/terminos-y-privacidad',
    );
    const aside = await screen.findByRole('complementary', {
      name: 'Comercios abiertos mejor puntuados',
    });
    expect(aside.querySelector('.cartio-checker-band')).toBeNull();
    await expectNoAxeViolations(container);
    await flushSession();
  });
});
