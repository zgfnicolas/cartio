import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { expectNoAxeViolations } from '../../../test/axe';
import { AppFooter } from './app-footer';

const visitorAudiences = ['visitor'] as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('AppFooter', () => {
  it('muestra las 4 columnas editoriales sin logo, wordmark ni leyenda del bootcamp', () => {
    render(<AppFooter pathname="/" audiences={visitorAudiences} />);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).queryByRole('link', { name: 'Cartio, inicio' })).toBeNull();
    expect(within(footer).queryByText(/cartio/i)).toBeNull();
    expect(within(footer).queryByText(/Bootcamp 5\.0/i)).toBeNull();
    expect(within(footer).queryByText(/Corrientes capital/i)).toBeNull();

    within(footer).getByText('¿Ya sabés qué comer hoy?');
    within(footer).getByRole('link', { name: 'Explorar platos' });
    within(footer).getByRole('link', { name: 'Preguntar a la IA' });
    expect(within(footer).queryByRole('link', { name: 'Volver arriba' })).toBeNull();
    expect(
      within(footer).queryByText('Menús digitales, sellos con QR y reseñas verificadas.'),
    ).toBeNull();

    within(footer).getByText('Explorar');
    within(footer).getByText('Para comercios');
    within(footer).getByText('Quiénes somos');
    within(footer).getByText('Legal');

    within(footer).getByRole('link', { name: 'Comercios' });
    within(footer).getByRole('link', { name: 'Platos' });
    within(footer).getByRole('link', { name: 'Cómo funciona' });
    within(footer).getByRole('link', { name: 'Asistente de IA' });
    within(footer).getByRole('link', { name: 'Sumá tu comercio' });
    within(footer).getByRole('link', { name: 'Ingresar' });
    within(footer).getByRole('link', { name: 'Crear cuenta' });
    within(footer).getByRole('link', { name: 'Sobre el proyecto' });
    within(footer).getByRole('link', { name: 'Preguntas frecuentes' });
    within(footer).getByText('Contacto:');
    within(footer).getByRole('link', { name: privacyContactEmail });
    within(footer).getByRole('link', { name: 'Términos y privacidad' });
    within(footer).getByRole('link', { name: 'Tus derechos (Ley 25.326)' });
    within(footer).getByRole('link', { name: 'Datos y privacidad' });
  });

  it('los enlaces llevan a los destinos correctos y al email de contacto', () => {
    render(<AppFooter pathname="/perfil" audiences={visitorAudiences} />);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Comercios' }).getAttribute('href')).toBe(
      routes.home,
    );
    expect(within(footer).getByRole('link', { name: 'Platos' }).getAttribute('href')).toBe(
      '/?mode=platos#explorar',
    );
    expect(within(footer).getByRole('link', { name: 'Cómo funciona' }).getAttribute('href')).toBe(
      '/#como-funciona',
    );
    expect(within(footer).getByRole('link', { name: 'Asistente de IA' }).getAttribute('href')).toBe(
      routes.assistant,
    );
    expect(
      within(footer).getByRole('link', { name: 'Sumá tu comercio' }).getAttribute('href'),
    ).toBe(routes.merchantOnboarding);
    expect(within(footer).getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(
      routes.login,
    );
    expect(within(footer).getByRole('link', { name: 'Crear cuenta' }).getAttribute('href')).toBe(
      routes.register,
    );
    expect(
      within(footer).getByRole('link', { name: 'Sobre el proyecto' }).getAttribute('href'),
    ).toBe(routes.about);
    expect(
      within(footer).getByRole('link', { name: 'Preguntas frecuentes' }).getAttribute('href'),
    ).toBe(`${routes.about}#preguntas-frecuentes`);
    expect(
      within(footer).getByRole('link', { name: 'Términos y privacidad' }).getAttribute('href'),
    ).toBe(routes.terms);
    expect(
      within(footer).getByRole('link', { name: 'Tus derechos (Ley 25.326)' }).getAttribute('href'),
    ).toBe(`${routes.terms}#derechos`);
    expect(
      within(footer).getByRole('link', { name: 'Datos y privacidad' }).getAttribute('href'),
    ).toBe(`${routes.terms}#datos`);
    expect(
      within(footer).getByRole('link', { name: privacyContactEmail }).getAttribute('href'),
    ).toBe(`mailto:${privacyContactEmail}`);
  });

  it('en los términos y en quiénes somos el enlace marca la página actual', () => {
    const { rerender } = render(<AppFooter pathname={routes.terms} audiences={visitorAudiences} />);

    expect(
      screen.getByRole('link', { name: 'Términos y privacidad' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen.getByRole('link', { name: privacyContactEmail }).hasAttribute('aria-current'),
    ).toBe(false);

    rerender(<AppFooter pathname={routes.about} audiences={visitorAudiences} />);
    expect(
      screen.getByRole('link', { name: 'Sobre el proyecto' }).getAttribute('aria-current'),
    ).toBe('page');

    rerender(<AppFooter pathname="/perfil" audiences={visitorAudiences} />);
    expect(
      screen.getByRole('link', { name: 'Términos y privacidad' }).hasAttribute('aria-current'),
    ).toBe(false);
    expect(
      screen.getByRole('link', { name: 'Sobre el proyecto' }).hasAttribute('aria-current'),
    ).toBe(false);
  });

  it('los enlaces miden al menos 44 px', () => {
    render(<AppFooter pathname="/" audiences={visitorAudiences} />);

    const footer = screen.getByRole('contentinfo');
    for (const link of within(footer).getAllByRole('link')) {
      expect(link.classList).toContain('min-h-11');
    }
  });

  it('no tiene violaciones de axe', async () => {
    const { container } = render(<AppFooter pathname="/" audiences={visitorAudiences} />);

    await expectNoAxeViolations(container);
  });

  it('muestra "Probar demo" solo cuando NEXT_PUBLIC_DEMO_MODE está activo (#290)', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    const { rerender, container } = render(<AppFooter pathname="/" audiences={visitorAudiences} />);
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();

    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    rerender(<AppFooter pathname="/" audiences={visitorAudiences} />);

    const demoLink = screen.getByRole('link', { name: 'Probar demo' });
    expect(demoLink.getAttribute('href')).toBe(routes.demo);
    expect(demoLink.hasAttribute('aria-current')).toBe(false);
    expect(demoLink.classList).toContain('min-h-11');
    await expectNoAxeViolations(container);
  });

  it('rn27 no ofrece al administrador destinos del cliente', () => {
    render(<AppFooter pathname="/" audiences={['admin']} />);

    expect(screen.getByRole('link', { name: 'Comercios' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Sobre el proyecto' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Términos y privacidad' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Asistente de IA' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Preguntar a la IA' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Sumá tu comercio' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ingresar' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).toBeNull();
  });
});
