import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { MerchantFiltersBar } from './merchant-filters-bar';

const screenTimeout = { timeout: 15_000 };

describe('MerchantFiltersBar y MerchantFiltersDialog', screenTimeout, () => {
  it('rn14 activa chips rápidos, audita el diálogo abierto con axe y aplica filtros avanzados', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();

    render(<MerchantFiltersBar filters={{}} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Abierto ahora' }));
    expect(onChange).toHaveBeenLastCalledWith({ openNow: true });

    await user.click(screen.getByRole('button', { name: 'Cafetería' }));
    expect(onChange).toHaveBeenLastCalledWith({ type: 'cafe' });

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    await expectNoAxeViolations(document.body);

    await user.click(screen.getByRole('button', { name: 'Rango de precio: 2 de 4' }));
    await user.click(screen.getByRole('button', { name: '4+' }));
    await user.click(screen.getByRole('button', { name: 'Sin TACC' }));
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));

    expect(onChange).toHaveBeenLastCalledWith({
      minScore: 4,
      priceRange: [2],
      tags: ['gluten_free'],
    });
  });

  it('desactiva chips activos, limpia dentro del diálogo y resincroniza al reabrir tras cancelar', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();

    render(
      <MerchantFiltersBar
        filters={{ type: 'cafe', openNow: true, minScore: 4, tags: ['vegan'] }}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Abierto ahora' }));
    expect(onChange).toHaveBeenLastCalledWith({ type: 'cafe', minScore: 4, tags: ['vegan'] });

    await user.click(screen.getByRole('button', { name: 'Cafetería' }));
    expect(onChange).toHaveBeenLastCalledWith({ openNow: true, minScore: 4, tags: ['vegan'] });

    // Abre, toca "Limpiar" pero cancela con Cerrar: al reabrir debe seguir con los filtros reales.
    await user.click(screen.getByRole('button', { name: 'Filtros (2)' }));
    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));

    await user.click(screen.getByRole('button', { name: 'Filtros (2)' }));
    expect(screen.getByRole('button', { name: '4+' }).getAttribute('aria-pressed')).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onChange).toHaveBeenLastCalledWith({ type: 'cafe', openNow: true });

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(onChange).toHaveBeenLastCalledWith({});
  });
});
