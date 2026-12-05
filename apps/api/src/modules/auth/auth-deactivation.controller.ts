import type { DeactivateAccountRequest } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { REFRESH_COOKIE_NAME, refreshCookieOptions } from './auth-cookie.ts';
import { DeactivationError, type DeactivationService } from './auth-deactivation.service.ts';

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

function toApiError(error: unknown): never {
  if (!(error instanceof DeactivationError)) throw error;
  switch (error.code) {
    case 'unauthenticated':
      throw unauthenticated();
    case 'incorrect_password':
      throw new ApiError(403, error.code, 'La contraseña es incorrecta');
    case 'merchant_owner':
      throw new ApiError(
        409,
        error.code,
        'Para darte de baja, primero tienen que transferir tu comercio',
      );
  }
}

export function createDeactivationController(service: DeactivationService) {
  return async (userId: string | undefined, input: DeactivateAccountRequest, res: Response) => {
    if (!userId) throw unauthenticated();
    await service.deactivate(userId, input).catch(toApiError);
    res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions);
    res.status(204).end();
  };
}
