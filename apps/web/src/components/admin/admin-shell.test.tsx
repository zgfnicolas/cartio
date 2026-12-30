import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { AdminShell } from './admin-shell';

const state = vi.hoisted(() => ({ role: 'customer', name: 'Ana' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/comercios' }));
vi.mock('@/lib/auth/use-current-user', () => ({
  useCurrentUser: () => ({ isError: false, data: { role: state.role, name: state.name } }),
}));

afterEach(() => {
  localStorage.clear();
});

it('restringe el panel a administradores, permite contraer el sidebar y ofrece Volver a mi perfil sin logo duplicado', async () => {
  state.role = 'customer';
  const user = userEvent.setup();
  const view = render(
    <AdminShell>
      <p>Datos administrativos</p>
    </AdminShell>,
  );
  expect(screen.queryByText('Datos administrativos')).toBeNull();
  expect(screen.getByText('No tenés acceso a la administración.')).toBeTruthy();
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
  within(aside).getByText('Admin');

  await user.click(within(aside).getByRole('button', { name: 'Contraer barra lateral' }));
  expect(aside.getAttribute('data-collapsed')).toBe('true');
  expect(aside.querySelector('a[href="/"]')).toBeNull();
  expect(within(aside).getByRole('link', { name: 'Volver a mi perfil' }).getAttribute('href')).toBe(
    '/perfil',
  );
  expect(localStorage.getItem('cartio:workspace-sidebar-collapsed')).toBe('true');
});
