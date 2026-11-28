# Operación, tests y migración

## server.ts: timeouts y apagado ordenado
```ts
// apps/api/src/server.ts
import pino from 'pino';
import { env } from './config/env.ts';
import { crearApp } from './app.ts';
import { crearDeps } from './deps.ts';

const logger = pino({ level: env.LOG_LEVEL });
const deps = await crearDeps(env, logger); // top-level await: válido en el entrypoint
const server = crearApp(env, deps, logger).listen(env.PORT, () => logger.info({ port: env.PORT }, 'escuchando'));

server.keepAliveTimeout = 65_000;   // mayor que el idle timeout del proxy (verificá el de Render)
server.headersTimeout = 66_000;     // mayor que keepAliveTimeout
server.requestTimeout = 30_000;     // tope por petición (slowloris, uploads eternos)

let apagando = false;
async function apagar(motivo: string, codigo: number): Promise<void> {
  if (apagando) return;
  apagando = true;
  deps.ciclo.apagando = true; // /health/ready → 503
  logger.info({ motivo }, 'apagado_iniciado');
  setTimeout(() => { server.closeAllConnections(); process.exit(1); }, 25_000).unref(); // menos que el período de gracia
  server.close(async (err) => {   // deja de aceptar y espera las peticiones en curso
    await Promise.allSettled([deps.cerrarBase()]);
    process.exit(err ? 1 : codigo);
  });
  server.closeIdleConnections();
}

process.once('SIGTERM', () => void apagar('SIGTERM', 0)); // Render manda SIGTERM al redeployar
process.once('SIGINT', () => void apagar('SIGINT', 0));
process.on('uncaughtException', (err) => { logger.fatal({ err }, 'uncaughtException'); void apagar('uncaughtException', 1); });
process.on('unhandledRejection', (reason) => { logger.fatal({ reason }, 'unhandledRejection'); void apagar('unhandledRejection', 1); });
```
- Toda llamada saliente (Groq, Supabase Storage, SMTP) lleva su propio timeout (`AbortSignal.timeout`), menor que `requestTimeout`. En PostgreSQL, `statement_timeout`.
- Si el cliente corta (`res.on('close')`), abortá el trabajo caro: sobre todo las respuestas de la IA.

## Event loop y CPU
| Bloquea el event loop | Alternativa |
|---|---|
| `fs`, `crypto` o `zlib` en su versión `*Sync` | Versiones async o streams |
| Hash de contraseñas síncrono | `argon2` async |
| `JSON.parse`/`stringify` de payloads enormes | Límite de body; paginar |
| Regex vulnerables (ReDoS) sobre input | Patrones simples y límites de largo |
| Embeddings locales (`EMBEDDINGS_MODEL`) | Cargar el modelo una vez al arrancar; si medís lag, un worker thread |
| Loops sobre colecciones grandes en memoria | Paginar o resolverlo en la consulta |

Medí el lag del event loop (ver `node-backend-engineering`). La memoria del plan gratuito es chica: no cargues archivos enteros. Las imágenes van directo a Supabase Storage con URLs firmadas.

## Tareas programadas
- Nada de `setInterval` ni `node-cron` dentro de la API: Render la duerme y con varias instancias se duplicarían.
- Una tarea periódica se dispara desde afuera (un cron de GitHub Actions o un cron job de Render) contra un endpoint autenticado con un secreto. Además, es idempotente (procesar "vencimientos del 2026-11-28 si no se procesaron", no "restar 1") y usa `pg_try_advisory_lock` para no solaparse.
- Operaciones largas: `202 Accepted` + `Location` hacia un recurso de estado.

## Tests (Vitest + Supertest)
```ts
// resenas.routes.test.ts — contra la app real y PostgreSQL de Testcontainers
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { crearContextoDeTest } from '../../../test/contexto.ts';

let ctx: Awaited<ReturnType<typeof crearContextoDeTest>>;
beforeAll(async () => { ctx = await crearContextoDeTest(); });
afterAll(async () => { await ctx.cerrar(); });

describe('POST /api/v1/resenas', () => {
  it('crea la reseña de una visita verificada', async () => {
    const { token, visita } = await ctx.clienteConVisitaValidada();
    const res = await request(ctx.app).post('/api/v1/resenas').auth(token, { type: 'bearer' })
      .send({ visitaId: visita.id, puntaje: 5, texto: 'Muy bueno' });
    expect(res.status).toBe(201);
    expect(res.headers.location).toMatch(/\/api\/v1\/resenas\//);
  });

  it('responde 401 sin token', async () => {
    const res = await request(ctx.app).post('/api/v1/resenas').send({});
    expect(res.status).toBe(401);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
  });

  it('responde 404 con la visita de otro usuario', async () => {
    const ajena = await ctx.visitaDeOtroUsuario();
    const { token } = await ctx.cliente();
    const res = await request(ctx.app).post('/api/v1/resenas').auth(token, { type: 'bearer' })
      .send({ visitaId: ajena.id, puntaje: 4, texto: 'x' });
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
- **Operación:** `/health` y `/health/ready`, apagado ordenado, timeouts del servidor y de las llamadas salientes, logs JSON con redacción.
- **Tests:** Supertest con feliz, 401, 403 o 404, 400 y la RN correspondiente; `npm test`, `lint` y `typecheck` en verde.
