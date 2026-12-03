import express, { type Express, type Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Env } from './config/env.ts';
import { buildHealthPayload, createReadyHandler } from './health.ts';
import { sendProblem } from './middlewares/problem.ts';
import { requireProxySecret } from './middlewares/proxy-secret.ts';

export type AppDeps = {
  env: Pick<Env, 'TRUST_PROXY_HOPS' | 'PROXY_SECRET'>;
  checkDatabase: () => Promise<void>;
  readyTimeoutMs?: number;
  diagnostics?: Router; // temporal (#31): solo en la rama chore/31-diagnosticos-render
};

export function createApp(deps: AppDeps): Express {
  const { env, checkDatabase } = deps;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  // Sin dependencias: es el health check de Render y tiene que responder aunque caiga la base.
  app.get('/api/health', (_req, res) => {
    res.status(200).json(buildHealthPayload());
  });

  app.use(requireProxySecret(env.PROXY_SECRET));

  // 30 por minuto por IP (docs/sad.md › Abuso y red); estado nuevo por app para los tests.
  const readyLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) =>
      sendProblem(res, {
        status: 429,
        code: 'rate_limited',
        title: 'Demasiados pedidos, probá en un minuto',
      }),
  });
  app.get(
    '/api/health/ready',
    readyLimiter,
    createReadyHandler({ checkDatabase, timeoutMs: deps.readyTimeoutMs ?? 2000 }),
  );

  if (deps.diagnostics) app.use('/api/_diag', deps.diagnostics);

  app.use((_req, res) =>
    sendProblem(res, { status: 404, code: 'not_found', title: 'No encontramos esta ruta' }),
  );

  return app;
}
