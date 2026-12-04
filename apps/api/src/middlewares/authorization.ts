import type { RequestHandler } from 'express';
import { z } from 'zod';
import { ApiError } from './problem.ts';
import type { GlobalRole, MerchantRole } from './auth.types.ts';

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
const forbidden = () => new ApiError(403, 'forbidden', 'No tenés permiso para esta acción');
const merchantNotFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');

export function requireVerified(): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthenticated());
    if (!req.user.emailVerified) return next(forbidden());
    return next();
  };
}

export function requireRole(role: GlobalRole): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthenticated());
    if (req.user.role !== role) return next(forbidden());
    return next();
  };
}

export type MembershipResult = {
  role: MerchantRole;
  merchantActive: boolean;
};

export type FindMembership = (
  userId: string,
  merchantId: string,
) => Promise<MembershipResult | null>;

export function requireMembership(
  roles: readonly MerchantRole[],
  findMembership: FindMembership,
): RequestHandler {
  return async (req, _res, next) => {
    const user = req.user;
    if (!user) return next(unauthenticated());

    const parsedMerchantId = z.uuid().safeParse(req.params.merchantId);
    if (!parsedMerchantId.success) {
      return next(new ApiError(400, 'validation_failed', 'Revisá el identificador del comercio'));
    }
    const merchantId = parsedMerchantId.data;

    // RN-27: un administrador nunca opera como miembro de un comercio.
    if (user.role === 'admin') return next(merchantNotFound());

    let membership: MembershipResult | null;
    try {
      membership = await findMembership(user.id, merchantId);
    } catch {
      return next(new ApiError(503, 'service_unavailable', 'El servicio no está disponible'));
    }

    if (!membership || !membership.merchantActive) return next(merchantNotFound());
    if (!roles.includes(membership.role)) return next(forbidden());

    req.membership = { merchantId, role: membership.role };
    return next();
  };
}
