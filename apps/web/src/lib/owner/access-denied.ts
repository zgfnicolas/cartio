import { ApiError } from '@/lib/api/api-error';

/** Si la API confirmó que quien pide ya no puede ver esto (sin sesión, sin permiso o inexistente). */
export function accessDenied(error: unknown): boolean {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}
