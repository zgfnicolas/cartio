import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FileText, Store } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import {
  navigationFor,
  topNavigationFor,
  type NavigationItem,
} from '@/lib/navigation/destinations';

import { expectNoAxeViolations } from '../../../test/axe';
import { BottomNav } from './bottom-nav';
import { BrandLink } from './brand-link';
import { SideNav } from './side-nav';
import { TopNav } from './top-nav';

const mockNav = vi.hoisted(() => ({ pathname: '/' }));

vi.mock('next/navigation', () => ({
  usePathname: () => mockNav.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));

const customerAt = (pathname: string) =>
  navigationFor({ status: 'authenticated', role: 'customer', pathname });
const customerTopAt = (pathname: string) =>
  topNavigationFor({
    status: 'authenticated',
    role: 'customer',
    sessionRole: 'customer',
    pathname,
  });
const visitorAt = (pathname: string) =>
  navigationFor({ status: 'visitor', role: undefined, pathname });
const visitorTopAt = (pathname: string) =>
  topNavigationFor({ status: 'visitor', role: undefined, pathname });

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
    ).toEqual(['Comercios', 'Mis sellos', 'Perfil']);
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

describe('topNavigationFor', () => {
  it('devuelve anclas de portada para visitante y destinos acordes a cada rol (RN-27)', () => {
    expect(visitorTopAt('/').map((item) => item.href)).toEqual([
      '/#explorar',
      '/#mejor-puntuados',
      '/#como-funciona',
      '/#roles',
    ]);

    expect(customerTopAt('/').map((item) => item.label)).toEqual([
      'Comercios',
      'Mis sellos',
      'Escanear',
      'Mi QR',
      'Favoritos',
    ]);

    const ownerItems = topNavigationFor({
      status: 'authenticated',
      role: 'customer',
      sessionRole: 'owner',
      pathname: '/panel',
    });
    expect(ownerItems.map((item) => item.label)).toEqual([
      'Comercios',
      'Mis sellos',
      'Escanear',
      'Mi QR',
      'Favoritos',
      'Panel',
      'Modo caja',
    ]);
    expect(ownerItems.find((item) => item.id === 'owner-panel')?.current).toBe(true);

    const staffItems = topNavigationFor({
      status: 'authenticated',
      role: 'customer',
      sessionRole: 'staff',
      pathname: '/caja',
    });
    expect(staffItems.map((item) => item.label)).toEqual([
      'Comercios',
      'Mis sellos',
      'Escanear',
      'Mi QR',
      'Favoritos',
      'Modo caja',
    ]);

    const adminItems = topNavigationFor({
      status: 'authenticated',
      role: 'admin',
      pathname: '/admin/comercios/nuevo',
    });
    expect(adminItems.map((item) => item.label)).toEqual([
      'Comercios',
      'Panel comercios',
      'Denuncias',
      'Nuevo comercio',
    ]);
    expect(adminItems.find((item) => item.id === 'admin-new-merchant')?.current).toBe(true);
    expect(adminItems.find((item) => item.id === 'admin-merchants')?.current).toBe(false);
  });
});

