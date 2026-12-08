'use client';

/**
 * El `sub` (id del Usuario) de un access token, sin verificar la firma. Solo sirve para saber si
 * cambió el Usuario de la pestaña y descartar los datos del anterior: nunca para decidir permisos,
 * que decide la API con el token. `null` si no es un JWT legible.
 */
export function tokenSubject(token: string | null): string | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(atob(base64));
    if (typeof claims !== 'object' || claims === null || !('sub' in claims)) return null;
    return typeof claims.sub === 'string' ? claims.sub : null;
  } catch {
    return null;
  }
}
