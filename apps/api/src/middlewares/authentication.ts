import type { RequestHandler } from 'express';
import type { AccessTokenClaims } from '../lib/access-token.ts';
import { ApiError } from './problem.ts';
import type { AuthenticatedUser, GlobalRole } from './auth.types.ts';

type AuthenticationDeps = {
  verifyAccessToken: (token: string) => Promise<AccessTokenClaims>;
  findActivePrincipal: (
    userId: string,
    claims: AccessTokenClaims,
  ) => Promise<AuthenticatedUser | null>;
};

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

export function requireAuth(deps: AuthenticationDeps): RequestHandler {
  return async (req, _res, next) => {
    const authorization = req.headers.authorization;
    const match = authorization?.match(/^Bearer\s+([^\s]+)$/i);
    if (!match?.[1]) return next(unauthenticated());

    let claims: AccessTokenClaims;
    try {
      claims = await deps.verifyAccessToken(match[1]);
    } catch {
      return next(unauthenticated());
    }

    let principal: AuthenticatedUser | null;
    try {
      principal = await deps.findActivePrincipal(claims.userId, claims);
    } catch {
      return next(new ApiError(503, 'service_unavailable', 'El servicio no está disponible'));
    }

    // RN-22: un access token emitido antes de verificar no puede seguir usando la cuenta.
    if (
      !principal ||
      principal.role !== claims.role ||
      principal.emailVerified !== claims.emailVerified ||
      !isGlobalRole(principal.role)
    ) {
      return next(unauthenticated());
    }

    req.user = { ...principal, ...(claims.familyId && { familyId: claims.familyId }) };
    return next();
  };
}

function isGlobalRole(role: string): role is GlobalRole {
  return role === 'customer' || role === 'admin';
}
