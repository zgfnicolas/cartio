import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Chip, chipVariants, RemovableChip } from './chip';

describe('Chip', () => {
  it('anuncia si está elegido con aria-pressed', () => {
    render(
      <>
        <Chip selected>Cafetería</Chip>
        <Chip selected={false}>Heladería</Chip>
      </>,
    );
    expect(
      screen.getByRole('button', { name: 'Cafetería', pressed: true }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByRole('button', { name: 'Heladería', pressed: false })).toBeTruthy();
  });

  it('elegido va en blue-soft y sin elegir en paper', () => {
    render(
      <>
        <Chip selected>Sí</Chip>
        <Chip selected={false}>No</Chip>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Sí' }).classList).toContain('bg-blue-soft');
    expect(screen.getByRole('button', { name: 'No' }).classList).toContain('bg-paper');
  });

  it('es una pieza redonda con borde de tinta y sombra chica', () => {
    render(<Chip selected={false}>Abierto ahora</Chip>);
    expect([...screen.getByRole('button').classList]).toEqual(
      expect.arrayContaining(['rounded-full', 'border-2', 'border-ink', 'shadow-sm', 'min-h-11']),
    );
  });

  it('es type="button" para no enviar formularios', () => {
    render(<Chip selected={false}>Vegano</Chip>);
    expect(screen.getByRole('button').getAttribute('type')).toBe('button');
  });

  it('llama a onClick al tocarlo', async () => {
    const onClick = vi.fn();
    render(
      <Chip selected={false} onClick={onClick}>
        Vegano
      </Chip>,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Vegano' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('chipVariants le da el mismo aspecto a un enlace', () => {
    render(
      <a href="#cafe" className={chipVariants()}>
        Café
      </a>,
    );
    expect(screen.getByRole('link', { name: 'Café' }).classList).toContain('rounded-full');
  });
});

describe('RemovableChip', () => {
  it('se lee con el verbo y el nombre del filtro', () => {
    render(<RemovableChip>Heladería</RemovableChip>);
    expect(screen.getByRole('button', { name: 'Quitar filtro: Heladería' })).toBeTruthy();
  });

  it('acepta otro verbo', () => {
    render(<RemovableChip removeLabel="Sacar">Heladería</RemovableChip>);
    expect(screen.getByRole('button', { name: 'Sacar: Heladería' })).toBeTruthy();
  });

  it('va en blue-soft, con la cruz decorativa', () => {
    render(<RemovableChip>Heladería</RemovableChip>);
    const chip = screen.getByRole('button');
    expect(chip.classList).toContain('bg-blue-soft');
    expect(chip.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(chip.hasAttribute('aria-pressed')).toBe(false);
  });

  it('llama a onClick al quitarlo', async () => {
    const onClick = vi.fn();
    render(<RemovableChip onClick={onClick}>Heladería</RemovableChip>);
    await userEvent.setup().click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('Chips y accesibilidad', () => {
  it('no tienen violaciones', async () => {
    const { container } = render(
      <div>
        <Chip selected>Cafetería</Chip>
        <Chip selected={false}>Heladería</Chip>
        <RemovableChip>Abierto ahora</RemovableChip>
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});
