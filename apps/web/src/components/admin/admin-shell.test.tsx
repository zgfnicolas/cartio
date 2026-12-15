import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AdminShell } from './admin-shell';

const state = vi.hoisted(() => ({ role: 'customer' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/admin/comercios' }));
vi.mock('@/lib/auth/use-current-user', () => ({
  useCurrentUser: () => ({ isError: false, data: { role: state.role, name: 'Ana' } }),
}));

it('restringe el panel a administradores', () => {
  state.role = 'customer';
  const view = render(
    <AdminShell>
      <p>Datos administrativos</p>
    </AdminShell>,
  );
  expect(screen.queryByText('Datos administrativos')).toBeNull();
  expect(screen.getByText('No tenés acceso a la administración.')).toBeTruthy();
  state.role = 'admin';
  view.rerender(
    <AdminShell>
      <p>Datos administrativos</p>
    </AdminShell>,
  );
  expect(screen.getByText('Datos administrativos')).toBeTruthy();
});
