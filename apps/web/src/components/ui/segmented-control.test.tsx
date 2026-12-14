import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import {
  SegmentedNav,
  SegmentedNavLink,
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
  SegmentedTabsTrigger,
} from './segmented-control';

function TabsExample({ onValueChange }: { onValueChange?: (value: string) => void }) {
  const [value, setValue] = useState('menu');
  return (
    <SegmentedTabs
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onValueChange?.(next);
      }}
    >
      <SegmentedTabsList aria-label="Secciones del comercio">
        <SegmentedTabsTrigger value="menu">Menú</SegmentedTabsTrigger>
        <SegmentedTabsTrigger value="resenas">Reseñas (38)</SegmentedTabsTrigger>
      </SegmentedTabsList>
      <SegmentedTabsContent value="menu">Medialunas</SegmentedTabsContent>
      <SegmentedTabsContent value="resenas">Muy rico todo</SegmentedTabsContent>
    </SegmentedTabs>
  );
}

describe('SegmentedTabs', () => {
  it('son pestañas: tablist, tab y tabpanel conectados', () => {
    render(<TabsExample />);
    expect(screen.getByRole('tablist', { name: 'Secciones del comercio' })).toBeTruthy();
    const menu = screen.getByRole('tab', { name: 'Menú', selected: true });
    expect(screen.getByRole('tabpanel', { name: 'Menú' }).textContent).toBe('Medialunas');
    expect(menu.getAttribute('aria-controls')).toBe(screen.getByRole('tabpanel').id);
  });

  it('muestra solo la sección elegida', async () => {
    const user = userEvent.setup();
    render(<TabsExample />);
    await user.click(screen.getByRole('tab', { name: 'Reseñas (38)' }));
    expect(screen.getByRole('tabpanel').textContent).toBe('Muy rico todo');
    expect(screen.queryByText('Medialunas')).toBeNull();
  });

  it('se recorre con las flechas y avisa el cambio', async () => {
    const onValueChange = vi.fn();
    const user = userEvent.setup();
    render(<TabsExample onValueChange={onValueChange} />);
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Menú' }));
    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Reseñas (38)' }));
    expect(onValueChange).toHaveBeenLastCalledWith('resenas');
    expect(screen.getByRole('tab', { name: 'Reseñas (38)', selected: true })).toBeTruthy();
  });

  it('la activa va en ink con texto paper y la otra en paper', () => {
    render(<TabsExample />);
    const active = screen.getByRole('tab', { name: 'Menú' });
    expect(active.getAttribute('data-state')).toBe('active');
    expect([...active.classList]).toEqual(
      expect.arrayContaining(['data-[state=active]:bg-ink', 'data-[state=active]:text-paper']),
    );
    expect(screen.getByRole('tab', { name: 'Reseñas (38)' }).getAttribute('data-state')).toBe(
      'inactive',
    );
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = render(<TabsExample />);
    await expectNoAxeViolations(container);
  });
});

function NavExample() {
  return (
    <SegmentedNav aria-label="Cuenta">
      <SegmentedNavLink href="/ingresar" current>
        Iniciar sesión
      </SegmentedNavLink>
      <SegmentedNavLink href="/registrarse" current={false}>
        Crear cuenta
      </SegmentedNavLink>
    </SegmentedNav>
  );
}

describe('SegmentedNav', () => {
  it('son enlaces dentro de un nav, no pestañas', () => {
    render(<NavExample />);
    expect(screen.getByRole('navigation', { name: 'Cuenta' })).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(2);
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('marca la ruta actual con aria-current y en ink', () => {
    render(<NavExample />);
    const current = screen.getByRole('link', { name: 'Iniciar sesión' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(current.classList).toContain('bg-ink');
    const other = screen.getByRole('link', { name: 'Crear cuenta' });
    expect(other.hasAttribute('aria-current')).toBe(false);
    expect(other.classList).toContain('bg-paper');
  });

  it('con asChild usa el enlace que le pasan', () => {
    render(
      <SegmentedNav aria-label="Cuenta">
        <SegmentedNavLink asChild current>
          <a href="/ingresar" data-testid="propio">
            Iniciar sesión
          </a>
        </SegmentedNavLink>
      </SegmentedNav>,
    );
    const link = screen.getByTestId('propio');
    expect(link.getAttribute('aria-current')).toBe('page');
    expect(link.classList).toContain('bg-ink');
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = render(<NavExample />);
    await expectNoAxeViolations(container);
  });
});
