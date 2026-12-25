import { render, screen } from '@testing-library/react';
import { Store } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { routes } from '@/lib/routes';

import { expectNoAxeViolations } from '../../../test/axe';
import { TopNav } from './top-nav';

const baseItems = [
  { id: 'merchants', label: 'Comercios', href: routes.home, icon: Store, current: true },
];

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('TopNav', () => {
  it('para visitantes muestra Sumá tu comercio e Ingresar, y Probar demo solo si está activo', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', undefined);
    const { container, rerender } = render(
      <TopNav
        items={baseItems}
        account={{ kind: 'visitor', href: routes.login }}
        user={undefined}
      />,
    );

    const onboardingLink = screen.getByRole('link', { name: 'Sumá tu comercio' });
    expect(onboardingLink.getAttribute('href')).toBe(routes.merchantOnboarding);
    expect(onboardingLink.classList).toContain('min-h-11');
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(routes.login);
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    await expectNoAxeViolations(container);

    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    rerender(
      <TopNav
        items={baseItems}
        account={{ kind: 'visitor', href: routes.login }}
        user={undefined}
      />,
    );
    const demoLink = screen.getByRole('link', { name: 'Probar demo' });
    expect(demoLink.getAttribute('href')).toBe(routes.demo);
    expect(demoLink.classList).toContain('min-h-11');
    expect(demoLink.classList).toContain('text-blue');
    expect(demoLink.classList).not.toContain('bg-orange');
    await expectNoAxeViolations(container);
  });

  it('con sesión iniciada muestra el perfil y oculta los accesos de visitante', async () => {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', 'true');
    const { container } = render(
      <TopNav
        items={baseItems}
        account={{ kind: 'user', href: routes.profile, current: false }}
        user={{ name: 'Ana Gómez', photoUrl: null }}
      />,
    );

    screen.getByRole('link', { name: 'Tu perfil: Ana Gómez' });
    expect(screen.queryByRole('link', { name: 'Sumá tu comercio' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('muestra la etiqueta del rol, y la de dueño lleva al panel (#369)', async () => {
    const account = { kind: 'user', href: routes.profile, current: false } as const;
    const user = { name: 'Carla Medina', photoUrl: null };
    const { container, rerender } = render(
      <TopNav items={baseItems} account={account} user={user} sessionRole="customer" />,
    );
    screen.getByText('Cliente');
    expect(screen.queryByRole('link', { name: /ir al/ })).toBeNull();

    rerender(<TopNav items={baseItems} account={account} user={user} sessionRole="owner" />);
    const panel = screen.getByRole('link', { name: 'Dueño: ir al panel del dueño' });
    expect(panel.getAttribute('href')).toBe(routes.ownerPanel);
    await expectNoAxeViolations(container);

    rerender(<TopNav items={baseItems} account={account} user={user} sessionRole="staff" />);
    const cashier = screen.getByRole('link', { name: 'Empleado: ir al Modo caja' });
    expect(cashier.getAttribute('href')).toBe(routes.cashier);

    rerender(<TopNav items={baseItems} account={account} user={user} />);
    expect(screen.queryByText(/Cliente|Dueño|Empleado|Admin/)).toBeNull();
  });
});
