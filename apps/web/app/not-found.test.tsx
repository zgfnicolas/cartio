import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../test/axe';
import NotFound, { metadata } from './not-found';

describe('404', () => {
  it('dice en español que la página no existe y ofrece volver al inicio', async () => {
    const { container } = render(<NotFound />);

    screen.getByRole('heading', { level: 1, name: 'No encontramos esta página' });
    expect(screen.getByRole('link', { name: 'Volver al inicio' }).getAttribute('href')).toBe('/');
    expect(metadata.title).toBe('Página no encontrada · Cartio');
    await expectNoAxeViolations(container);
  });
});
