/**
 * Indica si el acceso rápido de demo por rol está habilitado en este entorno (`#290`).
 * Por defecto permanece apagado; solo `NEXT_PUBLIC_DEMO_MODE=true` lo activa en compilación.
 */
export function isDemoModeEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_DEMO_MODE,
): boolean {
  return raw?.trim().toLowerCase() === 'true';
}
