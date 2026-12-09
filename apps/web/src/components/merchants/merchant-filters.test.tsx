import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { MerchantFiltersBar } from './merchant-filters-bar';

describe('MerchantFiltersBar y MerchantFiltersDialog', () => {
  it('activa y desactiva chips rápidos y aplica filtros avanzados desde el diálogo', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { container } = render(<MerchantFiltersBar filters={{}} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Abierto ahora' }));
    expect(onChange).toHaveBeenLastCalledWith({ openNow: true });

    await user.click(screen.getByRole('button', { name: 'Cafetería' }));
    expect(onChange).toHaveBeenLastCalledWith({ type: 'cafe' });

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    await user.click(screen.getByRole('button', { name: 'Rango de precio: 2 de 4' }));
    await user.click(screen.getByRole('button', { name: '4+' }));
    await user.click(screen.getByRole('button', { name: 'Sin TACC' }));
    await user.click(screen.getByRole('button', { name: 'Aplicar' }));

    expect(onChange).toHaveBeenLastCalledWith({
      minScore: 4,
      priceRange: [2],
      tags: ['gluten_free'],
    });

    await expectNoAxeViolations(container);
  });

  it('muestra el contador de filtros avanzados y permite limpiar todo', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <MerchantFiltersBar
        filters={{ type: 'cafe', minScore: 4, tags: ['vegan'] }}
        onChange={onChange}
      />,
    );

    screen.getByRole('button', { name: 'Filtros (2)' });
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(onChange).toHaveBeenCalledWith({});
  });
});
