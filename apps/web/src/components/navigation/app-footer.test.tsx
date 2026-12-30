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
  it('muestra ícono solo a la izquierda (sin texto "cartio"), 3 columnas sin numeración, bloque PWA y barra legal inferior', () => {
    render(<AppFooter pathname="/" audiences={visitorAudiences} />);

    const footer = screen.getByRole('contentinfo');
    const logoLink = within(footer).getByRole('link', { name: 'Cartio, inicio' });
    expect(logoLink.getAttribute('href')).toBe(routes.home);
    expect(logoLink.textContent).toBe('');
    const logoImg = logoLink.querySelector('img');
    expect(logoImg?.getAttribute('src')).toBe('/icons/icon.svg');
    expect(logoImg?.getAttribute('alt')).toBe('');
    expect(within(footer).queryByText('cartio')).toBeNull();
    expect(within(footer).queryByText(/Bootcamp 5\.0/i)).toBeNull();
    expect(within(footer).queryByText(/Corrientes capital/i)).toBeNull();

    // Se quitó la franja superior promocional y los índices 01..04.
    expect(within(footer).queryByText('¿Ya sabés qué comer hoy?')).toBeNull();
    expect(within(footer).queryByRole('link', { name: 'Explorar platos' })).toBeNull();
    expect(within(footer).queryByRole('link', { name: 'Preguntar a la IA' })).toBeNull();
    for (const num of ['01', '02', '03', '04']) {
      expect(within(footer).queryByText(num)).toBeNull();
    }

    within(footer).getByText('Sobre nosotros');
    within(footer).getByText('Descubrí');
    within(footer).getByText('Contacto');

    within(footer).getByRole('link', { name: 'Quiénes somos' });
    within(footer).getByRole('link', { name: 'Preguntas frecuentes' });
    within(footer).getByRole('link', { name: 'Cómo funciona' });
    within(footer).getByRole('link', { name: 'Sumá tu comercio' });
    within(footer).getByRole('link', { name: 'Comercios' });
    within(footer).getByRole('link', { name: 'Platos' });
    within(footer).getByRole('link', { name: 'Asistente de IA' });
    within(footer).getByRole('link', { name: 'Ingresar' });
    within(footer).getByRole('link', { name: 'Crear cuenta' });
    within(footer).getByRole('link', { name: privacyContactEmail });
    within(footer).getByText('O instalala como app web');
    within(footer).getByText('App web instalable · PWA');

    within(footer).getByText('© 2026 Cartio. Todos los derechos reservados.');
    within(footer).getByRole('link', { name: 'Términos y privacidad' });
    within(footer).getByRole('link', { name: 'Tus derechos (Ley 25.326)' });
    within(footer).getByRole('link', { name: 'Datos y privacidad' });
  });

  it('los enlaces llevan a los destinos correctos y al email de contacto', () => {
    render(<AppFooter pathname="/perfil" audiences={visitorAudiences} />);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Quiénes somos' }).getAttribute('href')).toBe(
      routes.about,
    );
    expect(
      within(footer).getByRole('link', { name: 'Preguntas frecuentes' }).getAttribute('href'),
    ).toBe(`${routes.about}#preguntas-frecuentes`);
    expect(within(footer).getByRole('link', { name: 'Cómo funciona' }).getAttribute('href')).toBe(
      '/#como-funciona',
    );
    expect(
      within(footer).getByRole('link', { name: 'Sumá tu comercio' }).getAttribute('href'),
    ).toBe(routes.merchantOnboarding);
    expect(within(footer).getByRole('link', { name: 'Comercios' }).getAttribute('href')).toBe(
      routes.home,
    );
    expect(within(footer).getByRole('link', { name: 'Platos' }).getAttribute('href')).toBe(
      '/?mode=platos#explorar',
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
      within(footer).getByRole('link', { name: privacyContactEmail }).getAttribute('href'),
    ).toBe(`mailto:${privacyContactEmail}`);
    expect(
      within(footer).getByRole('link', { name: 'Términos y privacidad' }).getAttribute('href'),
    ).toBe(routes.terms);
    expect(
      within(footer).getByRole('link', { name: 'Tus derechos (Ley 25.326)' }).getAttribute('href'),
    ).toBe(`${routes.terms}#derechos`);
    expect(
      within(footer).getByRole('link', { name: 'Datos y privacidad' }).getAttribute('href'),
    ).toBe(`${routes.terms}#datos`);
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
    expect(screen.getByRole('link', { name: 'Quiénes somos' }).getAttribute('aria-current')).toBe(
      'page',
    );

    rerender(<AppFooter pathname="/perfil" audiences={visitorAudiences} />);
    expect(
      screen.getByRole('link', { name: 'Términos y privacidad' }).hasAttribute('aria-current'),
    ).toBe(false);
    expect(screen.getByRole('link', { name: 'Quiénes somos' }).hasAttribute('aria-current')).toBe(
      false,
    );
  });

  it('los enlaces miden al menos 44 px', () => {
    render(<AppFooter pathname="/" audiences={visitorAudiences} />);

    const footer = screen.getByRole('contentinfo');
    for (const link of within(footer).getAllByRole('link')) {
      expect(
        link.classList.contains('min-h-11') || link.classList.contains('min-h-12'),
        link.getAttribute('aria-label') ?? link.textContent ?? '',
      ).toBe(true);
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

  it('rn27 no ofrece al administrador destinos del cliente incluso con demo activo', () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    render(<AppFooter pathname="/" audiences={['admin']} />);

    expect(screen.getByRole('link', { name: 'Comercios' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Quiénes somos' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Términos y privacidad' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Asistente de IA' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Sumá tu comercio' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Cómo funciona' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Ingresar' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).toBeNull();
  });
});
