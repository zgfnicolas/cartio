import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { VisitConfirmedView } from './visit-confirmed-view';

const visit = {
  visitId: '00000000-0000-4000-8000-000000000001',
  createdAt: '2026-12-12T15:00:00.000Z',
  businessDate: '2026-12-12',
  voided: false,
  merchant: { id: '00000000-0000-4000-8000-000000000010', name: 'Cafetería Andén' },
};

describe('VisitConfirmedView', () => {
  it('rn01 anuncia la visita confirmada, nombra el comercio y lleva a Mis sellos', async () => {
    const { container } = render(<VisitConfirmedView visit={visit} />);

    expect(screen.getByRole('status').textContent).toBe('Visita confirmada');
    screen.getByRole('heading', { level: 1, name: 'Sumaste un sello' });
    expect(container.textContent).toContain('Tu visita en Cafetería Andén ya cuenta.');
    expect(screen.getByRole('link', { name: 'Seguir' }).getAttribute('href')).toBe('/mis-sellos');
    await expectNoAxeViolations(container);
  });
});
