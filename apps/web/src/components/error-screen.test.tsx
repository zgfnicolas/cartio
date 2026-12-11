import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { ErrorScreen } from './error-screen';

describe('ErrorScreen', () => {
  it('dice que algo salió mal, sin detalles técnicos, y es accesible', async () => {
    const { container } = render(<ErrorScreen onRetry={vi.fn()} />);

    screen.getByRole('heading', { level: 1, name: 'Algo salió mal' });
    screen.getByText('No pudimos mostrar esta página. Probá de nuevo en un momento.');
    expect(document.title).toBe('Algo salió mal · Cartio');
    await expectNoAxeViolations(container);
  });

  it('"Reintentar" llama a onRetry', async () => {
    const onRetry = vi.fn();
    render(<ErrorScreen onRetry={onRetry} />);

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });
});
