import { revokeOtherSessionsRequestSchema, userSessionParamsSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { createAccountSessionsController } from './auth-account-sessions.controller.ts';
import type { AccountSessionsService } from './auth-account-sessions.service.ts';
import { authUnavailable } from './auth.routes.ts';

export const accountSessionPaths = {
  collection: '/sessions',
  item: '/sessions/:sessionId',
  revokeOthers: '/sessions/revoke-others',
} as const;

export function createAccountSessionsRouter(
  service: AccountSessionsService,
  authenticate?: RequestHandler,
) {
  const router = Router();
  const controller = createAccountSessionsController(service);
  // docs/roles.md: todos los roles con sesión; RN-22: también sin el email verificado.
  const requireSession = authenticate ?? authUnavailable;

  router.get(accountSessionPaths.collection, requireSession, async (req, res) => {
    await controller.list(req.user, res);
  });
  router.post(accountSessionPaths.revokeOthers, requireSession, async (req, res) => {
    revokeOtherSessionsRequestSchema.parse(req.body);
    await controller.revokeOthers(req.user, res);
  });
  router.delete(accountSessionPaths.item, requireSession, async (req, res) => {
    const { sessionId } = userSessionParamsSchema.parse(req.params);
    await controller.revoke(req.user, sessionId, res);
  });

  return router;
}
