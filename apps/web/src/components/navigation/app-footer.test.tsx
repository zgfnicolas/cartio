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
  it('muestra la identidad, las 3 secciones de enlaces, el contacto y la aclaración del bootcamp', () => {
    render(<AppFooter pathname="/" audiences={visitorAudiences} />);

    const footer = screen.getByRole('contentinfo');
    within(footer).getByRole('link', { name: 'Cartio, inicio' });
    within(footer).getByText(
      'Menús reales, sellos por visita con QR, reseñas verificadas y asistente de IA para comercios gastronómicos de tu barrio.',
    );
    within(footer).getByText('Explorar');
    within(footer).getByText('Comercios y demo');
    within(footer).getByText('Legal y contacto');

    within(footer).getByRole('link', { name: 'Comercios' });
    within(footer).getByRole('link', { name: 'Asistente de IA' });
    within(footer).getByRole('link', { name: 'Ingresar' });
    within(footer).getByRole('link', { name: 'Crear cuenta' });
    within(footer).getByRole('link', { name: 'Sumá tu comercio' });
    within(footer).getByRole('link', { name: 'Términos y privacidad' });
    within(footer).getByText('Contacto:');
    within(footer).getByRole('link', { name: privacyContactEmail });
    within(footer).getByText(
      'Cartio es un proyecto final del Bootcamp 5.0 by Devlights, sin fines comerciales.',
    );
  });

  it('los enlaces llevan a los destinos correctos y al email de contacto', () => {
    render(<AppFooter pathname="/perfil" audiences={visitorAudiences} />);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Cartio, inicio' }).getAttribute('href')).toBe(
      routes.home,
    );
    expect(within(footer).getByRole('link', { name: 'Comercios' }).getAttribute('href')).toBe(
      routes.home,
    );
    expect(within(footer).getByRole('link', { name: 'Asistente de IA' }).getAttribute('href')).toBe(
      routes.assistant,
    );
    expect(within(footer).getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(
      routes.login,
    );
    expect(within(footer).getByRole('link', { name: 'Crear cuenta' }).getAttribute('href')).toBe(
      routes.register,
    );
    expect(
      within(footer).getByRole('link', { name: 'Sumá tu comercio' }).getAttribute('href'),
    ).toBe(routes.merchantOnboarding);
    expect(
      within(footer).getByRole('link', { name: 'Términos y privacidad' }).getAttribute('href'),
    ).toBe(routes.terms);
    expect(
      within(footer).getByRole('link', { name: privacyContactEmail }).getAttribute('href'),
    ).toBe(`mailto:${privacyContactEmail}`);
  });

  it('en los términos el enlace marca la página actual', () => {
    const { rerender } = render(<AppFooter pathname={routes.terms} audiences={visitorAudiences} />);

    expect(
      screen.getByRole('link', { name: 'Términos y privacidad' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen.getByRole('link', { name: privacyContactEmail }).hasAttribute('aria-current'),
    ).toBe(false);

    rerender(<AppFooter pathname="/perfil" audiences={visitorAudiences} />);
    expect(
      screen.getByRole('link', { name: 'Términos y privacidad' }).hasAttribute('aria-current'),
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
    expect(screen.getByRole('link', { name: 'Términos y privacidad' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Asistente de IA' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Sumá tu comercio' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ingresar' })).toBeNull();
  });
});
