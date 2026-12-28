import { webPaths } from '@cartio/shared';

import { loginRoute } from './auth/route-protection';

// `loginPath` vive en `route-protection.ts` para que `proxy.ts` lo use sin arrastrar `@cartio/shared`.
export { loginPath } from './auth/route-protection';

// Rutas propias de la web, para no escribir strings sueltos. `webPaths` son las de los enlaces de
// los mails (las arma la API); acá se reexportan junto con las demás.
export const routes = {
  home: '/',
  about: '/quienes-somos',
  assistant: '/asistente',
  login: loginRoute,
  demo: '/demo',
  favorites: '/favoritos',
  register: '/registrarse',
  terms: '/terminos-y-privacidad',
  profile: '/perfil',
  deactivation: '/perfil/baja',
  sessions: '/perfil/sesiones',
  myReviews: '/perfil/resenas',
  newReview: '/resenas/nueva',
  myQr: '/mi-qr',
  scan: '/escanear',
  stamps: '/mis-sellos',
  cashier: '/caja',
  ownerPanel: '/panel',
  adminMerchants: '/admin/comercios',
  adminFlags: '/admin/denuncias',
  adminNewMerchant: '/admin/comercios/nuevo',
  merchantOnboarding: '/sumar-comercio',
  ...webPaths,
} as const;

export function reviewEditPath(reviewId: string): string {
  return `${routes.myReviews}/${encodeURIComponent(reviewId)}/editar`;
}

/** Ficha pública de un comercio: `/comercios/<slug>`. */
export function merchantPath(slug: string): string {
  return `/comercios/${encodeURIComponent(slug)}`;
}

/** Panel del dueño de un comercio; sin sección, "Perfil y horarios". */
export type OwnerPanelSection = 'menu' | 'programa' | 'empleados' | 'resenas' | 'metricas';

export function ownerPanelPath(merchantId: string, section?: OwnerPanelSection): string {
  const base = `${routes.ownerPanel}/${encodeURIComponent(merchantId)}`;
  return section ? `${base}/${section}` : base;
}

export function cashierPath(merchantId: string): string {
  return `${routes.cashier}/${encodeURIComponent(merchantId)}`;
}

/** Pantalla privada de un canje del cliente: `/canjes/<redemptionId>`. */
export function redemptionPath(redemptionId: string): string {
  return `/canjes/${encodeURIComponent(redemptionId)}`;
}

/**
 * Adónde volver después del login sin abrir una redirección a otro sitio: solo una ruta relativa
 * del mismo origen (empieza con `/`, no con `//` ni `/\`). Cualquier otra cosa vuelve al inicio.
 */
export function safeNextPath(
  next: string | null | undefined,
  origin: string = window.location.origin,
): string {
  if (!next?.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return routes.home;
  let url: URL;
  try {
    url = new URL(next, origin);
  } catch {
    return routes.home;
  }
  // `URL` quita tabs y saltos de línea: `/\t/evil.com` termina siendo `//evil.com`.
  if (url.origin !== origin) return routes.home;
  // Se revisa también el resultado: `URL` resuelve los segmentos de punto y `/.//evil.com` queda
  // como `//evil.com`, que `router.replace` toma como una URL de otro sitio.
  const path = `${url.pathname}${url.search}${url.hash}`;
  if (!path.startsWith('/') || path.startsWith('//')) return routes.home;
  return path;
}
