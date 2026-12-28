import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { countActiveMenuItemFilters, MenuItemFiltersBar } from './menu-item-filters-bar';
import { formatMenuItemMaxPrice } from './menu-item-filters-sheet';

describe('MenuItemFiltersBar y MenuItemFiltersSheet', () => {
  it('calcula countActiveMenuItemFilters y formatea precios máximos', () => {
    expect(countActiveMenuItemFilters({ sort: 'score' })).toBe(0);
    expect(
      countActiveMenuItemFilters({
        sort: 'price_asc',
        merchantType: 'cafe',
        openNow: true,
        maxPriceCents: 1_000_000,
        tag: 'vegan',
      }),
    ).toBe(5);
    expect(formatMenuItemMaxPrice(1_000_000)).toBe('Hasta $10.000');
    expect(formatMenuItemMaxPrice(1_250_000)).toBe('Hasta $ 12.500');
  });

  it('filtra por búsqueda, aplica el borrador recién al tocar "Ver platos", preserva q al limpiar y pasa axe', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { container, rerender } = render(
      <MenuItemFiltersBar filters={{ sort: 'score', q: 'chipa' }} onChange={onChange} />,
    );

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filtros de platos' });
    await expectNoAxeViolations(document.body);

    await user.click(within(sheet).getByRole('button', { name: 'Menor precio' }));
    await user.click(within(sheet).getByRole('button', { name: 'Hasta $10.000' }));
    await user.click(within(sheet).getByRole('button', { name: 'Vegano' }));
    expect(onChange).not.toHaveBeenCalled();

    await user.click(within(sheet).getByRole('button', { name: 'Ver platos' }));
    expect(onChange).toHaveBeenCalledWith({
      q: 'chipa',
      sort: 'price_asc',
      maxPriceCents: 1_000_000,
      tag: 'vegan',
    });

    // Con filtros activos: muestra RemovableChips para orden y precio máximo.
    rerender(
      <MenuItemFiltersBar
        filters={{ q: 'chipa', sort: 'price_asc', maxPriceCents: 1_000_000 }}
        onChange={onChange}
      />,
    );
    screen.getByRole('button', { name: 'Filtros · 2' });
    await user.click(screen.getByRole('button', { name: 'Quitar filtro: Menor precio' }));
    expect(onChange).toHaveBeenLastCalledWith({
      q: 'chipa',
      sort: 'score',
      maxPriceCents: 1_000_000,
    });

    await user.click(screen.getByRole('button', { name: 'Filtros · 2' }));
    const sheet2 = await screen.findByRole('dialog', { name: 'Filtros de platos' });
    await user.click(within(sheet2).getByRole('button', { name: 'Limpiar' }));
    await user.click(within(sheet2).getByRole('button', { name: 'Ver platos' }));
    expect(onChange).toHaveBeenLastCalledWith({ q: 'chipa', sort: 'score' });

    await expectNoAxeViolations(container);
  });
});
