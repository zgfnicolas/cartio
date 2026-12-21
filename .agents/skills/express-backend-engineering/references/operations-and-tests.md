# Operación, tests y migración

## server.ts: timeouts y apagado ordenado
```ts
// apps/api/src/server.ts
import pino from 'pino';
import { env } from './config/env.ts';
import { createApp } from './app.ts';
import { createDeps } from './deps.ts'; // ejemplo: no existe, el grafo real se arma en server.ts

const logger = pino({ level: env.LOG_LEVEL });
const deps = await createDeps(env, logger); // top-level await: válido en el entrypoint
const server = createApp(env, deps, logger).listen(env.PORT, () => logger.info({ port: env.PORT }, 'escuchando'));

server.keepAliveTimeout = 65_000;   // mayor que el idle timeout del proxy (verificá el de Render)
server.headersTimeout = 66_000;     // mayor que keepAliveTimeout
server.requestTimeout = 30_000;     // tope por petición (slowloris, uploads eternos)

let shuttingDown = false;
async function shutdown(reason: string, code: number): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  deps.lifecycle.shuttingDown = true; // /api/health/ready → 503
  logger.info({ reason }, 'apagado_iniciado');
  setTimeout(() => { server.closeAllConnections(); process.exit(1); }, 25_000).unref(); // menos que el período de gracia
  server.close(async (err) => {   // deja de aceptar y espera las peticiones en curso
    await Promise.allSettled([deps.closeDb()]);
    process.exit(err ? 1 : code);
  });
  server.closeIdleConnections();
}

process.once('SIGTERM', () => void shutdown('SIGTERM', 0)); // Render manda SIGTERM al redeployar
process.once('SIGINT', () => void shutdown('SIGINT', 0));
process.on('uncaughtException', (err) => { logger.fatal({ err }, 'uncaughtException'); void shutdown('uncaughtException', 1); });
process.on('unhandledRejection', (reason) => { logger.fatal({ reason }, 'unhandledRejection'); void shutdown('unhandledRejection', 1); });
```
- Toda llamada saliente (proveedor de IA, Supabase Storage, Mailjet) lleva su propio timeout (`AbortSignal.timeout`), menor que `requestTimeout`. En PostgreSQL, `statement_timeout`.
- Si el cliente corta (`res.on('close')`), abortá el trabajo caro: sobre todo las respuestas de la IA.

## Event loop y CPU
| Bloquea el event loop | Alternativa |
|---|---|
| `fs`, `crypto` o `zlib` en su versión `*Sync` | Versiones async o streams |
| Hash de contraseñas síncrono | `argon2` async |
| `JSON.parse`/`stringify` de payloads enormes | Límite de body; paginar |
| Regex vulnerables (ReDoS) sobre input | Patrones simples y límites de largo |
| Embeddings locales (`assistant-embeddings.ts`) | Cargar el modelo una vez al arrancar, en segundo plano, con una cola de concurrencia 1; un worker thread solo si medís lag (destino, no existe hoy) |
| Loops sobre colecciones grandes en memoria | Paginar o resolverlo en la consulta |

Medí el lag del event loop (ver `node-backend-engineering`). La memoria del plan gratuito es chica: no cargues archivos enteros. Las imágenes van directo a Supabase Storage con URLs firmadas.

## Tareas programadas
- Nada de `setInterval` ni `node-cron` dentro de la API: Render la duerme y con varias instancias se duplicarían.
- Una tarea periódica se dispara desde afuera (un cron de GitHub Actions o un cron job de Render) contra un endpoint autenticado con un secreto. Además, es idempotente (procesar "vencimientos del 2026-11-28 si no se procesaron", no "restar 1") y usa `pg_try_advisory_lock` para no solaparse.
- Operaciones largas: `202 Accepted` + `Location` hacia un recurso de estado.

## Tests (Vitest + Supertest)
```ts
// reviews.routes.test.ts — contra la app real y PostgreSQL de Testcontainers
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createTestContext } from '../../../test/contexto.ts';

let ctx: Awaited<ReturnType<typeof createTestContext>>;
beforeAll(async () => { ctx = await createTestContext(); });
afterAll(async () => { await ctx.close(); });

describe('POST /api/v1/reviews', () => {
  it('crea la reseña de una visita verificada', async () => {
    const { token, visit } = await ctx.customerWithValidatedVisit();
    const res = await request(ctx.app).post('/api/v1/reviews').auth(token, { type: 'bearer' })
      .send({ visitId: visit.id, score: 5, text: 'Muy bueno' });
    expect(res.status).toBe(201);
    expect(res.headers.location).toMatch(/\/api\/v1\/reviews\//);
  });

  it('responde 401 sin token', async () => {
    const res = await request(ctx.app).post('/api/v1/reviews').send({});
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
  });

  it('responde 404 con la visita de otro usuario', async () => {
    const foreign = await ctx.otherUsersVisit();
    const { token } = await ctx.customer();
    const res = await request(ctx.app).post('/api/v1/reviews').auth(token, { type: 'bearer' })
      .send({ visitId: foreign.id, score: 4, text: 'x' });
    expect(res.status).toBe(404);
  });

  it('rn11 rechaza la segunda reseña de la misma visita', async () => { /* … 409 */ });
  it('responde 400 con un campo de más', async () => { /* … strictObject */ });
});
```
Casos mínimos por endpoint: camino feliz, 401, 403 o 404 con otro usuario o comercio, 400 de validación, la regla de negocio que aplica, y un 500 que no filtra detalles internos.

## Migración desde Express 4 (por si aparece código viejo)
| Express 4 | Express 5 |
|---|---|
| `express-async-errors` o `asyncHandler` | Innecesarios: los rechazos llegan al manejador de errores |
| `/user/:id?` | `/user{/:id}` |
| `*` y `/files/*` | `/*splat` y `/files/*path` |
| `req.query` reasignable | Getter: lo validado se guarda en otra propiedad |
| `req.body = {}` sin parser | `undefined` |
| `res.status(978)` | Lanza error |
| `app.del`, `req.param()`, `res.send(status)` | Eliminados: `app.delete`, `req.params`, `res.sendStatus` |

## Antipatrones
Lógica en las rutas · servicios que reciben `req`/`res` · controladores que importan Drizzle · `listen` dentro de `app.ts` · `trust proxy: true` sin control · CORS `*` con credenciales · ruta sin política · solo rol sin chequeo por objeto (IDOR) · body parser sin límite · spread de `req.body` al insert (mass assignment) · rate limit en memoria con varias instancias · stack traces en las respuestas · `try/catch` en cada handler · errores con formatos distintos por ruta · `res.status(500).json(...)` a mano · seguir vivo tras `uncaughtException` · CPU pesada en una ruta · `setInterval` como cron · sin apagado ordenado · `keepAliveTimeout` menor que el idle del proxy · health que consulta la base en cada sondeo de vida · `console.log`.

## Definition of Done
- **Base:** `app.ts` separado de `server.ts`; configuración validada al arrancar.
- **Seguridad:** `trust proxy` exacto, `helmet`, límites de body, Zod `strictObject` en la frontera, política en cada ruta, autorización por objeto, rate limit en los flujos sensibles, idempotencia donde hay reintentos.
- **Errores:** un manejador `problem+json` con `requestId`; sin detalles internos fuera de desarrollo.
- **Operación:** `/api/health` y `/api/health/ready`, apagado ordenado, timeouts del servidor y de las llamadas salientes, logs JSON con redacción.
- **Tests:** Supertest con feliz, 401, 403 o 404, 400 y la RN correspondiente; `npm test`, `lint` y `typecheck` en verde.
