import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { VisitConfirmedView } from './visit-confirmed-view';

describe('VisitConfirmedView', () => {
  it('rn01 muestra la visita confirmada con su detalle, lleva el foco al título y ofrece seguir', async () => {
    const { container } = render(
      <VisitConfirmedView
        detail="Tu visita en Cafetería Andén ya cuenta."
        continueHref="/mis-sellos"
      />,
    );

    screen.getByText('Visita confirmada');
    const title = screen.getByRole('heading', { level: 1, name: 'Sumaste un sello' });
    expect(document.activeElement).toBe(title);
    screen.getByText('Tu visita en Cafetería Andén ya cuenta.');
    expect(screen.getByRole('link', { name: 'Seguir' }).getAttribute('href')).toBe('/mis-sellos');
    await expectNoAxeViolations(container);
  });
});
