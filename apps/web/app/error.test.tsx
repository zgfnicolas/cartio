import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../test/axe';
import ErrorPage from './error';

const technicalMessage = 'Cannot read properties of undefined (reading "secreto")';

describe('error de una página', () => {
  it('muestra la pantalla de Cartio sin el mensaje técnico', async () => {
    const { container } = render(<ErrorPage error={new Error(technicalMessage)} retry={vi.fn()} />);

    screen.getByRole('heading', { level: 1, name: 'Algo salió mal' });
    expect(screen.queryByText(technicalMessage, { exact: false })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('"Reintentar" llama a retry de Next', async () => {
    const retry = vi.fn();
    render(<ErrorPage error={new Error(technicalMessage)} retry={retry} />);

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(retry).toHaveBeenCalledOnce();
  });
});
