import { assistantQueryRequestSchema } from '@cartio/shared';
import { rateLimit } from 'express-rate-limit';
import { Router, type Request, type RequestHandler, type Response } from 'express';
import { requireRole, requireVerified } from '../../middlewares/authorization.ts';
import { RateLimitError } from '../../middlewares/problem.ts';
import { authUnavailable } from '../auth/auth.routes.ts';
import { assistantPaths } from './assistant.paths.ts';
import {
  registerAssistantMemoryRoutes,
  type AssistantMemoryRoutesDeps,
} from './assistant-memory.routes.ts';

export type AssistantQueryHandler = (
  customerId: string,
  input: ReturnType<typeof assistantQueryRequestSchema.parse>,
  response: Response,
  request: Request,
) => Promise<void>;

type AssistantRouterDeps = {
  handleQuery: AssistantQueryHandler;
  authenticate?: RequestHandler;
  ipRateLimiter?: RequestHandler;
  /** Memoria de preferencias (RN-43); sin ella no se montan sus rutas. */
  memory?: Omit<AssistantMemoryRoutesDeps, 'authenticate'>;
};

const assistantIpRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new RateLimitError(60)),
});

export function createAssistantRouter({
  handleQuery,
  authenticate = authUnavailable,
  ipRateLimiter = assistantIpRateLimiter,
  memory,
}: AssistantRouterDeps): Router {
  const router = Router();
  const verifiedCustomer = [authenticate, requireRole('customer'), requireVerified()];

  router.post(assistantPaths.queries, ...verifiedCustomer, ipRateLimiter, async (req, res) => {
    const input = assistantQueryRequestSchema.parse(req.body);
    const customerId = req.user?.id;
    if (!customerId) throw new Error('Falta el Cliente autenticado en la ruta del asistente');
    await handleQuery(customerId, input, res, req);
  });

  if (memory) registerAssistantMemoryRoutes(router, { ...memory, authenticate });

  return router;
}
