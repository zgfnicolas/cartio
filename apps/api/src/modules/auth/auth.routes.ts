import {
  demoLoginRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  verifyEmailRequestSchema,
} from '@cartio/shared';
import { Router, type Request, type RequestHandler } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { AUTH_PATH, readRefreshCookieOrClear, requireSessionOrigin } from './auth-cookie.ts';
import { createAccountRateLimits, type AccountRateLimits } from './auth-rate-limits.ts';
import {
  createAuthSessionsController,
  type AuthSessionsControllerDeps,
} from './auth-sessions.controller.ts';
import { createAuthController, type AuthControllerDeps } from './auth.controller.ts';

export const authPaths = {
  base: AUTH_PATH,
  register: '/register',
  verifyEmail: '/verify-email',
  resendVerification: '/resend-verification',
  forgotPassword: '/forgot-password',
  resetPassword: '/reset-password',
  login: '/login',
  demoLogin: '/demo-login',
  refresh: '/refresh',
  logout: '/logout',
} as const;

type AuthRouterDeps = AuthControllerDeps & {
  rateLimits?: AccountRateLimits;
};

export const authUnavailable: RequestHandler = (_req, _res, next) =>
  next(new ApiError(503, 'sessions_not_configured', 'El servicio de sesión no está disponible'));

const clientIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? '';

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();
  const controller = createAuthController(deps);
  const rateLimits = deps.rateLimits ?? createAccountRateLimits();

  // HU-01: el registro es público detrás del proxy de la API.
  router.post(authPaths.register, async (req, res) => {
    rateLimits.consumeRegistration(clientIp(req));
    const input = registerRequestSchema.parse(req.body);
    // RNF-08: el cupo de reenvío por email se gasta en todo registro, exista o no la cuenta, para
    // que un 429 posterior en `resend-verification` no revele si el email estaba pendiente.
    await controller.register(input, rateLimits.tryConsumeResendEmail(input.email), res);
  });

  // RN-22: el token de email autoriza la operación sin una sesión de inicio de sesión.
  router.post(authPaths.verifyEmail, async (req, res) => {
    await controller.verifyEmail(verifyEmailRequestSchema.parse(req.body), res);
  });

  router.post(authPaths.forgotPassword, async (req, res) => {
    const { email } = forgotPasswordRequestSchema.parse(req.body);
    rateLimits.consumePasswordRecovery(clientIp(req), email);
    await controller.forgotPassword(email, res);
  });
  router.post(authPaths.resetPassword, async (req, res) => {
    await controller.resetPassword(
      resetPasswordRequestSchema.parse(req.body),
      req.get('user-agent') ?? null,
      res,
    );
  });

  // RN-22: el reenvío es público por email, como la recuperación. El cupo se gasta antes de
  // consultar la cuenta, así el 429 sale exista o no.
  router.post(authPaths.resendVerification, async (req, res) => {
    const { email } = resendVerificationRequestSchema.parse(req.body);
    rateLimits.consumeResend(clientIp(req), email);
    await controller.resendVerification(email, res);
  });

  return router;
}

export function createAuthSessionsRouter(deps: AuthSessionsControllerDeps): Router {
  const router = Router();
  const controller = createAuthSessionsController(deps);
  const checkOrigin = requireSessionOrigin(deps.webOrigin);

  // El login es público. Refresh y logout se autorizan con la cookie del dispositivo.
  router.post(authPaths.login, async (req, res) => {
    const input = loginRequestSchema.parse(req.body);
    await controller.login(input, clientIp(req), req.get('User-Agent'), res);
  });
  if (deps.demoMode === true) {
    // El acceso rápido de demo solo se expone cuando el entorno lo habilita (#290).
    router.post(authPaths.demoLogin, async (req, res) => {
      const input = demoLoginRequestSchema.parse(req.body);
      await controller.demoLogin(input, clientIp(req), req.get('User-Agent'), res);
    });
  }
  router.post(authPaths.refresh, checkOrigin, async (req, res) => {
    const refreshToken = readRefreshCookieOrClear(req.get('Cookie'), res);
    await controller.refresh(refreshToken, req.get('User-Agent'), res);
  });
  router.post(authPaths.logout, checkOrigin, async (req, res) => {
    await controller.logout(readRefreshCookieOrClear(req.get('Cookie'), res), res);
  });

  return router;
}
