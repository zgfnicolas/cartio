import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { LocationPermissionDialog } from './location-permission-dialog';

describe('LocationPermissionDialog', { timeout: 15_000 }, () => {
  it('muestra la explicación de privacidad y pasa axe cuando está abierto', async () => {
    render(<LocationPermissionDialog open onOpenChange={vi.fn()} onConfirm={vi.fn()} />);

    screen.getByRole('heading', { name: 'Usar tu ubicación aproximada' });
    screen.getByText(/redondea a unos 100 metros, no se guarda ni aparece en la URL/i);
    screen.getByRole('button', { name: 'Ahora no' });
    screen.getByRole('button', { name: 'Activar ubicación' });

    await expectNoAxeViolations(document.body);
  });

  it('cierra sin confirmar al tocar "Ahora no"', async () => {
    const user = userEvent.setup({ delay: null });
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn();

    render(<LocationPermissionDialog open onOpenChange={onOpenChange} onConfirm={onConfirm} />);

    await user.click(screen.getByRole('button', { name: 'Ahora no' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('cierra y confirma al tocar "Activar ubicación"', async () => {
    const user = userEvent.setup({ delay: null });
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn();

    render(<LocationPermissionDialog open onOpenChange={onOpenChange} onConfirm={onConfirm} />);

    await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
