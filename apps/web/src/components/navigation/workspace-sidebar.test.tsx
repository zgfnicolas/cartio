import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MonitorSmartphone, Sparkles, Store, UserRound } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { WorkspaceSidebar } from './workspace-sidebar';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

const groups = [
  {
    id: 'account',
    ariaLabel: 'Cuenta',
    title: 'Mi cuenta',
    items: [
      { id: 'profile', label: 'Mi perfil', href: '/perfil', icon: UserRound, current: true },
      { id: 'merchants', label: 'Comercios', href: '/', icon: Store, badge: 4 },
    ],
  },
  {
    id: 'security',
    ariaLabel: 'Seguridad',
    title: 'Seguridad',
    items: [
      {
        id: 'sessions',
        label: 'Sesiones',
        href: '/perfil/sesiones',
        icon: MonitorSmartphone,
      },
    ],
  },
] as const;

describe('WorkspaceSidebar', () => {
  it('permite contraer a solo íconos, expandir, persistir en localStorage y no tiene violaciones de axe', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <WorkspaceSidebar
        ariaLabel="Barra lateral de prueba"
        storageKey="test:sidebar-collapsed"
        header={<p>Ana López</p>}
        collapsedHeader={<span aria-label="AL">AL</span>}
        groups={groups}
        body={<p>Datos extra</p>}
        footer={<button type="button">Salir completo</button>}
        collapsedFooter={
          <button type="button" aria-label="Salir">
            S
          </button>
        }
      />,
    );

    const aside = screen.getByRole('complementary', { name: 'Barra lateral de prueba' });
    const collapseButton = within(aside).getByRole('button', { name: 'Contraer barra lateral' });
    expect(aside.getAttribute('data-collapsed')).toBe('false');
    expect(aside.classList).toContain('w-64');
    expect(collapseButton.getAttribute('aria-expanded')).toBe('true');
    within(aside).getByText('Ana López');
    within(aside).getByText('Mi cuenta');
    within(aside).getByText('4');
    within(aside).getByText('Datos extra');
    within(aside).getByRole('button', { name: 'Salir completo' });
    expect(
      within(aside).getByRole('link', { name: 'Mi perfil' }).getAttribute('aria-current'),
    ).toBe('page');
    await expectNoAxeViolations(container);

    await user.click(collapseButton);

    const expandButton = within(aside).getByRole('button', { name: 'Expandir barra lateral' });
    expect(expandButton).toBe(collapseButton);
    expect(document.activeElement).toBe(expandButton);
    const controlsId = expandButton.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId!)).not.toBeNull();
    expect(aside.getAttribute('data-collapsed')).toBe('true');
    expect(aside.classList).toContain('w-18');
    expect(expandButton.getAttribute('aria-expanded')).toBe('false');
    expect(localStorage.getItem('test:sidebar-collapsed')).toBe('true');
    expect(within(aside).queryByText('Ana López')).toBeNull();
    expect(within(aside).queryByText('Mi cuenta')).toBeNull();
    expect(within(aside).queryByText('4')).toBeNull();
    expect(within(aside).queryByText('Datos extra')).toBeNull();
    expect(within(aside).queryByRole('button', { name: 'Salir completo' })).toBeNull();
    within(aside).getByLabelText('AL');
    within(aside).getByRole('button', { name: 'Salir' });

    const profileLink = within(aside).getByRole('link', { name: 'Mi perfil' });
    expect(profileLink.getAttribute('title')).toBe('Mi perfil');
    expect(profileLink.getAttribute('aria-current')).toBe('page');
    await expectNoAxeViolations(container);

    await user.click(expandButton);
    expect(aside.getAttribute('data-collapsed')).toBe('false');
    expect(localStorage.getItem('test:sidebar-collapsed')).toBe('false');
    within(aside).getByText('Ana López');
    within(aside).getByText('Datos extra');
  });

  it('arranca contraído si localStorage ya lo tenía guardado', () => {
    localStorage.setItem('test:sidebar-init', 'true');
    render(
      <WorkspaceSidebar
        ariaLabel="Barra persistida"
        storageKey="test:sidebar-init"
        header={<p>Cabecera</p>}
        groups={groups}
      />,
    );

    const aside = screen.getByRole('complementary', { name: 'Barra persistida' });
    expect(aside.getAttribute('data-collapsed')).toBe('true');
    expect(aside.classList).toContain('w-18');
    expect(within(aside).queryByText('Cabecera')).toBeNull();
    within(aside).getByRole('button', { name: 'Expandir barra lateral' });
  });

  it('mantiene el toggle en memoria cuando localStorage lanza excepción', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const user = userEvent.setup();
    render(
      <WorkspaceSidebar
        ariaLabel="Barra sin storage"
        storageKey="test:sidebar-blocked"
        header={<p>Cabecera</p>}
        groups={groups}
      />,
    );

    const aside = screen.getByRole('complementary', { name: 'Barra sin storage' });
    await user.click(within(aside).getByRole('button', { name: 'Contraer barra lateral' }));
    expect(aside.getAttribute('data-collapsed')).toBe('true');
    await user.click(within(aside).getByRole('button', { name: 'Expandir barra lateral' }));
    expect(aside.getAttribute('data-collapsed')).toBe('false');
  });

  it('soporta width="lg", botones onClick con aria-current y collapsible={false}', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(
      <WorkspaceSidebar
        ariaLabel="Barra ancha fija"
        width="lg"
        collapsible={false}
        storageKey="test:sidebar-fixed"
        groups={[
          {
            id: 'actions',
            ariaLabel: 'Acciones',
            items: [
              {
                id: 'action',
                label: 'Ver destacados',
                icon: Sparkles,
                current: true,
                onClick: onSelect,
              },
            ],
          },
        ]}
      />,
    );

    const aside = screen.getByRole('complementary', { name: 'Barra ancha fija' });
    expect(aside.classList).toContain('w-72');
    expect(aside.getAttribute('data-collapsed')).toBe('false');
    expect(within(aside).queryByRole('button', { name: /barra lateral/ })).toBeNull();
    const actionButton = within(aside).getByRole('button', { name: 'Ver destacados' });
    expect(actionButton.getAttribute('aria-current')).toBe('true');
    await user.click(actionButton);
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('soporta mobileFlow="stacked" con un único aside, ancho lg y sin colapsar w-full en móvil', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(
      <WorkspaceSidebar
        ariaLabel="Ficha apilada"
        width="lg"
        mobileFlow="stacked"
        storageKey="test:sidebar-stacked"
        header={<p>Comercio</p>}
        collapsedHeader={<span aria-label="CS">CS</span>}
        groups={groups}
      />,
    );

    const asides = screen.getAllByRole('complementary', { name: 'Ficha apilada' });
    expect(asides).toHaveLength(1);
    const aside = asides[0]!;
    expect(aside.classList).toContain('w-full');
    expect(aside.classList).toContain('lg:w-72');
    expect(aside.classList).toContain('border-t-2');
    expect(aside.classList).toContain('lg:border-r-2');
    await expectNoAxeViolations(container);

    const toggleButton = within(aside).getByRole('button', { name: 'Contraer barra lateral' });
    await user.click(toggleButton);
    expect(aside.getAttribute('data-collapsed')).toBe('true');
    expect(aside.classList).toContain('w-full');
    expect(aside.classList).toContain('lg:w-18');
    expect(aside.classList).not.toContain('w-18');
    expect(document.activeElement).toBe(toggleButton);
    await expectNoAxeViolations(container);

    await user.click(toggleButton);
    rerender(
      <WorkspaceSidebar
        ariaLabel="Ficha apilada"
        width="md"
        mobileFlow="stacked"
        storageKey="test:sidebar-stacked"
        header={<p>Comercio</p>}
        groups={groups}
      />,
    );
    expect(aside.classList).toContain('lg:w-64');
  });

  it('sin header integra el toggle ghost en la fila del primer título de sección sin duplicarlo', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <WorkspaceSidebar
        ariaLabel="Barra sin cabecera"
        storageKey="test:sidebar-headerless"
        groups={groups}
      />,
    );

    const aside = screen.getByRole('complementary', { name: 'Barra sin cabecera' });
    const toggleButton = within(aside).getByRole('button', { name: 'Contraer barra lateral' });
    expect(toggleButton.classList).toContain('bg-transparent');
    expect(toggleButton.classList).toContain('border-transparent');
    expect(toggleButton.classList).not.toContain('bg-cream');
    expect(toggleButton.classList).not.toContain('border-line-muted');

    // El primer título aparece una sola vez y comparte fila con el toggle.
    const sectionTitles = within(aside).getAllByText('Mi cuenta');
    expect(sectionTitles).toHaveLength(1);
    expect(sectionTitles[0]!.parentElement).toBe(toggleButton.parentElement);
    // El segundo grupo conserva su título propio dentro del nav.
    within(aside).getByText('Seguridad');
    await expectNoAxeViolations(container);

    await user.click(toggleButton);
    expect(aside.getAttribute('data-collapsed')).toBe('true');
    expect(document.activeElement).toBe(toggleButton);
    expect(within(aside).queryByText('Mi cuenta')).toBeNull();
    expect(within(aside).queryByText('Seguridad')).toBeNull();
    await expectNoAxeViolations(container);

    await user.click(toggleButton);
    expect(aside.getAttribute('data-collapsed')).toBe('false');
    expect(within(aside).getAllByText('Mi cuenta')).toHaveLength(1);
  });
});
