import type { ProfileResponse } from '@cartio/shared';
import {
  ChartColumn,
  FileText,
  Flag,
  House,
  MessageSquareText,
  Plus,
  QrCode,
  ScanLine,
  Sparkles,
  Stamp,
  Store,
  Users,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';

import type { SessionStatus } from '@/lib/auth/session-provider';
import { loginPath, routes } from '@/lib/routes';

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
    href: routes.home,
    icon: Store,
    placement: 'both',
    // El admin también ve el listado: es el directorio público (RN-27 no lo excluye).
    audience: ['visitor', 'customer', 'admin'],
    ready: true,
    prefixes: ['/comercios'],
  },
  {
    // Provisorio (#208): hoy ninguna pantalla enlaza a `/escanear`. Según el artefacto se entra
    // por "Escanear QR del comercio" del Inicio y "Sumar sello" de la ficha y el cartón: cuando
    // #81 los encienda, este destino se saca (si no, la barra tendría seis). Solo celular: en
    // escritorio no se escanea.
    id: 'scan',
    label: 'Escanear',
    href: routes.scan,
    icon: ScanLine,
    placement: 'bottom',
    // Pide sesión y es del cliente: ni el visitante ni el admin lo ven (RN-27).
    audience: ['customer'],
    ready: true,
  },
  {
    id: 'assistant',
    label: 'Asistente',
    href: '/asistente', // #102
    icon: Sparkles,
    placement: 'both',
    audience: customer,
    ready: false,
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
    // El artefacto abre Mi QR desde el inicio y el perfil, no desde la barra inferior. Va en las dos
    // barras de forma provisoria (#207, decisión 6) hasta que el inicio tenga sus botones y se
    // unan Escanear y Mi QR en un solo flujo con su propio acceso: ese ticket lo vuelve a sacar.
    id: 'my-qr',
    label: 'Mi QR',
    href: routes.myQr,
    icon: QrCode,
    placement: 'both',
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
function possibleAudiences(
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
  const audiences = possibleAudiences(status, role);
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

/** Destino del panel lateral del dueño o del administrador. */
export type PanelDestination = Omit<Destination, 'placement' | 'audience'>;

/**
 * Panel del dueño (escritorio). Ninguna pantalla existe todavía: las rutas son las previstas y
 * cada ticket la confirma al crear la suya (#88 a #91). Al pie va "Abrir Modo caja" (#85).
 */
export const ownerPanelDestinations = [
  { id: 'owner-profile', label: 'Perfil y horarios', href: '/panel', icon: Store, ready: false },
  { id: 'owner-menu', label: 'Menú', href: '/panel/menu', icon: FileText, ready: false },
  {
    id: 'owner-program',
    label: 'Programa de sellos',
    href: '/panel/programa',
    icon: Stamp,
    ready: false,
  },
  { id: 'owner-staff', label: 'Empleados', href: '/panel/empleados', icon: Users, ready: false },
  {
    id: 'owner-reviews',
    label: 'Reseñas',
    href: '/panel/resenas',
    icon: MessageSquareText,
    ready: false,
  },
  {
    id: 'owner-metrics',
    label: 'Métricas y visitas',
    href: '/panel/metricas',
    icon: ChartColumn,
    ready: false,
  },
] as const satisfies readonly PanelDestination[];

/** Panel del administrador (#92, #93). Sin destinos de cliente (RN-27). */
export const adminPanelDestinations = [
  {
    id: 'admin-merchants',
    label: 'Comercios',
    href: '/admin/comercios',
    icon: Store,
    ready: false,
    // `/admin/comercios/nuevo` es su propio destino: el prefijo no lo incluye.
  },
  {
    id: 'admin-new-merchant',
    label: 'Nuevo comercio',
    href: '/admin/comercios/nuevo',
    icon: Plus,
    ready: false,
  },
  { id: 'admin-flags', label: 'Denuncias', href: '/admin/denuncias', icon: Flag, ready: false },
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
