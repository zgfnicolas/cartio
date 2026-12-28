import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';

import { expectNoAxeViolations } from '../../test/axe';
import AboutPage from './page';

describe('AboutPage (/quienes-somos)', () => {
  it('muestra contenido, ancla de preguntas frecuentes desplegables, enlaces y pasa axe', async () => {
    const user = userEvent.setup();
    const { container } = render(<AboutPage />);

    screen.getByRole('heading', { level: 1, name: 'Quiénes somos' });
    const faqHeading = screen.getByRole('heading', { level: 2, name: 'Preguntas frecuentes' });
    expect(faqHeading.closest('#preguntas-frecuentes')).not.toBeNull();

    const firstQuestion = screen.getByText('¿Necesito instalar una aplicación para juntar sellos?');
    const details = firstQuestion.closest('details');
    expect(details?.open).toBe(false);
    await user.click(firstQuestion);
    expect(details?.open).toBe(true);
    within(details!).getByText(/funciona directo desde el navegador/i);

    expect(screen.getByRole('link', { name: privacyContactEmail }).getAttribute('href')).toBe(
      `mailto:${privacyContactEmail}`,
    );
    expect(screen.getByRole('link', { name: 'Sumá tu comercio' }).getAttribute('href')).toBe(
      routes.merchantOnboarding,
    );

    await expectNoAxeViolations(container);
  });
});
