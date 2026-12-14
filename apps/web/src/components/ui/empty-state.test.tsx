import { render, screen } from '@testing-library/react';
import { Heart } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { Button } from './button';
import { EmptyState } from './empty-state';

describe('EmptyState', () => {
  it('muestra el título como h2, el texto y la acción', () => {
    render(
      <EmptyState
        icon="0"
        title="No encontramos comercios con esos filtros"
        action={<Button>Limpiar filtros</Button>}
      >
        Probá sacar algún filtro.
      </EmptyState>,
    );

    expect(
      screen.getByRole('heading', { level: 2, name: 'No encontramos comercios con esos filtros' }),
    ).toBeTruthy();
    expect(screen.getByText('Probá sacar algún filtro.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeTruthy();
  });

  it('acepta otro nivel de título', () => {
    render(<EmptyState title="Todavía no hay reseñas" titleAs="h3" />);
    expect(screen.getByRole('heading', { level: 3, name: 'Todavía no hay reseñas' })).toBeTruthy();
  });

  it('el círculo es decorativo y punteado', () => {
    const { container } = render(<EmptyState icon={<Heart />} title="Sin favoritos" />);
    const circle = container.querySelector('[aria-hidden="true"]');
    expect(circle?.classList).toContain('border-dashed');
    expect(circle?.classList).toContain('rounded-full');
  });

  it('no es una tarjeta: sin sombra ni fondo propio', () => {
    const { container } = render(<EmptyState title="Vacío" />);
    const root = container.firstElementChild as HTMLElement;
    expect([...root.classList].some((name) => name.startsWith('shadow'))).toBe(false);
    expect([...root.classList].some((name) => name.startsWith('bg-'))).toBe(false);
  });

  it('sin texto ni acción no deja nodos vacíos', () => {
    const { container } = render(<EmptyState title="Vacío" />);
    expect(container.firstElementChild?.children).toHaveLength(1);
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = render(
      <main>
        <h1>Comercios</h1>
        <EmptyState icon="0" title="Sin resultados" action={<Button>Limpiar filtros</Button>}>
          Probá con otros filtros.
        </EmptyState>
      </main>,
    );
    await expectNoAxeViolations(container);
  });
});
