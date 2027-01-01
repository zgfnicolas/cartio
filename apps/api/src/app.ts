import express, { type Express, type Router } from 'express';
import type { IncomingMessage } from 'node:http';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import type { Env } from './config/env.ts';
import { buildHealthPayload, createReadyHandler } from './health.ts';
import { ApiError, errorHandler } from './middlewares/problem.ts';
import { requireProxySecret } from './middlewares/proxy-secret.ts';
import { openApiDocument } from './openapi.ts';
import { FREE_TEXT_LOG_PATHS } from './log-redaction.ts';
import { logger } from './logger.ts';
import { profilePaths } from './modules/auth/auth-profile.routes.ts';
import { authPaths } from './modules/auth/auth.routes.ts';
import { adminMerchantPaths } from './modules/admin/admin-merchants.routes.ts';
import { favoritePaths } from './modules/merchants/merchants-favorites.routes.ts';
import { merchantCategoryLeadersPaths } from './modules/merchants/merchants-category-leaders.routes.ts';
import { merchantListingPaths } from './modules/merchants/merchants-listing.routes.ts';
import { merchantMapPaths } from './modules/merchants/merchants-map.routes.ts';
import { merchantMetricsPaths } from './modules/merchants/merchants-metrics.routes.ts';
import { merchantNearbyPaths } from './modules/merchants/merchants-nearby.routes.ts';
import { merchantOnboardingPaths } from './modules/merchants/merchants-onboarding.routes.ts';
import { merchantPaths } from './modules/merchants/merchants.routes.ts';
import { menuPaths } from './modules/menu/menu.paths.ts';
import { homePaths } from './modules/home/home.routes.ts';
import { menuCatalogPaths } from './modules/menu/menu-catalog.routes.ts';
import { publicReviewPaths } from './modules/reviews/reviews-public.routes.ts';
import { reviewPhotoPaths } from './modules/reviews/reviews-photos.routes.ts';
import { reviewFlagPaths } from './modules/reviews/reviews-flags.routes.ts';
import { reviewModerationPaths } from './modules/reviews/reviews-moderation.routes.ts';
import { reviewReplyPaths } from './modules/reviews/reviews-replies.routes.ts';
import { reviewPaths } from './modules/reviews/reviews.routes.ts';
import { stampProgramPaths } from './modules/stamps/stamps-program.routes.ts';
import { assistantPaths } from './modules/assistant/assistant.paths.ts';

export type AppDeps = {
  requestLogger?: typeof logger;
  env: Pick<Env, 'TRUST_PROXY_HOPS' | 'PROXY_SECRET'>;
  checkDatabase: () => Promise<void>;
  readyTimeoutMs?: number;
  auth?: Router;
  profile?: Router;
  favorites?: Router;
  admin?: Router;
  home?: Router;
  merchantCategoryLeaders?: Router;
  merchantListing?: Router;
  merchantMap?: Router;
  merchantMetrics?: Router;
  merchantNearby?: Router;
  merchantOnboarding?: Router;
  stampProgram?: Router;
  merchants?: Router;
  menu?: Router;
  menuCatalog?: Router;
  publicReviews?: Router;
  reviews?: Router;
  reviewFlags?: Router;
  reviewModeration?: Router;
  reviewPhotos?: Router;
  reviewReplies?: Router;
  assistant?: Router;
};

