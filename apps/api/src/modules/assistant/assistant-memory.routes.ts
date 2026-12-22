import {
  assistantMemoryIdParamsSchema,
  assistantMemorySettingsRequestSchema,
} from '@cartio/shared';
import { rateLimit } from 'express-rate-limit';
import type { RequestHandler, Router } from 'express';
import { requireRole } from '../../middlewares/authorization.ts';
import { RateLimitError } from '../../middlewares/problem.ts';
import { assistantPaths } from './assistant.paths.ts';
import {
  createAssistantMemoryController,
  type AssistantMemoryControllerDeps,
} from './assistant-memory.controller.ts';

export type AssistantMemoryRoutesDeps = AssistantMemoryControllerDeps & {
  authenticate: RequestHandler;
  rateLimiter?: RequestHandler;
};

const memoryRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new RateLimitError(60)),
});

/**
 * Rutas de la memoria de preferencias (RN-43). Solo el Cliente dueño de los datos: administrar sus
 * preferencias no exige el email verificado, porque borrar es un derecho aunque no pueda consultar.
 */
export function registerAssistantMemoryRoutes(
  router: Router,
  { authenticate, rateLimiter = memoryRateLimiter, ...controllerDeps }: AssistantMemoryRoutesDeps,
): void {
  const controller = createAssistantMemoryController(controllerDeps);
  const customer = [authenticate, requireRole('customer'), rateLimiter];

  router.get(assistantPaths.memories, ...customer, async (req, res) => {
    await controller.list(req.user?.id, res);
  });
  router.put(assistantPaths.memorySettings, ...customer, async (req, res) => {
    await controller.updateSettings(
      req.user?.id,
      assistantMemorySettingsRequestSchema.parse(req.body),
      res,
    );
  });
  router.delete(assistantPaths.memory, ...customer, async (req, res) => {
    const { memoryId } = assistantMemoryIdParamsSchema.parse(req.params);
    await controller.deleteOne(req.user?.id, memoryId, res);
  });
  router.delete(assistantPaths.memories, ...customer, async (req, res) => {
    await controller.deleteAll(req.user?.id, res);
  });
}
