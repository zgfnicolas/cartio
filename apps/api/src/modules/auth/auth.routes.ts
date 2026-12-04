import {
  loginRequestSchema,
  registerRequestSchema,
  verifyEmailRequestSchema,
} from '@cartio/shared';
import { Router } from 'express';
import { AUTH_PATH, readRefreshCookie, requireSessionOrigin } from './auth-cookie.ts';
import {
  createAuthSessionsController,
  type AuthSessionsControllerDeps,
} from './auth-sessions.controller.ts';
import { createAuthController, type AuthControllerDeps } from './auth.controller.ts';

export const authPaths = {
  base: AUTH_PATH,
  register: '/register',
  verifyEmail: '/verify-email',
  login: '/login',
  refresh: '/refresh',
  logout: '/logout',
} as const;

export function createAuthRouter(deps: AuthControllerDeps): Router {
  const router = Router();
  const controller = createAuthController(deps);

  // HU-01: el registro es público detrás del proxy de la API.
  router.post(authPaths.register, async (req, res) => {
    await controller.register(registerRequestSchema.parse(req.body), res);
  });

  // RN-22: el token de email autoriza la operación sin una sesión de inicio de sesión.
  router.post(authPaths.verifyEmail, async (req, res) => {
    await controller.verifyEmail(verifyEmailRequestSchema.parse(req.body), res);
  });

  return router;
}

export function createAuthSessionsRouter(deps: AuthSessionsControllerDeps): Router {
  const router = Router();
  const controller = createAuthSessionsController(deps);
  const checkOrigin = requireSessionOrigin(deps.webOrigin);

  // El login es público. Refresh y logout se autorizan con la cookie del dispositivo.
  router.post(authPaths.login, async (req, res) => {
    await controller.login(loginRequestSchema.parse(req.body), res);
  });
  router.post(authPaths.refresh, checkOrigin, async (req, res) => {
    await controller.refresh(readRefreshCookie(req.get('Cookie')), res);
  });
  router.post(authPaths.logout, checkOrigin, async (req, res) => {
    await controller.logout(readRefreshCookie(req.get('Cookie')), res);
  });

  return router;
}
