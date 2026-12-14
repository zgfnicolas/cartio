import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Badge } from './badge';

function classesOf(element: HTMLElement): string[] {
  return [...element.classList];
}

describe('Badge', () => {
  it.each([
    ['default', ['bg-paper', 'text-ink']],
    ['tag', ['bg-sunken', 'text-ink']],
    ['open', ['bg-paper', 'text-ink']],
    ['closed', ['bg-paper', 'text-ink-muted']],
    ['reward', ['bg-lime', 'text-ink']],
  ] as const)('la variante %s pone sus colores', (variant, expected) => {
    render(<Badge variant={variant}>Estado</Badge>);
    expect(classesOf(screen.getByText('Estado'))).toEqual(expect.arrayContaining([...expected]));
  });

  it('lleva borde de tinta, radio chico y texto caption en todas las variantes', () => {
    render(<Badge>Parrilla</Badge>);
    expect(classesOf(screen.getByText('Parrilla'))).toEqual(
      expect.arrayContaining(['border-2', 'border-ink', 'rounded-sm', 'text-xs', 'font-medium']),
    );
  });

  it('es la variante default si no se pide otra', () => {
    render(<Badge>Parrilla</Badge>);
    expect(classesOf(screen.getByText('Parrilla'))).toContain('bg-paper');
  });

  it('lime es solo de la variante reward', () => {
    render(
      <>
        <Badge variant="default">Uno</Badge>
        <Badge variant="tag">Dos</Badge>
        <Badge variant="open">Tres</Badge>
        <Badge variant="closed">Cuatro</Badge>
        <Badge variant="reward">Cinco</Badge>
      </>,
    );
    const withLime = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].filter((text) =>
      classesOf(screen.getByText(text)).includes('bg-lime'),
    );
    expect(withLime).toEqual(['Cinco']);
  });

  it('open tiene el punto success decorativo y el texto visible', () => {
    render(<Badge variant="open">Abierto</Badge>);
    const badge = screen.getByText('Abierto');
    const dot = badge.querySelector('span');
    expect(dot).not.toBeNull();
    expect(dot?.getAttribute('aria-hidden')).toBe('true');
    expect(dot?.classList.contains('bg-success')).toBe(true);
    expect(badge.textContent).toBe('Abierto');
  });

  it('closed lleva el candado decorativo y el texto visible', () => {
    render(<Badge variant="closed">Cerrado</Badge>);
    const badge = screen.getByText('Cerrado');
    const lock = badge.querySelector('svg.lucide-lock');
    expect(lock).not.toBeNull();
    expect(lock?.getAttribute('aria-hidden')).toBe('true');
    expect(badge.textContent).toBe('Cerrado');
  });

  it.each(['default', 'tag', 'reward'] as const)('%s no lleva punto ni ícono', (variant) => {
    render(<Badge variant={variant}>Texto</Badge>);
    expect(screen.getByText('Texto').querySelector('span')).toBeNull();
    expect(screen.getByText('Texto').querySelector('svg')).toBeNull();
  });

  it('closed no lleva el punto success', () => {
    render(<Badge variant="closed">Cerrado</Badge>);
    expect(screen.getByText('Cerrado').querySelector('span')).toBeNull();
  });

  it('no tiene violaciones de axe en ninguna variante', async () => {
    const { container } = render(
      <ul>
        <li>
          <Badge>Parrilla</Badge>
        </li>
        <li>
          <Badge variant="tag">SIN TACC</Badge>
        </li>
        <li>
          <Badge variant="open">Abierto</Badge>
        </li>
        <li>
          <Badge variant="closed">Cerrado</Badge>
        </li>
        <li>
          <Badge variant="reward">Recompensa lista</Badge>
        </li>
      </ul>,
    );
    await expectNoAxeViolations(container);
  });
});
