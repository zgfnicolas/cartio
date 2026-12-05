import { sessionResponseSchema, type LoginRequest } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { REFRESH_COOKIE_NAME, refreshCookieOptions } from './auth-cookie.ts';
import { createAccountRateLimits, type AccountRateLimits } from './auth-rate-limits.ts';
import {
  AuthSessionError,
  type AuthSessionsService,
  type SessionCredentials,
} from './auth-sessions.service.ts';

export type AuthSessionsControllerDeps = {
  service: AuthSessionsService;
  webOrigin: string;
  rateLimits?: AccountRateLimits;
  now?: () => Date;
};

const sessionProblems = {
  invalid_credentials: { status: 401, title: 'Email o contraseña incorrectos' },
  unauthenticated: { status: 401, title: 'Iniciá sesión para continuar' },
  sessions_not_configured: { status: 503, title: 'El servicio de sesión no está disponible' },
} as const;

function toApiError(error: unknown): never {
  if (!(error instanceof AuthSessionError)) throw error;
  const problem = sessionProblems[error.code];
  throw new ApiError(problem.status, error.code, problem.title);
}

export function createAuthSessionsController({
  service,
  rateLimits = createAccountRateLimits(),
  now = () => new Date(),
}: AuthSessionsControllerDeps) {
  function sendSession(
    res: Response,
    { accessToken, refreshToken, expiresAt }: SessionCredentials,
  ) {
    const body = sessionResponseSchema.parse({ accessToken });
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      ...refreshCookieOptions,
      maxAge: Math.max(0, expiresAt.getTime() - now().getTime()),
    });
    res.status(200).json(body);
  }

  return {
    async login(input: LoginRequest, ip: string, res: Response) {
      const release = rateLimits.reserveLogin(ip, input.email);
      const session = await service.login(input).catch((error: unknown) => {
        if (!(error instanceof AuthSessionError && error.code === 'invalid_credentials')) release();
        return toApiError(error);
      });
      release();
      sendSession(res, session);
    },

    async refresh(refreshToken: string | undefined, res: Response) {
      sendSession(res, await service.refresh(refreshToken).catch(toApiError));
    },

    async logout(refreshToken: string | undefined, res: Response) {
      await service.logout(refreshToken);
      res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions);
      res.status(204).end();
    },
  };
}
