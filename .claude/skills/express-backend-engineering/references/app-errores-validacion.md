# app.ts, errores, validación y un módulo completo

Antes de copiar estos ejemplos, mirá lo que ya existe en `apps/api/src/`: nombres de archivos, helpers de errores y de OpenAPI. Reutilizalos y no crees versiones paralelas.

## app.ts
```ts
// apps/api/src/app.ts — arma la app, no escucha
import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type { Env } from './config/env.ts';
import type { Deps } from './deps.ts';
import { manejadorDeErrores, rutaNoEncontrada } from './shared/http/errores.ts';
import { limiteGeneral } from './shared/http/rate-limit.ts';
import { resenasRoutes } from './modules/resenas/resenas.routes.ts';

export function crearApp(env: Env, deps: Deps, logger: Logger): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS); // los saltos reales delante (Vercel → Render); verificá req.ip en logs

  app.use(pinoHttp({
    logger,
    genReqId: (req, res) => {
      const entrante = req.headers['x-request-id'];
      const id = typeof entrante === 'string' && /^[\w-]{8,64}$/.test(entrante) ? entrante : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
    redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  }));
  app.use(helmet());
  app.use(cors({ origin: [env.WEB_ORIGIN], credentials: true, maxAge: 600 }));

  app.get('/health', (_req, res) => { res.json({ status: 'ok' }); }); // vida: sin consultar dependencias
  app.get('/health/ready', async (_req, res) => {
    if (deps.ciclo.apagando) return void res.status(503).json({ status: 'apagando' });
    res.status((await deps.baseLista()) ? 200 : 503).json({ status: 'ok' });
  });

  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use('/api', limiteGeneral());
  app.use('/api/v1/resenas', resenasRoutes(deps));

  app.use(rutaNoEncontrada);
  app.use(manejadorDeErrores(env));
  return app;
}
```
- `TRUST_PROXY_HOPS` es una variable nueva: si la agregás, sumala a `.env.example` y al esquema de entorno.
- La compresión y los estáticos los resuelven Vercel o Render, no Express.
- La API solo devuelve JSON: `helmet()` por defecto alcanza. `/api/docs` puede necesitar ajustar la CSP.

## Middleware de errores (RFC 9457)
```ts
// apps/api/src/shared/http/errores.ts
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError, NotFoundError, UnavailableError, type ErrorCode } from '../errors.ts';
import type { Env } from '../../config/env.ts';

const STATUS = {
  VALIDATION_FAILED: 400, NOT_FOUND: 404, CONFLICT: 409, UNAUTHENTICATED: 401, FORBIDDEN: 403,
  RATE_LIMITED: 429, DEPENDENCY_FAILED: 502, TIMEOUT: 504, UNAVAILABLE: 503,
  INVARIANT_VIOLATION: 500, UNREACHABLE: 500,
} as const satisfies Record<ErrorCode, number>; // un código nuevo obliga a mapearlo

type Problema = { status: number; code: string; title: string; errors?: unknown; reintentarEn?: number };

function aProblema(err: unknown): Problema {
  if (err instanceof UnavailableError) {
    // 503 con mensaje propio: no es un error interno, es "volvé en unos segundos"
    return { status: 503, code: err.code, title: err.message, reintentarEn: err.reintentarEnSegundos };
  }
  if (err instanceof AppError) {
    const status = STATUS[err.code];
    return { status, code: err.code, title: status < 500 ? err.message : 'Error interno' };
  }
  if (err instanceof ZodError) {
    return { status: 400, code: 'VALIDATION_FAILED', title: 'Datos inválidos',
      errors: err.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })) };
  }
  const tipo = (err as { type?: unknown } | null)?.type; // errores de body-parser
  if (tipo === 'entity.too.large') return { status: 413, code: 'PAYLOAD_TOO_LARGE', title: 'Cuerpo demasiado grande' };
  if (tipo === 'entity.parse.failed') return { status: 400, code: 'INVALID_JSON', title: 'JSON inválido' };
  return { status: 500, code: 'INTERNAL_ERROR', title: 'Error interno' };
}

export const rutaNoEncontrada: RequestHandler = (req, _res, next) => {
  next(new NotFoundError('Ruta', `${req.method} ${req.path}`));
};

export function manejadorDeErrores(env: Env): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err); // delega al handler por defecto, que corta la conexión
    const p = aProblema(err);
    // el único lugar que loguea
    if (p.status === 503) req.log.warn({ code: p.code }, 'request_unavailable'); // esperado bajo carga: sin stack
    else if (p.status === 502 || p.status === 504) req.log.warn({ err, code: p.code }, 'dependency_failed'); // falla de afuera: con la causa
    else if (p.status >= 500) req.log.error({ err, code: p.code }, 'request_failed'); // bug propio: con stack
    else req.log.warn({ code: p.code }, 'request_rejected');
    if (p.reintentarEn !== undefined) res.set('Retry-After', String(p.reintentarEn));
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
// apps/api/src/shared/http/validar.ts
import type { RequestHandler } from 'express';
import type { z } from 'zod';

declare global {
  namespace Express {
    interface Request { validado: { body?: unknown; query?: unknown; params?: unknown } }
  }
}

export function validar(s: { body?: z.ZodType; query?: z.ZodType; params?: z.ZodType }): RequestHandler {
  return (req, _res, next) => {
    req.validado = {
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
// resenas.schemas.ts (o packages/shared si lo usa la web)
export const CrearResenaBody = z.strictObject({
  visitaId: z.uuid(),
  puntaje: z.number().int().min(1).max(5),
  texto: z.string().trim().min(1).max(1000),
});
export type CrearResenaBody = z.infer<typeof CrearResenaBody>;
```
```ts
// resenas.routes.ts — sin lógica
export function resenasRoutes(deps: Deps): Router {
  const r = Router();
  const ctrl = crearResenasController(deps.resenas);
  r.post('/', requireAuth, validar({ body: CrearResenaBody }), ctrl.crear);
  return r;
}
```
```ts
// resenas.controller.ts — HTTP ↔ servicio
export function crearResenasController(servicio: ResenasService) {
  return {
    crear: async (req: Request, res: Response) => {
      const body = req.validado.body as CrearResenaBody; // ya pasó por el esquema
      const resena = await servicio.crear(req.usuario.id, body);
      res.status(201).location(`/api/v1/resenas/${resena.id}`).set('Cache-Control', 'no-store').json(resena);
    },
  };
}
```
```ts
// resenas.service.ts — reglas y transacción; no conoce req ni res
export function crearResenasService(deps: { db: Db; repo: ResenasRepository; visitas: VisitasService }) {
  return {
    async crear(usuarioId: UsuarioId, input: CrearResenaBody) {
      return deps.db.transaction(async (tx) => {
        const visita = await deps.visitas.obtenerPropia(tx, usuarioId, input.visitaId); // 404 si no es suya
        if (!visita.validada) throw new ConflictError('La visita no está verificada');   // RN-10
        if (await deps.repo.existeParaVisita(tx, visita.id)) {
          throw new ConflictError('Ya hay una reseña para esta visita');                 // RN-11
        }
        return deps.repo.insertar(tx, { usuarioId, comercioId: visita.comercioId, ...input });
      });
    },
  };
}
```
- RN-11 también tiene que estar garantizada por un índice único en la base (`resenas.visita_id`). Si no existe, hace falta una migración, y eso requiere confirmación.
- El repositorio recibe `tx` y usa el query builder de Drizzle. Nunca `sql.raw` con datos del usuario.
