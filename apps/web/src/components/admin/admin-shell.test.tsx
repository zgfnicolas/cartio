import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../../test/axe';
import { AdminShell } from './admin-shell';

const state = vi.hoisted(() => ({ role: 'customer', name: 'Ana' }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/comercios',
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/lib/auth/use-current-user', () => ({
  useCurrentUser: () => ({ isError: false, data: { role: state.role, name: state.name } }),
}));

afterEach(() => {
  localStorage.clear();
});

it('rn27 restringe el panel a administradores, quita la cabecera repetida y alinea el toggle ghost con Administración', async () => {
  state.role = 'customer';
  const user = userEvent.setup();
  const view = render(
    <AdminShell>
      <p>Datos administrativos</p>
    </AdminShell>,
  );
  expect(screen.queryByText('Datos administrativos')).toBeNull();
  expect(screen.getByText('No tenés acceso a la administración.')).toBeTruthy();
  expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
  state.role = 'admin';
  state.name = 'Ana';
  view.rerender(
    <AdminShell>
      <p>Datos administrativos</p>
    </AdminShell>,
  );
  expect(screen.getByText('Datos administrativos')).toBeTruthy();
  const profileLink = screen.getByRole('link', { name: 'Volver a mi perfil' });
  expect(profileLink.getAttribute('href')).toBe('/perfil');
  const aside = profileLink.closest('aside')!;
  expect(aside.classList).toContain('no-print');
  expect(aside.querySelector('a[href="/"]')).toBeNull();
  expect(aside.getAttribute('data-collapsed')).toBe('false');
  expect(within(aside).queryByText('Admin')).toBeNull();
  expect(within(aside).queryByText('Ana')).toBeNull();
  expect(within(aside).queryByText('A')).toBeNull();
  within(aside).getByRole('navigation', { name: 'Administración' });
  screen.getByRole('navigation', { name: 'Administración, navegación móvil' });
  const toggle = within(aside).getByRole('button', { name: 'Contraer barra lateral' });
  const sectionTitles = within(aside).getAllByText('Administración');
  expect(sectionTitles).toHaveLength(1);
  expect(sectionTitles[0]!.parentElement).toBe(toggle.parentElement);
  expect(toggle.classList).toContain('bg-transparent');
  expect(toggle.classList).toContain('border-transparent');
  await expectNoAxeViolations(view.container);

  await user.click(toggle);
  expect(aside.getAttribute('data-collapsed')).toBe('true');
  expect(document.activeElement).toBe(toggle);
  expect(within(aside).queryByText('Administración')).toBeNull();
  expect(within(aside).queryByText('A')).toBeNull();
  expect(aside.querySelector('a[href="/"]')).toBeNull();
  expect(within(aside).getByRole('link', { name: 'Volver a mi perfil' }).getAttribute('href')).toBe(
    '/perfil',
  );
  expect(localStorage.getItem('cartio:workspace-sidebar-collapsed')).toBe('true');
  await expectNoAxeViolations(view.container);
});
