import type { ProfileResponse } from '@cartio/shared';
import {
  ChartColumn,
  FileText,
  Flag,
  Heart,
  House,
  KeyRound,
  LayoutDashboard,
  MessageSquareText,
  MonitorSmartphone,
  Plus,
  QrCode,
  ScanLine,
  Stamp,
  Store,
  UserRound,
  Users,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';

import type { SessionStatus } from '@/lib/auth/session-provider';
import { loginPath, ownerPanelPath, routes } from '@/lib/routes';

import type { SessionRole } from './session-role';

// Navegación de la app por rol (plan #186, docs/screens.md › Navegación por rol y tamaño de
// pantalla). Es lo que ve cada uno: la que decide qué puede hacer es la API (docs/roles.md).

/** Quién mira la barra. El dueño y el empleado son clientes con un comercio: los resuelve #85. */
export type NavigationAudience = 'visitor' | 'customer' | 'admin';

export type Destination = {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  /** En qué barra va: la inferior del celular, la superior del escritorio o las dos. */
  placement: 'bottom' | 'top' | 'both';
  audience: readonly NavigationAudience[];
  /**
   * Si la pantalla ya existe. Un destino sin pantalla no se muestra, así la barra no promete nada
   * sin hacer: el ticket que crea la pantalla lo pasa a `true` (y confirma la ruta).
   */
  ready: boolean;
  /** Otras rutas que marcan este destino como actual, además de `href`. */
  prefixes?: readonly string[];
};

const customer: readonly NavigationAudience[] = ['visitor', 'customer'];

/**
 * Destinos del cliente y del visitante, en el orden del artefacto. Perfil (celular) y el avatar
 * (escritorio) no están acá: son el lugar de la cuenta, que el visitante ve como "Ingresar".
 */
export const clientDestinations = [
  // #81 encendió `/mis-sellos` (`stamp-cards`) y dejó Inicio (`/inicio`, `02-home-mobile`) para
  // su propio ticket; mientras, el listado vive en `/` y este destino sigue apagado.
  {
    id: 'home',
    label: 'Inicio',
    href: '/inicio',
    icon: House,
    placement: 'both',
    audience: customer,
    ready: false,
  },
  {
    id: 'merchants',
    label: 'Comercios',
    href: routes.merchants,
    icon: Store,
    placement: 'both',
    // El admin también ve el listado: es el directorio público (RN-27 no lo excluye).
    audience: ['visitor', 'customer', 'admin'],
    ready: true,
    prefixes: [routes.menuItems],
  },
  {
    id: 'stamp-cards',
    label: 'Mis sellos',
    href: routes.stamps,
    icon: WalletCards,
    placement: 'both',
    // Pide sesión: el visitante no lo ve (entraría al login) y el admin tampoco (RN-27).
    audience: ['customer'],
    ready: true,
  },
  {
    // Solo en la barra superior, como `05-sello-desktop`. En el celular se entra por "Sumar sello" de
    // Mis sellos o por el perfil (#220); ahí la barra inferior no lleva Escanear ni Mi QR.
    id: 'my-qr',
    label: 'Mi QR',
    href: routes.myQr,
    icon: QrCode,
    placement: 'top',
    // Pide sesión: el visitante no lo ve (entraría al login) y el admin tampoco (RN-27).
    audience: ['customer'],
    ready: true,
  },
] as const satisfies readonly Destination[];

/** Rutas que marcan la cuenta (Perfil o el avatar) como el lugar actual: se llega desde ahí. */
const accountPrefixes = [routes.profile, routes.favorites] as const;

export type NavigationItem = {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  current: boolean;
};

export type NavigationAccount =
  | { kind: 'checking' }
  | { kind: 'visitor'; href: string }
  | { kind: 'user'; href: string; current: boolean };

export type Navigation = {
  bottom: NavigationItem[];
  top: NavigationItem[];
  account: NavigationAccount;
};

export type NavigationInput = {
  status: SessionStatus;
  /** Rol de `GET /me`; `undefined` mientras no llegó. */
  role: ProfileResponse['role'] | undefined;
  pathname: string;
};

/** Si `pathname` es `path` o una ruta debajo de él. `/` solo es actual en `/`. */
function isUnder(pathname: string, path: string): boolean {
  if (path === '/') return pathname === '/';
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function isCurrent(
  pathname: string,
  { href, prefixes = [] }: { href: string; prefixes?: readonly string[] },
): boolean {
  return [href, ...prefixes].some((path) => isUnder(pathname, path));
}

/**
 * Quiénes pueden estar mirando. Mientras no se sabe (se recupera la sesión o falta `/me`), todos
 * los posibles: así nunca se muestra un destino que después desaparece (RN-27).
 */
export function navigationAudiencesFor(
  status: SessionStatus,
  role: NavigationInput['role'],
): NavigationAudience[] {
  if (status === 'checking') return ['visitor', 'customer', 'admin'];
  if (status === 'visitor') return ['visitor'];
  return role ? [role] : ['customer', 'admin'];
}

/** Qué destinos y qué cuenta muestra cada barra para quien mira, y cuál es el actual. */
export function navigationFor(
  { status, role, pathname }: NavigationInput,
  // Los destinos son un parámetro para probar la regla por rol con destinos ya encendidos.
  destinations: readonly Destination[] = clientDestinations,
): Navigation {
  const audiences = navigationAudiencesFor(status, role);
  const visible = destinations.filter(
    (destination) =>
      destination.ready && audiences.every((audience) => destination.audience.includes(audience)),
  );
  const toItem = (destination: Destination): NavigationItem => ({
    id: destination.id,
    label: destination.label,
    href: destination.href,
    icon: destination.icon,
    current: isCurrent(pathname, destination),
  });

  const account: NavigationAccount =
    status === 'checking'
      ? { kind: 'checking' }
      : status === 'visitor'
        ? { kind: 'visitor', href: loginPath(pathname) }
        : {
            kind: 'user',
            href: routes.profile,
            current: accountPrefixes.some((path) => isUnder(pathname, path)),
          };

  return {
    bottom: visible.filter((d) => d.placement !== 'top').map(toItem),
    top: visible.filter((d) => d.placement !== 'bottom').map(toItem),
    account,
  };
}

export type TopNavItem = {
  id: string;
  label: string;
  href: string;
  icon?: LucideIcon | undefined;
  current: boolean;
  /** Si apunta a una sección de la portada (`/#...`) para scroll-spy. */
  sectionId?: string | undefined;
  /** Bloque visual: `primary` para navegación general, `operational` para roles operativos. */
  kind?: 'primary' | 'operational' | undefined;
};

/** Accesos directos a las secciones de la portada para visitantes sin sesión. */
export const VISITOR_LANDING_SECTIONS = [
  { id: 'section-explore', label: 'Explorar', href: '/#explorar', sectionId: 'explorar' },
  {
    id: 'section-top-rated',
    label: 'Mejor puntuados',
    href: '/#mejor-puntuados',
    sectionId: 'mejor-puntuados',
  },
  {
    id: 'section-how-it-works',
    label: 'Sellos y canjes',
    href: '/#como-funciona',
    sectionId: 'como-funciona',
  },
  { id: 'section-roles', label: 'Roles', href: '/#roles', sectionId: 'roles' },
] as const;

export type TopNavigationInput = {
  status: SessionStatus;
  role: ProfileResponse['role'] | undefined;
  sessionRole?: SessionRole | undefined;
  pathname: string;
};

/**
 * Destinos de la barra superior (`TopNav`) adaptados a visitante y rol efectivo (RN-27):
 * - Visitante: anclas de la portada con scroll-spy.
 * - Cliente: Comercios, Mis sellos, Escanear, Mi QR y Favoritos.
 * - Dueño: destinos de cliente + Panel y Modo caja.
 * - Empleado: destinos de cliente + Modo caja.
 * - Admin (RN-27): solo directorio público y funciones de administración.
 */
export function topNavigationFor({
  status,
  role,
  sessionRole,
  pathname,
}: TopNavigationInput): TopNavItem[] {
  const merchantsItem: TopNavItem = {
    id: 'merchants',
    label: 'Comercios',
    href: routes.merchants,
    icon: Store,
    current: isCurrent(pathname, { href: routes.merchants, prefixes: [routes.menuItems] }),
    kind: 'primary',
  };

  if (status === 'checking') {
    return [merchantsItem];
  }

  if (status === 'visitor') {
    return VISITOR_LANDING_SECTIONS.map((section) => ({
      id: section.id,
      label: section.label,
      href: section.href,
      sectionId: section.sectionId,
      current: false,
      kind: 'primary',
    }));
  }

  if (!role) {
    return [merchantsItem];
  }

  if (role === 'admin') {
    return [
      merchantsItem,
      {
        id: 'admin-merchants',
        label: 'Panel comercios',
        href: routes.adminMerchants,
        icon: Store,
        current:
          pathname === routes.adminMerchants ||
          (pathname.startsWith(`${routes.adminMerchants}/`) &&
            pathname !== routes.adminNewMerchant),
        kind: 'operational',
      },
      {
        id: 'admin-flags',
        label: 'Denuncias',
        href: routes.adminFlags,
        icon: Flag,
        current: isCurrent(pathname, { href: routes.adminFlags }),
        kind: 'operational',
      },
      {
        id: 'admin-new-merchant',
        label: 'Nuevo comercio',
        href: routes.adminNewMerchant,
        icon: Plus,
        current: pathname === routes.adminNewMerchant,
        kind: 'operational',
      },
    ];
  }

  const items: TopNavItem[] = [
    merchantsItem,
    {
      id: 'stamp-cards',
      label: 'Mis sellos',
      href: routes.stamps,
      icon: WalletCards,
      current: isCurrent(pathname, { href: routes.stamps }),
      kind: 'primary',
    },
    {
      id: 'scan',
      label: 'Escanear',
      href: routes.scan,
      icon: ScanLine,
      current: isCurrent(pathname, { href: routes.scan }),
      kind: 'primary',
    },
    {
      id: 'my-qr',
      label: 'Mi QR',
      href: routes.myQr,
      icon: QrCode,
      current: isCurrent(pathname, { href: routes.myQr }),
      kind: 'primary',
    },
    {
      id: 'favorites',
      label: 'Favoritos',
      href: routes.favorites,
      icon: Heart,
      current: isCurrent(pathname, { href: routes.favorites }),
      kind: 'primary',
    },
  ];

  if (sessionRole === 'owner') {
    items.push(
      {
        id: 'owner-panel',
        label: 'Panel',
        href: routes.ownerPanel,
        icon: Store,
        current: isCurrent(pathname, { href: routes.ownerPanel }),
        kind: 'operational',
      },
      {
        id: 'cashier',
        label: 'Modo caja',
        href: routes.cashier,
        icon: QrCode,
        current: isCurrent(pathname, { href: routes.cashier }),
        kind: 'operational',
      },
    );
  } else if (sessionRole === 'staff') {
    items.push({
      id: 'cashier',
      label: 'Modo caja',
      href: routes.cashier,
      icon: QrCode,
      current: isCurrent(pathname, { href: routes.cashier }),
      kind: 'operational',
    });
  }

  return items;
}

/** Destino unificado para el menú desplegable de cuenta (`AccountMenu`) y `/perfil`. */
export type AccountAccessItem = {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  current: boolean;
  section: 'general' | 'operational' | 'security';
};

export type AccountAccessInput = {
  role: ProfileResponse['role'] | undefined;
  sessionRole: SessionRole | undefined;
  emailVerified: boolean;
  pathname: string;
  includeProfileLink: boolean;
};

/**
 * Fuente única de accesos, orden, nombres e íconos compartida entre `AccountMenu` y `/perfil`.
 * Falla cerrado ante roles desconocidos (RN-27) y oculta `Mis reseñas` sin email verificado (RN-22).
 */
export function accountAccessItemsFor({
  role,
  sessionRole,
  emailVerified,
  pathname,
  includeProfileLink,
}: AccountAccessInput): AccountAccessItem[] {
  const items: AccountAccessItem[] = [];

  if (includeProfileLink) {
    items.push({
      id: 'profile',
      label: 'Mi perfil',
      href: routes.profile,
      icon: UserRound,
      current: pathname === routes.profile,
      section: 'general',
    });
  }

  // Fallo cerrado (RN-27): sin rol confirmado de `GET /me` o si llega `role: 'customer'` con
  // `sessionRole: 'admin'`, solo quedan Perfil y Sesiones. Si `role === 'admin'`, manda sobre
  // cualquier `sessionRole` operativo y solo ofrece gestión.
  const hasContradiction = role === 'customer' && sessionRole === 'admin';

  if (role && !hasContradiction) {
    if (role === 'admin') {
      items.push(
        {
          id: 'admin-merchants',
          label: 'Panel comercios',
          href: routes.adminMerchants,
          icon: Store,
          current: isCurrent(pathname, { href: routes.adminMerchants }),
          section: 'operational',
        },
        {
          id: 'admin-flags',
          label: 'Denuncias',
          href: routes.adminFlags,
          icon: Flag,
          current: isCurrent(pathname, { href: routes.adminFlags }),
          section: 'operational',
        },
      );
    } else if (role === 'customer') {
      items.push(
        {
          id: 'my-qr',
          label: 'Mi QR',
          href: routes.myQr,
          icon: QrCode,
          current: isCurrent(pathname, { href: routes.myQr }),
          section: 'general',
        },
        {
          id: 'scan',
          label: 'Escanear QR',
          href: routes.scan,
          icon: ScanLine,
          current: isCurrent(pathname, { href: routes.scan }),
          section: 'general',
        },
      );
      if (emailVerified) {
        items.push({
          id: 'my-reviews',
          label: 'Mis reseñas',
          href: routes.myReviews,
          icon: MessageSquareText,
          current: isCurrent(pathname, { href: routes.myReviews }),
          section: 'general',
        });
      }
      items.push({
        id: 'favorites',
        label: 'Favoritos',
        href: routes.favorites,
        icon: Heart,
        current: isCurrent(pathname, { href: routes.favorites }),
        section: 'general',
      });

      // RN-22: membresías operativas solo con email verificado.
      if (emailVerified && sessionRole === 'owner') {
        items.push(
          {
            id: 'owner-panel',
            label: 'Panel del dueño',
            href: routes.ownerPanel,
            icon: LayoutDashboard,
            current: isCurrent(pathname, { href: routes.ownerPanel }),
            section: 'operational',
          },
          {
            id: 'cashier',
            label: 'Modo caja',
            href: routes.cashier,
            icon: Store,
            current: isCurrent(pathname, { href: routes.cashier }),
            section: 'operational',
          },
        );
      } else if (emailVerified && sessionRole === 'staff') {
        items.push({
          id: 'cashier',
          label: 'Modo caja',
          href: routes.cashier,
          icon: Store,
          current: isCurrent(pathname, { href: routes.cashier }),
          section: 'operational',
        });
      }
    }
  }

  // RN-46: todos los roles con sesión cambian su contraseña, también sin el email verificado.
  items.push({
    id: 'password',
    label: 'Contraseña',
    href: routes.security,
    icon: KeyRound,
    current: isCurrent(pathname, { href: routes.security }),
    section: 'security',
  });
  items.push({
    id: 'sessions',
    label: 'Sesiones',
    href: routes.sessions,
    icon: MonitorSmartphone,
    current: isCurrent(pathname, { href: routes.sessions }),
    section: 'security',
  });

  return items;
}

/** Destino del panel lateral del dueño o del administrador. */
export type PanelDestination = Omit<Destination, 'placement' | 'audience'>;

/**
 * Panel del dueño del comercio de la URL. Los destinos sin pantalla quedan apagados hasta que su
 * ticket la crea (#91 reseñas). Al pie va "Abrir Modo caja" (#85).
 */
export function ownerPanelDestinations(merchantId: string): PanelDestination[] {
  return [
    {
      id: 'owner-profile',
      label: 'Perfil y horarios',
      href: ownerPanelPath(merchantId),
      icon: Store,
      ready: true,
    },
    {
      id: 'owner-menu',
      label: 'Menú',
      href: ownerPanelPath(merchantId, 'menu'),
      icon: FileText,
      ready: true,
    },
    {
      id: 'owner-program',
      label: 'Programa de sellos',
      href: ownerPanelPath(merchantId, 'programa'),
      icon: Stamp,
      ready: true,
    },
    {
      id: 'owner-staff',
      label: 'Empleados',
      href: ownerPanelPath(merchantId, 'empleados'),
      icon: Users,
      ready: true,
    },
    {
      id: 'owner-reviews',
      label: 'Reseñas',
      href: ownerPanelPath(merchantId, 'resenas'),
      icon: MessageSquareText,
      ready: true,
    },
    {
      id: 'owner-metrics',
      label: 'Métricas y visitas',
      href: ownerPanelPath(merchantId, 'metricas'),
      icon: ChartColumn,
      ready: true,
    },
  ];
}

/** Panel del administrador (#92, #93). Sin destinos de cliente (RN-27). */
export const adminPanelDestinations = [
  {
    id: 'admin-merchants',
    label: 'Comercios',
    href: '/admin/comercios',
    icon: Store,
    ready: true,
  },
  {
    id: 'admin-new-merchant',
    label: 'Nuevo comercio',
    href: '/admin/comercios/nuevo',
    icon: Plus,
    ready: true,
  },
  { id: 'admin-flags', label: 'Denuncias', href: '/admin/denuncias', icon: Flag, ready: true },
] as const satisfies readonly PanelDestination[];

/**
 * Los destinos listos de un panel, con el actual marcado. Si dos coinciden (una ruta debajo de
 * otra), gana el más específico.
 */
export function panelItems(
  destinations: readonly PanelDestination[],
  pathname: string,
): NavigationItem[] {
  const ready = destinations.filter((destination) => destination.ready);
  const matching = ready.filter((destination) => isCurrent(pathname, destination));
  const best = matching.toSorted((a, b) => b.href.length - a.href.length)[0];
  return ready.map((destination) => ({
    id: destination.id,
    label: destination.label,
    href: destination.href,
    icon: destination.icon,
    current: destination.id === best?.id,
  }));
}
