import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { expectNoAxeViolations } from '../../../test/axe';
import { AppFooter } from './app-footer';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('AppFooter', () => {
  it('muestra el logo, los términos, el contacto y la aclaración del bootcamp', () => {
    render(<AppFooter pathname="/" />);

    const footer = screen.getByRole('contentinfo');
    within(footer).getByRole('link', { name: 'Cartio, inicio' });
    within(footer).getByRole('link', { name: 'Sumá tu comercio' });
    within(footer).getByRole('link', { name: 'Términos y privacidad' });
    within(footer).getByText('Contacto:');
    within(footer).getByRole('link', { name: privacyContactEmail });
    within(footer).getByText(
      'Cartio es un proyecto final del Bootcamp 5.0 by Devlights, sin fines comerciales.',
    );
  });

  it('los enlaces llevan a los términos y al email de contacto', () => {
    render(<AppFooter pathname="/" />);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Cartio, inicio' }).getAttribute('href')).toBe(
      routes.home,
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
    const { rerender } = render(<AppFooter pathname={routes.terms} />);

    expect(
      screen.getByRole('link', { name: 'Términos y privacidad' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen.getByRole('link', { name: privacyContactEmail }).hasAttribute('aria-current'),
    ).toBe(false);

    rerender(<AppFooter pathname="/perfil" />);
    expect(
      screen.getByRole('link', { name: 'Términos y privacidad' }).hasAttribute('aria-current'),
    ).toBe(false);
  });

  it('los enlaces miden al menos 44 px', () => {
    render(<AppFooter pathname="/" />);

    const footer = screen.getByRole('contentinfo');
    for (const link of within(footer).getAllByRole('link')) {
      expect(link.classList).toContain('min-h-11');
    }
  });

  it('no tiene violaciones de axe', async () => {
    const { container } = render(<AppFooter pathname="/" />);

    await expectNoAxeViolations(container);
  });

  it('muestra "Probar demo" solo cuando NEXT_PUBLIC_DEMO_MODE está activo (#290)', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    const { rerender, container } = render(<AppFooter pathname="/" />);
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();

    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    rerender(<AppFooter pathname="/" />);

    const demoLink = screen.getByRole('link', { name: 'Probar demo' });
    expect(demoLink.getAttribute('href')).toBe(routes.demo);
    expect(demoLink.hasAttribute('aria-current')).toBe(false);
    expect(demoLink.classList).toContain('min-h-11');
    await expectNoAxeViolations(container);
  });
});
