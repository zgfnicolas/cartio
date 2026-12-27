import { Router, type RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { RateLimitError } from '../../middlewares/problem.ts';
import { createMerchantAnalyticsController } from './merchants-analytics.controller.ts';
import type { MerchantAnalyticsService } from './merchants-analytics.service.ts';
import { createMerchantMetricsController } from './merchants-metrics.controller.ts';
import type { MerchantMetricsService } from './merchants-metrics.service.ts';

export const merchantMetricsPaths = {
  base: '/api/v1/merchants',
  metrics: '/:merchantId/metrics',
  overview: '/:merchantId/metrics/overview',
  operations: '/:merchantId/metrics/operations',
  customers: '/:merchantId/metrics/customers',
  loyalty: '/:merchantId/metrics/loyalty',
  diagnosis: '/:merchantId/metrics/diagnosis',
  goals: '/:merchantId/metrics/goals',
  export: '/:merchantId/metrics/export',
} as const;

function createAnalyticsRateLimiters() {
  const keyGenerator = (req: Parameters<RequestHandler>[0]) =>
    req.user?.id ?? ipKeyGenerator(req.ip ?? '0.0.0.0');

  const build = (windowMs: number, limit: number, retryAfterSeconds: number) =>
    rateLimit({
      windowMs,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      keyGenerator,
      handler: (_req, _res, next) => next(new RateLimitError(retryAfterSeconds)),
    });

  return {
    readLimiter: build(60_000, 60, 60),
    goalsWriteLimiter: build(60_000, 20, 60),
    exportLimiter: build(5 * 60_000, 10, 300),
  };
}

function mountAnalyticsRoutes(
  router: Router,
  ownerOnly: RequestHandler[],
  noStore: RequestHandler,
  analyticsService: MerchantAnalyticsService,
) {
  const analytics = createMerchantAnalyticsController(analyticsService);
  const { readLimiter, goalsWriteLimiter, exportLimiter } = createAnalyticsRateLimiters();

  router.get(
    merchantMetricsPaths.overview,
    noStore,
    ...ownerOnly,
    readLimiter,
    async (req, res) => {
      await analytics.overview(req, res);
    },
  );
  router.get(
    merchantMetricsPaths.operations,
    noStore,
    ...ownerOnly,
    readLimiter,
    async (req, res) => {
      await analytics.operations(req, res);
    },
  );
  router.get(
    merchantMetricsPaths.customers,
    noStore,
    ...ownerOnly,
    readLimiter,
    async (req, res) => {
      await analytics.customers(req, res);
    },
  );
  router.get(merchantMetricsPaths.loyalty, noStore, ...ownerOnly, readLimiter, async (req, res) => {
    await analytics.loyalty(req, res);
  });
  router.get(
    merchantMetricsPaths.diagnosis,
    noStore,
    ...ownerOnly,
    readLimiter,
    async (req, res) => {
      await analytics.diagnosis(req, res);
    },
  );
  router.get(merchantMetricsPaths.goals, noStore, ...ownerOnly, readLimiter, async (req, res) => {
    await analytics.getGoals(req, res);
  });
  router.put(
    merchantMetricsPaths.goals,
    noStore,
    ...ownerOnly,
    goalsWriteLimiter,
    async (req, res) => {
      await analytics.upsertGoals(req, res);
    },
  );
  router.get(
    merchantMetricsPaths.export,
    noStore,
    ...ownerOnly,
    exportLimiter,
    async (req, res) => {
      await analytics.exportReport(req, res);
    },
  );
}

export function createMerchantMetricsRouter(
  service: MerchantMetricsService,
  authenticate: RequestHandler,
  findMembership: FindMembership,
  analyticsService?: MerchantAnalyticsService,
): Router {
  const router = Router();
  const controller = createMerchantMetricsController(service);
  // docs/roles.md: solo dueño verificado del comercio activo (RN-22, RN-24, RN-27); un empleado recibe 403.
  const ownerOnly = [authenticate, requireMembership(['owner'], findMembership), requireVerified()];

  // docs/sad.md: datos privados del comercio nunca se cachean; acotado a esta ruta para no afectar rutas públicas hermanas.
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  router.get(merchantMetricsPaths.metrics, noStore, ...ownerOnly, async (req, res) => {
    await controller.get(req.membership?.merchantId, res);
  });

  if (analyticsService) {
    mountAnalyticsRoutes(router, ownerOnly, noStore, analyticsService);
  }

  return router;
}
