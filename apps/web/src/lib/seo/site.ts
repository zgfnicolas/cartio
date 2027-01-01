// Datos del sitio para buscadores y asistentes de IA (#449). Sin `'use client'`: lo usa el servidor.
import { routes } from '@/lib/routes';

export const SITE_NAME = 'Cartio';
export const SITE_DESCRIPTION =
  'Menús, sellos por visita y reseñas verificadas de comercios gastronómicos.';

/** Páginas públicas que se indexan y entran al sitemap, además de las fichas. */
export const indexablePaths = [
  routes.home,
  routes.merchants,
  routes.menuItems,
  routes.about,
  routes.merchantOnboarding,
  routes.terms,
  routes.login,
  routes.register,
] as const;

/**
 * Dirección pública del sitio, sin barra final. `VERCEL_PROJECT_PRODUCTION_URL` la define Vercel en
 * todos los entornos: así las vistas previas apuntan su canonical a producción.
 */
export function siteUrl(
  host: string | undefined = process.env.VERCEL_PROJECT_PRODUCTION_URL,
): string {
  return host?.trim() ? `https://${host.trim()}` : 'http://localhost:5173';
}

export function absoluteUrl(path: string): string {
  return new URL(path, siteUrl()).toString();
}
