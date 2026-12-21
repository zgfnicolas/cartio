# app.ts, errores, validación y un módulo completo

Antes de copiar estos ejemplos, mirá lo que ya existe en `apps/api/src/`: nombres de archivos, helpers de errores y de OpenAPI. Reutilizalos y no crees versiones paralelas.

## app.ts
```ts
// apps/api/src/app.ts — arma la app, no escucha
import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type { Env } from './config/env.ts';
import type { Deps } from './deps.ts'; // ejemplo: no existe, el grafo real se arma en server.ts
import { errorHandler, routeNotFound } from './middlewares/problem.ts';
import { generalLimiter } from './shared/http/rate-limit.ts';
import { reviewsRoutes } from './modules/reviews/reviews.routes.ts';

export function createApp(env: Env, deps: Deps, logger: Logger): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS); // los saltos reales delante (Vercel → Render); verificá req.ip en logs

  app.use(pinoHttp({
    logger,
    genReqId: (req, res) => {
      const incoming = req.headers['x-request-id'];
      const id = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  }));
  app.use(helmet());
  app.use(cors({ origin: [env.WEB_ORIGIN], credentials: true, maxAge: 600 }));

  app.get('/api/health', (_req, res) => { res.json({ status: 'ok' }); }); // vida: sin consultar dependencias
  app.get('/api/health/ready', async (_req, res) => {
    if (deps.lifecycle.shuttingDown) return void res.status(503).json({ status: 'shuttingDown' });
    res.status((await deps.dbReady()) ? 200 : 503).json({ status: 'ok' });
  });

  app.use(express.json({ limit: '100kb' }));
  // Sin cookie-parser: la cookie del refresh la lee el módulo auth (docs/stack.md › Resuelto sin dependencia)
  app.use('/api', generalLimiter());
  app.use('/api/v1/reviews', reviewsRoutes(deps));

  app.use(routeNotFound);
  app.use(errorHandler(env));
  return app;
}
```
- `TRUST_PROXY_HOPS` es una variable nueva: si la agregás, sumala a `.env.example` y al esquema de entorno.
- La compresión y los estáticos los resuelven Vercel o Render, no Express.
- La API solo devuelve JSON: `helmet()` por defecto alcanza. `/api/docs` también es solo el JSON del OpenAPI, sin visor, así que no hay que ajustar la CSP (docs/stack.md).
- La cookie del refresh no pasa por un middleware global: la lee una función del módulo `auth` con las reglas de docs/stack.md › Resuelto sin dependencia.

## Middleware de errores (RFC 9457)
En Cartio hoy: el servicio lanza el error de su módulo (`ReviewError`, `RedemptionError`, `CheckoutError`, `AssistantProviderError`…, cada uno con un código), el controlador lo traduce a `ApiError(status, code, title)` y `RateLimitError` (`apps/api/src/middlewares/problem.ts`) y `errorHandler` lo serializa como RFC 9457. No existe una jerarquía `AppError`/`NotFoundError`/`ConflictError`/`DependencyError`; los nombres de abajo son un patrón de referencia y se adoptan solo con un ticket. El middleware real está en `apps/api/src/middlewares/problem.ts` (`problemFor` y `errorHandler`); el ejemplo de abajo es la versión de referencia con jerarquía.
```ts
// Ejemplo de referencia, no existe en el repo: apps/api/src/middlewares/problem.ts es el real
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, NotFoundError, UnavailableError, type ErrorCode } from '../errors.ts';
import type { Env } from '../../config/env.ts';

const STATUS = {
  VALIDATION_FAILED: 400, NOT_FOUND: 404, CONFLICT: 409, UNAUTHENTICATED: 401, FORBIDDEN: 403,
  RATE_LIMITED: 429, DEPENDENCY_FAILED: 502, TIMEOUT: 504, UNAVAILABLE: 503,
  INVARIANT_VIOLATION: 500, UNREACHABLE: 500,
} as const satisfies Record<ErrorCode, number>; // un código nuevo obliga a mapearlo

type Problem = { status: number; code: string; title: string; errors?: unknown; retryAfter?: number };

function toProblem(err: unknown): Problem {
  if (err instanceof UnavailableError) {
    // 503 con mensaje propio: no es un error interno, es "volvé en unos segundos"
    return { status: 503, code: err.code, title: err.message, retryAfter: err.retryAfterSeconds };
  }
  if (err instanceof AppError) {
    const status = STATUS[err.code];
    return { status, code: err.code, title: status < 500 ? err.message : 'Error interno' };
  }
  if (err instanceof ZodError) {
    return { status: 400, code: 'VALIDATION_FAILED', title: 'Datos inválidos',
      errors: err.issues.map((i) => ({ field: i.path.join('.'), message: i.message })) };
  }
  const type = (err as { type?: unknown } | null)?.type; // errores de body-parser
  if (type === 'entity.too.large') return { status: 413, code: 'PAYLOAD_TOO_LARGE', title: 'Cuerpo demasiado grande' };
  if (type === 'entity.parse.failed') return { status: 400, code: 'INVALID_JSON', title: 'JSON inválido' };
  return { status: 500, code: 'INTERNAL_ERROR', title: 'Error interno' };
}

export const routeNotFound: RequestHandler = (req, _res, next) => {
  next(new NotFoundError('Ruta', `${req.method} ${req.path}`));
};

export function errorHandler(env: Env): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err); // delega al handler por defecto, que corta la conexión
    const p = toProblem(err);
    // el único lugar que loguea
    if (p.status === 503) req.log.warn({ code: p.code }, 'request_unavailable'); // esperado bajo carga: sin stack
    else if (p.status === 502 || p.status === 504) req.log.warn({ err, code: p.code }, 'dependency_failed'); // falla de afuera: con la causa
    else if (p.status >= 500) req.log.error({ err, code: p.code }, 'request_failed'); // bug propio: con stack
    else req.log.warn({ code: p.code }, 'request_rejected');
    if (p.retryAfter !== undefined) res.set('Retry-After', String(p.retryAfter));
    res.status(p.status).type('application/problem+json').json({
      type: 'about:blank',
      title: p.title,
      status: p.status,
      code: p.code,
      instance: req.originalUrl,
      requestId: req.id,
      ...(p.errors ? { errors: p.errors } : {}),
      ...(env.NODE_ENV === 'development' && p.status >= 500 ? { debug: String((err as Error)?.stack ?? err) } : {}),
    });
  };
}
```
- La regla `.agents/rules/api.md` fija el 400 para validación. Si el repo ya usa otro código, seguí el del repo.
- `429` sale del rate limiter con el mismo formato (ver seguridad-y-limites.md).

