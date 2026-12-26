import { sessionResponseSchema, type DemoLoginRequest, type LoginRequest } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  REFRESH_COOKIE_NAME,
  clearSessionCookies,
  clearSessionIndicatorCookie,
  refreshCookieOptions,
  setSessionIndicatorCookie,
} from './auth-cookie.ts';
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
  demoMode?: boolean;
};

const sessionProblems = {
  invalid_credentials: { status: 401, title: 'Email o contraseña incorrectos' },
  unauthenticated: { status: 401, title: 'Iniciá sesión para continuar' },
  sessions_not_configured: { status: 503, title: 'El servicio de sesión no está disponible' },
  demo_disabled: { status: 404, title: 'No encontramos esta ruta' },
  demo_account_unavailable: {
    status: 503,
    title: 'La cuenta de demo no está disponible en este entorno',
  },
} as const;

function toApiError(error: unknown): never {
  if (!(error instanceof AuthSessionError)) throw error;
  const problem = sessionProblems[error.code];
  const code = error.code === 'demo_disabled' ? 'not_found' : error.code;
  throw new ApiError(problem.status, code, problem.title);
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
    const maxAge = Math.max(0, expiresAt.getTime() - now().getTime());
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, { ...refreshCookieOptions, maxAge });
    // La indicadora le avisa a `proxy.ts` que hay sesión; dura lo mismo que el refresh (#301).
    setSessionIndicatorCookie(res, maxAge);
    res.status(200).json(body);
  }

  return {
    async login(input: LoginRequest, ip: string, userAgent: string | undefined, res: Response) {
      const release = rateLimits.reserveLogin(ip, input.email);
      const session = await service.login(input, userAgent).catch((error: unknown) => {
        if (!(error instanceof AuthSessionError && error.code === 'invalid_credentials')) release();
        return toApiError(error);
      });
      release();
      sendSession(res, session);
    },

    async demoLogin(
      input: DemoLoginRequest,
      ip: string,
      userAgent: string | undefined,
      res: Response,
    ) {
      rateLimits.consumeDemoLogin(ip);
      const session = await service.demoLogin(input, userAgent).catch(toApiError);
      sendSession(res, session);
    },

    async refresh(refreshToken: string | undefined, userAgent: string | undefined, res: Response) {
      const session = await service.refresh(refreshToken, userAgent).catch((error: unknown) => {
        // Sesión vencida, revocada o reutilizada: la web ya no tiene que tratarla como abierta.
        if (error instanceof AuthSessionError && error.code === 'unauthenticated') {
          clearSessionIndicatorCookie(res);
        }
        return toApiError(error);
      });
      sendSession(res, session);
    },

    async logout(refreshToken: string | undefined, res: Response) {
      await service.logout(refreshToken);
      clearSessionCookies(res);
      res.status(204).end();
    },
  };
}
