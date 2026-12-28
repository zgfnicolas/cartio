import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { KineticMarquee } from './kinetic-marquee';

describe('KineticMarquee', () => {
  it('pausa y reanuda la cinta con un botón accesible sin aria-pressed (WCAG 2.2.2)', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <KineticMarquee items={['Menús reales', 'Sellos QR', 'Reseñas verificadas']} />,
    );

    const track = container.querySelector('.cartio-marquee-track');
    expect(track?.getAttribute('data-paused')).toBe('false');

    const pauseBtn = screen.getByRole('button', { name: 'Pausar' });
    expect(pauseBtn.hasAttribute('aria-pressed')).toBe(false);

    await user.click(pauseBtn);
    expect(track?.getAttribute('data-paused')).toBe('true');

    const resumeBtn = screen.getByRole('button', { name: 'Reanudar' });
    expect(resumeBtn.hasAttribute('aria-pressed')).toBe(false);

    await expectNoAxeViolations(container);
  });
});