export function createApp(deps: AppDeps): Express {
  const { env, checkDatabase } = deps;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(
    pinoHttp({
      logger: deps.requestLogger ?? logger,
      genReqId: (req, res) => {
        const incomingId = req.headers['x-request-id'];
        const requestId =
          typeof incomingId === 'string' && /^[\w.-]{1,128}$/.test(incomingId)
            ? incomingId
            : randomUUID();
        res.setHeader('X-Request-Id', requestId);
        return requestId;
      },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers.x-proxy-secret',
          'res.headers.set-cookie',
          'res.headers.authorization',
          'req.body.password',
          'req.body.currentPassword',
          'req.body.newPassword',
          'req.body.token',
          'req.body.refreshToken',
          'req.body.location',
          'req.body.latitude',
          'req.body.longitude',
          'req.body.lat',
          'req.body.lng',
          'req.body.accuracy',
          // Texto libre de las personas (RN-42, #322): red de seguridad, no se registra nunca.
          ...FREE_TEXT_LOG_PATHS,
        ],
        censor: '[REDACTED]',
      },
      serializers: {
        req: (
          req: IncomingMessage & {
            id?: string | number;
            remoteAddress?: string;
            remotePort?: number;
          },
        ) => ({
          id: req.id,
          method: req.method,
          url: req.url?.split('?')[0],
          headers: req.headers,
          remoteAddress: req.remoteAddress,
          remotePort: req.remotePort,
        }),
      },
    }),
  );
  app.use(helmet());
  app.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '100kb' }));

  // Sin dependencias: es el health check de Render y tiene que responder aunque caiga la base.
  app.get('/api/health', (_req, res) => {
    res.status(200).json(buildHealthPayload());
  });

  app.use(requireProxySecret(env.PROXY_SECRET));

  app.get('/api/docs', (_req, res) => res.json(openApiDocument));

  // 30 por minuto por IP (docs/sad.md › Abuso y red); estado nuevo por app para los tests.
  const readyLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new ApiError(429, 'rate_limited', 'Demasiados pedidos, probá en un minuto')),
  });
  app.get(
    '/api/health/ready',
    readyLimiter,
    createReadyHandler({ checkDatabase, timeoutMs: deps.readyTimeoutMs ?? 2000 }),
  );

  if (deps.auth) app.use(authPaths.base, deps.auth);
  if (deps.favorites) app.use(favoritePaths.base, deps.favorites);
  if (deps.profile) app.use(profilePaths.base, deps.profile);
  if (deps.admin) app.use(adminMerchantPaths.base, deps.admin);
  // Montado antes de `deps.merchants` para que `/category-leaders` nunca colisione con `/:slug`.
  if (deps.merchantCategoryLeaders) {
    app.use(merchantCategoryLeadersPaths.base, deps.merchantCategoryLeaders);
  }
  if (deps.merchantListing) app.use(merchantListingPaths.base, deps.merchantListing);
  if (deps.merchantMap) app.use(merchantMapPaths.base, deps.merchantMap);
  if (deps.merchantNearby) app.use(merchantNearbyPaths.base, deps.merchantNearby);
  if (deps.merchantOnboarding) app.use(merchantOnboardingPaths.base, deps.merchantOnboarding);
  if (deps.merchantMetrics) app.use(merchantMetricsPaths.base, deps.merchantMetrics);
  if (deps.stampProgram) app.use(stampProgramPaths.base, deps.stampProgram);
  if (deps.merchants) app.use(merchantPaths.base, deps.merchants);
  if (deps.menu) app.use(menuPaths.base, deps.menu);
  if (deps.home) app.use(homePaths.base, deps.home);
  if (deps.menuCatalog) app.use(menuCatalogPaths.base, deps.menuCatalog);
  if (deps.publicReviews) app.use(publicReviewPaths.base, deps.publicReviews);
  if (deps.reviews) app.use(reviewPaths.base, deps.reviews);
  if (deps.reviewFlags) app.use(reviewFlagPaths.base, deps.reviewFlags);
  if (deps.reviewModeration) app.use(reviewModerationPaths.base, deps.reviewModeration);
  if (deps.reviewPhotos) app.use(reviewPhotoPaths.base, deps.reviewPhotos);
  if (deps.reviewReplies) app.use(reviewReplyPaths.base, deps.reviewReplies);
  if (deps.assistant) app.use(assistantPaths.base, deps.assistant);
  app.use((_req, _res, next) => next(new ApiError(404, 'not_found', 'No encontramos esta ruta')));
  app.use(errorHandler);

  return app;
}
