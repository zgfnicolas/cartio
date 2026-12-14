import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileText, Store } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { navigationFor, type NavigationItem } from '@/lib/navigation/destinations';

import { expectNoAxeViolations } from '../../../test/axe';
import { BottomNav } from './bottom-nav';
import { BrandLink } from './brand-link';
import { SideNav } from './side-nav';
import { TopNav } from './top-nav';

const customerAt = (pathname: string) =>
  navigationFor({ status: 'authenticated', role: 'customer', pathname });
const visitorAt = (pathname: string) =>
  navigationFor({ status: 'visitor', role: undefined, pathname });

const ana = { name: 'Ana', photoUrl: null };

describe('BrandLink', () => {
  it('lleva al inicio con el nombre "Cartio, inicio"', async () => {
    const { container } = render(<BrandLink />);

    const link = screen.getByRole('link', { name: 'Cartio, inicio' });
    expect(link.getAttribute('href')).toBe('/');
    await expectNoAxeViolations(container);
  });
});

describe('BottomNav', () => {
  it('marca el destino actual con aria-current y fondo blue-soft', async () => {
    const { bottom, account } = customerAt('/comercios/cafe-anden');
    const { container } = render(<BottomNav items={bottom} account={account} />);

    const nav = screen.getByRole('navigation', { name: 'Principal, barra inferior' });
    const current = within(nav).getByRole('link', { name: 'Comercios' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(current.classList).toContain('bg-blue-soft');
    expect(within(nav).getByRole('link', { name: 'Perfil' }).hasAttribute('aria-current')).toBe(
      false,
    );
    await expectNoAxeViolations(container);
  });

  it('respeta la zona segura de la PWA instalada', () => {
    const { bottom, account } = customerAt('/');
    render(<BottomNav items={bottom} account={account} />);

    expect(screen.getByRole('navigation').className).toContain('pb-[env(safe-area-inset-bottom)]');
  });

  it('#220 el cliente ve Comercios, Mis sellos y Perfil, sin Escanear ni Mi QR', () => {
    const { bottom, account } = customerAt('/mis-sellos');
    render(<BottomNav items={bottom} account={account} />);

    const nav = screen.getByRole('navigation', { name: 'Principal, barra inferior' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Comercios', 'Asistente', 'Mis sellos', 'Perfil']);
    const stamps = within(nav).getByRole('link', { name: 'Mis sellos' });
    expect(stamps.getAttribute('aria-current')).toBe('page');
  });

  it('los íconos miden 24 px y no se leen', () => {
    const { bottom, account } = customerAt('/');
    render(<BottomNav items={bottom} account={account} />);

    for (const icon of screen.getByRole('navigation').querySelectorAll('svg')) {
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(icon.classList).toContain('size-6');
    }
  });

  it('en el perfil marca Perfil', () => {
    const { bottom, account } = customerAt('/favoritos');
    render(<BottomNav items={bottom} account={account} />);

    expect(screen.getByRole('link', { name: 'Perfil' }).getAttribute('aria-current')).toBe('page');
  });

  it('al visitante le ofrece ingresar y volver adonde estaba', async () => {
    const { bottom, account } = visitorAt('/comercios/cafe-anden');
    const { container } = render(<BottomNav items={bottom} account={account} />);

    expect(screen.queryByRole('link', { name: 'Perfil' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(
      '/ingresar?next=%2Fcomercios%2Fcafe-anden',
    );
    await expectNoAxeViolations(container);
  });

  it('mientras recupera la sesión reserva el lugar de la cuenta', async () => {
    const { bottom, account } = navigationFor({
      status: 'checking',
      role: undefined,
      pathname: '/',
    });
    const { container } = render(<BottomNav items={bottom} account={account} />);

    expect(screen.getByText('Cargando tu sesión…')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    await expectNoAxeViolations(container);
  });
});

describe('TopNav', () => {
  it('muestra el logo, los destinos con el actual subrayado en orange y el avatar', async () => {
    const { top, account } = customerAt('/');
    const { container } = render(<TopNav items={top} account={account} user={ana} />);

    screen.getByRole('link', { name: 'Cartio, inicio' });
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    const current = within(nav).getByRole('link', { name: 'Comercios' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(current.classList).toContain('border-orange');
    expect(current.classList).toContain('border-b-[3px]');
    await expectNoAxeViolations(container);
  });

  it('el avatar lleva al perfil, sin subrayado', () => {
    const { top, account } = customerAt('/');
    render(<TopNav items={top} account={account} user={ana} />);

    const link = screen.getByRole('link', { name: 'Tu perfil: Ana' });
    expect(link.getAttribute('href')).toBe('/perfil');
    expect(link.classList).toContain('no-underline');
    expect(link.classList).not.toContain('underline');
  });

  it('en el perfil marca el avatar como actual', () => {
    const { top, account } = customerAt('/perfil');
    render(<TopNav items={top} account={account} user={ana} />);

    expect(screen.getByRole('link', { name: 'Tu perfil: Ana' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('sin el perfil todavía muestra un esqueleto en lugar del avatar', () => {
    const { top, account } = customerAt('/');
    render(<TopNav items={top} account={account} user={undefined} />);

    expect(screen.queryByRole('link', { name: /Tu perfil/ })).toBeNull();
    expect(screen.getByText('Cargando tu sesión…')).toBeTruthy();
  });

  it('al visitante le ofrece ingresar', async () => {
    const { top, account } = visitorAt('/');
    const { container } = render(<TopNav items={top} account={account} user={undefined} />);

    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(
      '/ingresar?next=%2F',
    );
    await expectNoAxeViolations(container);
  });

  it('muestra la foto con alt vacío o, sin foto, la inicial oculta al lector', () => {
    const { top, account } = customerAt('/');
    const { rerender } = render(<TopNav items={top} account={account} user={ana} />);
    const link = screen.getByRole('link', { name: 'Tu perfil: Ana' });
    expect(link.querySelector('img')).toBeNull();
    expect(link.querySelector('[aria-hidden="true"]')?.textContent).toBe('A');

    rerender(
      <TopNav
        items={top}
        account={account}
        user={{ name: 'Ana', photoUrl: 'https://storage.test/avatar.webp' }}
      />,
    );
    const photo = screen.getByRole('link', { name: 'Tu perfil: Ana' }).querySelector('img');
    expect(photo?.getAttribute('alt')).toBe('');
    expect(photo?.getAttribute('src')).toBe('https://storage.test/avatar.webp');
  });

  it('se recorre con el teclado en orden: logo, destinos y cuenta', async () => {
    const user = userEvent.setup();
    const { top, account } = customerAt('/');
    render(<TopNav items={top} account={account} user={ana} />);

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Cartio, inicio' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Comercios' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Asistente' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Mis sellos' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Mi QR' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Tu perfil: Ana' }));
  });
});

describe('SideNav', () => {
  const items: NavigationItem[] = [
    {
      id: 'owner-profile',
      label: 'Perfil y horarios',
      href: '/panel',
      icon: Store,
      current: false,
    },
    { id: 'owner-menu', label: 'Menú', href: '/panel/menu', icon: FileText, current: true },
  ];

  it('nombra la navegación con el título y marca el actual en orange-soft', async () => {
    const { container } = render(
      <SideNav
        title="Panel del dueño"
        subtitle="Cafetería Andén"
        items={items}
        footer={<button type="button">Abrir Modo caja</button>}
      />,
    );

    const nav = screen.getByRole('navigation', { name: 'Panel del dueño' });
    const current = within(nav).getByRole('link', { name: 'Menú' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect([...current.classList]).toEqual(
      expect.arrayContaining(['bg-orange-soft', 'border-ink', 'shadow-sm']),
    );
    expect(
      within(nav).getByRole('link', { name: 'Perfil y horarios' }).hasAttribute('aria-current'),
    ).toBe(false);
    screen.getByText('Cafetería Andén');
    screen.getByRole('button', { name: 'Abrir Modo caja' });
    await expectNoAxeViolations(container);
  });
});
