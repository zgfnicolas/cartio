import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Skeleton } from './skeleton';

describe('Skeleton', () => {
  it('es decorativo: aria-hidden', () => {
    render(<Skeleton data-testid="skeleton" />);
    expect(screen.getByTestId('skeleton').getAttribute('aria-hidden')).toBe('true');
  });

  it('pulsa solo si el usuario no pidió reducir el movimiento', () => {
    render(<Skeleton data-testid="skeleton" />);
    const classes = [...screen.getByTestId('skeleton').classList];
    expect(classes).toContain('motion-safe:animate-pulse');
    expect(classes).not.toContain('animate-pulse');
  });

  it('usa el tono sunken y el radio medio por defecto', () => {
    render(<Skeleton data-testid="skeleton" />);
    expect([...screen.getByTestId('skeleton').classList]).toEqual(
      expect.arrayContaining(['bg-sunken', 'rounded-md']),
    );
  });

  it('toma el radio y el tamaño del elemento que reemplaza', () => {
    render(<Skeleton data-testid="skeleton" className="size-12 rounded-full" />);
    const classes = [...screen.getByTestId('skeleton').classList];
    expect(classes).toEqual(expect.arrayContaining(['size-12', 'rounded-full', 'bg-sunken']));
    expect(classes).not.toContain('rounded-md');
  });

  it('dentro de un contenedor aria-busy con texto oculto no tiene violaciones de axe', async () => {
    const { container } = render(
      <div aria-busy="true">
        <span className="sr-only">Cargando…</span>
        <Skeleton className="h-6 w-40" />
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});
