import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { MerchantFiltersBar } from './merchant-filters-bar';

const screenTimeout = { timeout: 15_000 };

afterEach(() => {
  vi.useRealTimers();
});

describe('MerchantFiltersBar y MerchantFiltersSheet', screenTimeout, () => {
  it('busca con debounce de 200 ms, preserva espacios al escribir, ignora Enter con IME, limita a 80 caracteres y cancela si cambia desde afuera', () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const { rerender } = render(<MerchantFiltersBar filters={{}} onChange={onChange} />);

    const input = screen.getByRole<HTMLInputElement>('searchbox', {
      name: 'Filtrar comercios por nombre o dirección',
    });
    expect(input.maxLength).toBe(80);

    // Escribir con espacio final: el debounce emite recortado, pero el input conserva el espacio.
    fireEvent.change(input, { target: { value: 'parrilla ' } });
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(199);
    });
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith({ q: 'parrilla' });

    rerender(<MerchantFiltersBar filters={{ q: 'parrilla' }} onChange={onChange} />);
    expect(input.value).toBe('parrilla ');

    // Enter con composición IME no debe confirmar antes de tiempo.
    fireEvent.change(input, { target: { value: 'helado' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(onChange).toHaveBeenCalledTimes(1);

    // Cambio externo (ej. "Limpiar filtros") cancela el debounce pendiente y limpia el input.
    rerender(<MerchantFiltersBar filters={{}} onChange={onChange} />);
    expect(input.value).toBe('');
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('busca comercios por texto con Enter y limpieza inmediata, conservando q al aplicar la hoja', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();
    const { container, rerender } = render(<MerchantFiltersBar filters={{}} onChange={onChange} />);

    const input = screen.getByRole('searchbox', {
      name: 'Filtrar comercios por nombre o dirección',
    });
    await user.type(input, '  parrilla{Enter}');
    expect(onChange).toHaveBeenLastCalledWith({ q: 'parrilla' });

    rerender(<MerchantFiltersBar filters={{ q: 'parrilla' }} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filtros' });
    await user.click(within(sheet).getByRole('button', { name: 'Abierto ahora' }));
    await user.click(within(sheet).getByRole('button', { name: 'Ver comercios' }));
    expect(onChange).toHaveBeenLastCalledWith({ q: 'parrilla', openNow: true });

    await user.clear(input);
    expect(onChange).toHaveBeenLastCalledWith({});
    await expectNoAxeViolations(container);
  });

  it('los chips rápidos cambian el filtro al toque y muestran la cruz cuando están elegidos', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();
    const { rerender } = render(<MerchantFiltersBar filters={{}} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Abierto ahora' }));
    expect(onChange).toHaveBeenLastCalledWith({ openNow: true });
    await user.click(screen.getByRole('button', { name: 'Cafetería' }));
    expect(onChange).toHaveBeenLastCalledWith({ type: 'cafe' });

    rerender(<MerchantFiltersBar filters={{ type: 'cafe' }} onChange={onChange} />);
    const chip = screen.getByRole('button', { name: 'Cafetería', pressed: true });
    expect(chip.querySelector('svg.lucide-x')?.getAttribute('aria-hidden')).toBe('true');
    // Cada chip de tipo lleva el ícono del mapa MERCHANT_TYPE_ICONS, decorativo.
    expect(chip.querySelector('svg.lucide-coffee')?.getAttribute('aria-hidden')).toBe('true');
    const heladeria = screen.getByRole('button', { name: 'Heladería', pressed: false });
    expect(heladeria).toBeTruthy();
    expect(heladeria.querySelector('svg.lucide-ice-cream-cone')).not.toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Restaurante' })
        .querySelector('svg.lucide-utensils-crossed'),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Comida rápida' }).querySelector('svg.lucide-hamburger'),
    ).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'Panadería' }).querySelector('svg.lucide-croissant'),
    ).not.toBeNull();

    rerender(<MerchantFiltersBar filters={{ type: 'bakery' }} onChange={onChange} />);
    const typeNames = screen
      .getAllByRole('button')
      .map((button) => button.textContent)
      .filter((name) => ['Restaurante', 'Panadería'].includes(name ?? ''));
    expect(typeNames).toEqual(['Panadería', 'Restaurante']);
  });

  it('"Filtros · N" cuenta un filtro por chip y los de la hoja se quitan desde la fila', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();
    const filters = {
      type: 'ice_cream_shop',
      minScore: 4.5,
      priceRange: [1, 2],
      tags: ['gluten_free'],
    } as const;
    const { container } = render(<MerchantFiltersBar filters={filters} onChange={onChange} />);

    screen.getByRole('button', { name: 'Filtros · 5' });

    await user.click(screen.getByRole('button', { name: 'Quitar filtro: Puntuación 4,5 o más' }));
    expect(onChange).toHaveBeenLastCalledWith({
      type: 'ice_cream_shop',
      priceRange: [1, 2],
      tags: ['gluten_free'],
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Quitar filtro: Rango de precio: hasta $8.000 por persona',
      }),
    );
    expect(onChange).toHaveBeenLastCalledWith({
      type: 'ice_cream_shop',
      minScore: 4.5,
      priceRange: [2],
      tags: ['gluten_free'],
    });

    await user.click(screen.getByRole('button', { name: 'Quitar filtro: Sin TACC' }));
    expect(onChange).toHaveBeenLastCalledWith({
      type: 'ice_cream_shop',
      minScore: 4.5,
      priceRange: [1, 2],
    });
    await expectNoAxeViolations(container);
  });

  it('rn14 la hoja junta todos los filtros, pasa axe y los aplica recién con "Ver comercios"', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();
    render(<MerchantFiltersBar filters={{}} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filtros' });
    await expectNoAxeViolations(document.body);
    for (const legend of [
      'Ordenar',
      'Tipo',
      'Cuándo',
      'Puntuación mínima',
      'Rango de precio',
      'Etiquetas de producto',
    ]) {
      within(sheet).getByRole('group', { name: legend });
    }
    within(sheet).getByText('Deja afuera a los comercios "Nuevo" (menos de 3 reseñas).');

    // Los chips de precio muestran el gasto por persona sin signos "$" repetidos.
    within(sheet).getByText('Gasto por persona.');
    within(sheet).getByRole('button', { name: 'Hasta $8.000' });
    within(sheet).getByRole('button', { name: 'Hasta $25.000' });
    within(sheet).getByRole('button', { name: 'Más de $25.000' });

    // Los chips de tipo de la hoja llevan el mismo ícono decorativo que los de la barra.
    expect(
      within(sheet)
        .getByRole('button', { name: 'Heladería' })
        .querySelector('svg.lucide-ice-cream-cone'),
    ).not.toBeNull();

    await user.click(within(sheet).getByRole('button', { name: 'Heladería' }));
    await user.click(within(sheet).getByRole('button', { name: 'Abierto ahora' }));
    await user.click(within(sheet).getByRole('button', { name: '4 o más' }));
    await user.click(within(sheet).getByRole('button', { name: 'Hasta $15.000' }));
    await user.click(within(sheet).getByRole('button', { name: 'Sin TACC' }));
    expect(onChange).not.toHaveBeenCalled();

    await user.click(within(sheet).getByRole('button', { name: 'Ver comercios' }));
    expect(onChange).toHaveBeenLastCalledWith({
      type: 'ice_cream_shop',
      openNow: true,
      minScore: 4,
      priceRange: [2],
      tags: ['gluten_free'],
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('"Cancelar" descarta el borrador y "Limpiar" deja todo en blanco', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();
    render(
      <MerchantFiltersBar
        filters={{ type: 'cafe', openNow: true, minScore: 4, tags: ['vegan'] }}
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Filtros · 4' }));
    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Filtros · 4' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filtros' });
    expect(
      within(sheet).getByRole('button', { name: '4 o más' }).getAttribute('aria-pressed'),
    ).toBe('true');

    await user.click(within(sheet).getByRole('button', { name: 'Limpiar' }));
    await user.click(within(sheet).getByRole('button', { name: 'Ver comercios' }));
    expect(onChange).toHaveBeenLastCalledWith({});
  });

  it('"Ordenar" ofrece "Cerca tuyo" solo si hay ubicación y lo pide al confirmar', async () => {
    const user = userEvent.setup({ delay: null });
    const onToggle = vi.fn();
    const { rerender } = render(
      <MerchantFiltersBar filters={{}} onChange={vi.fn()} nearby={{ status: 'hidden' }} />,
    );

    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    let sheet = await screen.findByRole('dialog', { name: 'Filtros' });
    expect(within(sheet).queryByRole('button', { name: 'Cerca tuyo' })).toBeNull();
    await user.click(within(sheet).getByRole('button', { name: 'Cancelar' }));

    rerender(
      <MerchantFiltersBar filters={{}} onChange={vi.fn()} nearby={{ status: 'idle', onToggle }} />,
    );
    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    sheet = await screen.findByRole('dialog', { name: 'Filtros' });
    within(sheet).getByText('"Cerca tuyo" pide tu ubicación. No la guardamos.');
    await user.click(within(sheet).getByRole('button', { name: 'Cerca tuyo' }));
    expect(onToggle).not.toHaveBeenCalled();
    await user.click(within(sheet).getByRole('button', { name: 'Ver comercios' }));
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <MerchantFiltersBar
        filters={{}}
        onChange={vi.fn()}
        nearby={{ status: 'active', onToggle }}
      />,
    );
    screen.getByRole('button', { name: 'Filtros · 1' });
    await user.click(screen.getByRole('button', { name: 'Filtros · 1' }));
    sheet = await screen.findByRole('dialog', { name: 'Filtros' });
    expect(
      within(sheet).getByRole('button', { name: 'Cerca tuyo' }).getAttribute('aria-pressed'),
    ).toBe('true');
    await user.click(within(sheet).getByRole('button', { name: 'Mejor puntuados' }));
    await user.click(within(sheet).getByRole('button', { name: 'Ver comercios' }));
    expect(onToggle).toHaveBeenCalledTimes(2);
  });

  it('oculta o muestra el chip "Cerca tuyo" según su estado y pasa axe', async () => {
    const user = userEvent.setup({ delay: null });
    const onToggle = vi.fn();
    const onCancel = vi.fn();

    const { container, rerender } = render(<MerchantFiltersBar filters={{}} onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Cerca tuyo' })).toBeNull();

    rerender(<MerchantFiltersBar filters={{}} onChange={vi.fn()} nearby={{ status: 'hidden' }} />);
    expect(screen.queryByRole('button', { name: 'Cerca tuyo' })).toBeNull();

    rerender(
      <MerchantFiltersBar filters={{}} onChange={vi.fn()} nearby={{ status: 'idle', onToggle }} />,
    );
    const idleButton = screen.getByRole('button', { name: 'Cerca tuyo' });
    expect(idleButton.getAttribute('aria-pressed')).toBe('false');
    await user.click(idleButton);
    expect(onToggle).toHaveBeenCalledTimes(1);
    await expectNoAxeViolations(container);

    rerender(
      <MerchantFiltersBar
        filters={{}}
        onChange={vi.fn()}
        nearby={{ status: 'locating', onCancel }}
      />,
    );
    const locatingButton = screen.getByRole('button', { name: 'Ubicando…' });
    expect(locatingButton.getAttribute('aria-busy')).toBe('true');
    await user.click(locatingButton);
    expect(onCancel).toHaveBeenCalledTimes(1);

    rerender(
      <MerchantFiltersBar
        filters={{}}
        onChange={vi.fn()}
        nearby={{ status: 'active', onToggle }}
      />,
    );
    const activeButton = screen.getByRole('button', { name: 'Cerca tuyo' });
    expect(activeButton.getAttribute('aria-pressed')).toBe('true');
    await user.click(activeButton);
    expect(onToggle).toHaveBeenCalledTimes(2);
    await expectNoAxeViolations(container);
  });
});
