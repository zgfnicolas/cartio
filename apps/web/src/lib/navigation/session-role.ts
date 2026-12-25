import type { MerchantMembership, ProfileResponse } from '@cartio/shared';

/** Rol que se muestra junto a la cuenta (#369). Qué puede hacer cada uno lo decide la API. */
export type SessionRole = 'admin' | 'owner' | 'staff' | 'customer';

/**
 * El rol global (RN-27) manda; para un cliente, sus membresías. `undefined` mientras falte un dato,
 * así la etiqueta nunca aparece y después cambia.
 */
export function sessionRoleFor(
  profile: Pick<ProfileResponse, 'role' | 'emailVerified'> | undefined,
  memberships: readonly Pick<MerchantMembership, 'role'>[] | undefined,
): SessionRole | undefined {
  if (!profile) return undefined;
  if (profile.role === 'admin') return 'admin';
  // RN-22: sin el email verificado la API no responde las membresías. Un dueño dado de alta con una
  // cuenta sin verificar (RN-20) se ve como cliente hasta que verifique: antes no puede operar.
  if (!profile.emailVerified) return 'customer';
  if (!memberships) return undefined;
  if (memberships.some((membership) => membership.role === 'owner')) return 'owner';
  if (memberships.some((membership) => membership.role === 'staff')) return 'staff';
  return 'customer';
}
