'use client';

import type { ProfileResponse } from '@cartio/shared';

import { useMerchantMemberships } from '@/lib/cashier/use-merchant-memberships';

import { sessionRoleFor, type SessionRole } from './session-role';

/** Rol de quien ingresó, a partir de `GET /me` y, para un cliente verificado, sus membresías. */
export function useSessionRole(profile: ProfileResponse | undefined): SessionRole | undefined {
  const memberships = useMerchantMemberships(profile?.role === 'customer' && profile.emailVerified);
  return sessionRoleFor(profile, memberships.data?.items);
}