describe('TopNav', () => {
  it('muestra el logo, la píldora de zona, los destinos con el actual subrayado en orange y la cuenta', async () => {
    const { account } = customerAt('/comercios');
    const top = customerTopAt('/comercios');
    const { container } = render(<TopNav items={top} account={account} user={ana} />);

    screen.getByRole('link', { name: 'Cartio, inicio' });
    screen.getByRole('button', { name: /Zona de búsqueda: Corrientes · Elegir zona/ });
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    const current = within(nav).getByRole('link', { name: 'Comercios' });
    expect(current.getAttribute('aria-current')).toBe('page');
    expect(current.classList).toContain('border-orange');
    expect(current.classList).toContain('border-b-[3px]');
    await expectNoAxeViolations(container);
  });

  it('el botón de cuenta abre el menú desplegable con Mi perfil', async () => {
    mockNav.pathname = '/perfil';
    const user = userEvent.setup();
    const { account } = customerAt('/perfil');
    const top = customerTopAt('/perfil');
    render(<TopNav items={top} account={account} user={ana} />);

    const trigger = screen.getByRole('button', { name: 'Cuenta de Ana' });
    await user.click(trigger);
    expect(screen.getByRole('link', { name: 'Mi perfil' }).getAttribute('aria-current')).toBe(
      'page',
    );
    mockNav.pathname = '/';
  });

  it('sin el perfil todavía muestra un esqueleto en lugar del avatar', () => {
    const { account } = customerAt('/');
    const top = customerTopAt('/');
    render(<TopNav items={top} account={account} user={undefined} />);

    expect(screen.queryByRole('button', { name: /Cuenta de/ })).toBeNull();
    expect(screen.getByText('Cargando tu sesión…')).toBeTruthy();
  });

  it('al visitante le ofrece solo ingresar y accesos a las secciones', async () => {
    const { account } = visitorAt('/');
    const top = visitorTopAt('/');
    const { container } = render(<TopNav items={top} account={account} user={undefined} />);

    expect(screen.getByRole('link', { name: 'Ingresar' }).getAttribute('href')).toBe(
      '/ingresar?next=%2F',
    );
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Probar demo' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Explorar' }).getAttribute('href')).toBe('#explorar');
    await expectNoAxeViolations(container);
  });

  it('muestra la foto con alt vacío o, sin foto, la inicial oculta al lector', () => {
    const { account } = customerAt('/');
    const top = customerTopAt('/');
    const { rerender } = render(<TopNav items={top} account={account} user={ana} />);
    const trigger = screen.getByRole('button', { name: 'Cuenta de Ana' });
    expect(trigger.querySelector('img')).toBeNull();
    expect(trigger.querySelector('[aria-hidden="true"]')?.textContent).toBe('A');

    rerender(
      <TopNav
        items={top}
        account={account}
        user={{ name: 'Ana', photoUrl: 'https://storage.test/avatar.webp' }}
      />,
    );
    const photo = screen.getByRole('button', { name: 'Cuenta de Ana' }).querySelector('img');
    expect(photo?.getAttribute('alt')).toBe('');
    expect(photo?.getAttribute('src')).toBe('https://storage.test/avatar.webp');
  });

  it('se recorre con el teclado en orden: logo, zona, destinos y cuenta', async () => {
    const user = userEvent.setup();
    const { account } = customerAt('/');
    const top = customerTopAt('/');
    render(<TopNav items={top} account={account} user={ana} />);

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Cartio, inicio' }));
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Zona de búsqueda: Corrientes · Elegir zona/ }),
    );
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Comercios' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Mis sellos' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Escanear' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Mi QR' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Favoritos' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cuenta de Ana' }));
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

  it('nombra la navegación con el título, admite header propio sin BrandLink y marca el actual en orange-soft', async () => {
    const { container } = render(
      <SideNav
        title="Panel del dueño"
        header={<p>Cafetería Andén</p>}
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
    expect(screen.queryByRole('link', { name: 'Cartio, inicio' })).toBeNull();
    screen.getByText('Cafetería Andén');
    screen.getByRole('button', { name: 'Abrir Modo caja' });
    await expectNoAxeViolations(container);
  });

  it('sin header ni subtitle no genera tarjeta de respaldo y alinea sectionTitle con el toggle ghost', async () => {
    const { container } = render(
      <SideNav title="Panel del dueño" sectionTitle="Gestión" collapsible items={items} />,
    );

    const aside = screen.getByRole('complementary', { name: 'Barra lateral de Panel del dueño' });
    expect(within(aside).queryByText('Panel del dueño')).toBeNull();
    const title = within(aside).getAllByText('Gestión');
    expect(title).toHaveLength(1);
    const toggle = within(aside).getByRole('button', { name: 'Contraer barra lateral' });
    expect(toggle.classList).toContain('bg-transparent');
    expect(toggle.classList).toContain('border-transparent');
    expect(title[0]!.parentElement).toBe(toggle.parentElement);
    await expectNoAxeViolations(container);
  });

  it('usa subtitle y title en la cabecera de respaldo cuando no se pasa header', async () => {
    const { container } = render(
      <SideNav title="Administración" subtitle="Ana López" items={items} />,
    );

    const aside = screen.getByRole('complementary', { name: 'Barra lateral de Administración' });
    within(aside).getByText('Ana López');
    within(aside).getByText('Administración');
    expect(within(aside).queryByRole('button', { name: /barra lateral/ })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('con sectionTitle y collapsible={false} muestra el título una sola vez sin toggle', async () => {
    const { container } = render(
      <SideNav title="Panel del dueño" sectionTitle="Gestión" items={items} />,
    );

    const aside = screen.getByRole('complementary', { name: 'Barra lateral de Panel del dueño' });
    expect(within(aside).getAllByText('Gestión')).toHaveLength(1);
    expect(within(aside).queryByRole('button', { name: /barra lateral/ })).toBeNull();
    await expectNoAxeViolations(container);
  });
});
