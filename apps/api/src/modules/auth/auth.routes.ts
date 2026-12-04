import { registerRequestSchema, verifyEmailRequestSchema } from '@cartio/shared';
import { Router } from 'express';
import { createAuthController, type AuthControllerDeps } from './auth.controller.ts';

export const authPaths = {
  base: '/api/v1/auth',
  register: '/register',
  verifyEmail: '/verify-email',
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
