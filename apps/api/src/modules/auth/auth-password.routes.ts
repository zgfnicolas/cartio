import { changePasswordRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import type { AccountRateLimits } from './auth-rate-limits.ts';
import {
  createPasswordController,
  type PasswordControllerDeps,
} from './auth-password.controller.ts';
import { authUnavailable } from './auth.routes.ts';

export const passwordPaths = { change: '/password' } as const;

type PasswordRouterDeps = PasswordControllerDeps & {
  rateLimits: Pick<AccountRateLimits, 'consumePasswordChange'>;
  authenticate?: RequestHandler | undefined;
};

export function createPasswordRouter(deps: PasswordRouterDeps): Router {
  const router = Router();
  const controller = createPasswordController(deps);
  // docs/roles.md: todos los roles con sesión; RN-22: también sin el email verificado. Se
  // autoriza con el bearer y no con una cookie, así que no hace falta revisar el origen.
  const authenticate = deps.authenticate ?? authUnavailable;

  router.post(passwordPaths.change, authenticate, async (req, res) => {
    // RNF-08: cada intento cuenta, también los de una contraseña actual incorrecta.
    if (req.user) deps.rateLimits.consumePasswordChange(req.user.id);
    await controller.change(
      req.user,
      changePasswordRequestSchema.parse(req.body),
      req.get('user-agent') ?? null,
      res,
    );
  });

  return router;
}
