import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { expectNoAxeViolations } from '../../../test/axe';
import { AppFooter } from './app-footer';

describe('AppFooter', () => {
  it('muestra el logo, los términos, el contacto y la aclaración del bootcamp', () => {
    render(<AppFooter pathname="/" />);

    const footer = screen.getByRole('contentinfo');
    within(footer).getByRole('link', { name: 'Cartio, inicio' });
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
});