## Validación (Express 5)
En Express 5, `req.query` es un getter (no se reasigna) y `req.body` es `undefined` si no hay parser. Lo validado se guarda aparte:

```ts
// Ejemplo (no existe en el repo): apps/api/src/middlewares/validate.ts
import type { RequestHandler } from 'express';
import type { z } from 'zod';

declare global {
  namespace Express {
    interface Request { validated: { body?: unknown; query?: unknown; params?: unknown } }
  }
}

export function validate(s: { body?: z.ZodType; query?: z.ZodType; params?: z.ZodType }): RequestHandler {
  return (req, _res, next) => {
    req.validated = {
      body: s.body?.parse(req.body ?? {}),
      query: s.query?.parse(req.query),
      params: s.params?.parse(req.params),
    };
    next(); // un ZodError llega al manejador de errores → 400
  };
}
```

## Un módulo completo: crear una reseña (RN-10, RN-11)
```ts
// reviews.schemas.ts (o packages/shared si lo usa la web)
export const CreateReviewBody = z.strictObject({
  visitId: z.uuid(),
  score: z.number().int().min(1).max(5),
  text: z.string().trim().min(1).max(1000),
});
export type CreateReviewBody = z.infer<typeof CreateReviewBody>;
```
```ts
// reviews.routes.ts — sin lógica
export function reviewsRoutes(deps: Deps): Router {
  const r = Router();
  const ctrl = createReviewsController(deps.reviews);
  r.post('/', requireAuth, validate({ body: CreateReviewBody }), ctrl.create);
  return r;
}
```
```ts
// reviews.controller.ts — HTTP ↔ servicio
export function createReviewsController(service: ReviewsService) {
  return {
    create: async (req: Request, res: Response) => {
      const body = req.validated.body as CreateReviewBody; // ya pasó por el esquema
      const review = await service.create(req.user.id, body);
      res.status(201).location(`/api/v1/reviews/${review.id}`).set('Cache-Control', 'no-store').json(review);
    },
  };
}
```
```ts
// reviews.service.ts — reglas y transacción; no conoce req ni res
export function createReviewsService(deps: { db: Db; repo: ReviewsRepository; visits: VisitsService }) {
  return {
    async create(userId: UserId, input: CreateReviewBody) {
      return deps.db.transaction(async (tx) => {
        const visit = await deps.visits.getOwn(tx, userId, input.visitId); // 404 si no es suya
        if (!visit.validated) throw new ConflictError('La visita no está verificada');   // RN-10
        if (await deps.repo.existsForVisit(tx, visit.id)) {
          throw new ConflictError('Ya hay una reseña para esta visita');                 // RN-11
        }
        return deps.repo.insert(tx, { userId, merchantId: visit.merchantId, ...input });
      });
    },
  };
}
```
- RN-11 también tiene que estar garantizada por un índice único en la base (`reviews.visit_id`). Si no existe, hace falta una migración, y eso requiere confirmación.
- El repositorio recibe `tx` y usa el query builder de Drizzle. Nunca `sql.raw` con datos del usuario.
