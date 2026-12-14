# Plan: esqueleto de la API

Fecha: 2026-12-02 · Issue: #30 (spec #14) · Rama: `feat/30-esqueleto-de-la-api` · Estado: En curso

## Contexto

Es la Fase 3a del plan base (`docs/plans/2026-11-30_project-foundation.md`): la parte mínima de la API que necesita el esqueleto desplegado (#31) y sobre la que se apoyan la base transversal (#32) y la infraestructura de tests (#33). Hoy `apps/api` tiene el esquema de la base, `src/db/client.ts`, `src/db/database-url.ts` y `src/health.ts` (`buildHealthPayload`), pero no tiene Express ni `server.ts`.

## Criterios de aceptación (#30)

- [x] `app` separada de `server` (sin `listen` en `app`)
- [x] Variables de entorno validadas con Zod al arrancar; una faltante corta el arranque con un mensaje claro
- [x] `GET /api/health` responde 200 y `GET /api/health/ready` consulta la base (503 sin base), con límite de 30 por minuto por IP
- [x] Control de `PROXY_SECRET` en prueba y producción, salvo `/api/health`
- [x] Scripts `dev`, `build` y `start` según el ADR 0012

## Decisiones (acordadas el 2026-12-02)

1. **Header del proxy:** `X-Proxy-Secret`. El rewrite de Vercel lo agrega en #31.
2. **Pedido sin el secreto o con uno equivocado:** 403 con `code: "proxy_required"`.
3. **Errores de este ticket** (403, 404, 429 y 503): un helper chico `sendProblem()` que responde `application/problem+json` con `type`, `title`, `status` y `code`. #32 lo absorbe en el middleware único de errores.
4. **Logs:** `console.info` y `console.error` solo en `server.ts` (arranque y error de configuración). #32 los reemplaza por pino.
5. **`npm run dev` de la raíz:** no se toca. Hasta #69 la web no tiene `dev`; mientras tanto se usa `npm run dev -w apps/api`.

## Dependencias (con OK antes de instalar)

| Paquete | Versión (`docs/stack.md`) | Workspace | Motivo |
|---|---|---|---|
| `express` | 5.3.0 | `apps/api` (`dependencies`) | Servidor HTTP |
| `express-rate-limit` | 8.7.5 (mín. seguro) | `apps/api` (`dependencies`) | Límite de `/api/health/ready` |
| `@types/express` | 5.0.6 | `apps/api` (`devDependencies`) | Tipos |

El día de la instalación se revisan los advisories de GitHub, `npm audit --omit=dev` (0) e `npm install-scripts ls` (vacío).

## Diseño

### `src/config/env.ts`
- `loadEnv(source)`: función pura que recibe las variables (en `server.ts`, `process.env`) y devuelve un objeto tipado, o lanza un error con la lista de variables inválidas, **sin sus valores**.
- Solo lo que usa este ticket; cada ticket suma las suyas:
  - `NODE_ENV`: `development` | `test` | `production` (por defecto `development`);
  - `PORT`: entero de 1 a 65535, 3000 por defecto;
  - `DATABASE_URL`: sale de `resolveDatabaseUrl` (en producción, sin ella, corta); un `DB_PORT` inválido se informa como `DB_PORT`;
  - `PROXY_SECRET`: obligatoria en `production`, de 32 caracteres o más; vacía o ausente en local apaga el control. Prueba y producción usan `NODE_ENV=production`, así que la regla vale para las dos;
  - `TRUST_PROXY_HOPS`: entero de 0 a 10, 0 por defecto.

### `src/app.ts`: `createApp({ env, checkDatabase })`
- `checkDatabase: () => Promise<void>` se inyecta: los tests no necesitan una base.
- Orden:
  1. `app.disable('x-powered-by')` y `app.set('trust proxy', env.TRUST_PROXY_HOPS)`.
  2. `GET /api/health` → 200 con `buildHealthPayload()` (sin dependencias; lo usa el health check de Render).
  3. Control de `X-Proxy-Secret` para todo lo que sigue.
  4. `GET /api/health/ready`, con rate limit de 30 por minuto por IP (`express-rate-limit`, 429 por `sendProblem`): ejecuta `checkDatabase` con un timeout de 2 s; 200 `{ status: 'ok' }` o 503 sin detalles del error (`docs/sad.md` › Abuso y red).
  5. 404 para cualquier otra ruta.

### `src/db/ping.ts`
- `pingDatabase(db)`: `SELECT 1` con Drizzle. Vive en la capa de datos para que Drizzle no aparezca en `app.ts`.

### `src/middlewares/proxy-secret.ts` y `src/middlewares/problem.ts`
- Control apagado si `PROXY_SECRET` está vacío.
- Comparación con `timingSafeEqual` sobre el SHA-256 del header y del secreto: ni la longitud ni el tiempo revelan el secreto.
- `sendProblem(res, { status, code, title })`: `Content-Type: application/problem+json`. Los `title` van en español.

### `src/server.ts`
- `loadEnv(process.env)` → `createDb(env.DATABASE_URL)` → `createApp(...)` → `listen(env.PORT)`.
- `keepAliveTimeout` 65 s y `headersTimeout` 66 s.
- El apagado ordenado ante `SIGTERM` queda en #32.

### Scripts de `apps/api/package.json`
- `dev`: `node --watch --conditions=@cartio/source --env-file-if-exists=../../.env --env-file-if-exists=.env src/server.ts`
- `start`: `node dist/server.js` (Render corre `node apps/api/dist/server.js` desde la raíz).
- `build`: sin cambios (`tsc -b tsconfig.build.json`); se verifica que emita `dist/server.js`.

## Tests (`node:test`; Vitest y Supertest llegan en #33)

La app se levanta con `listen(0)` y se le pega con `fetch`.

- `src/config/env.test.ts`:
  - falta `PROXY_SECRET` en producción → error que nombra la variable;
  - `PROXY_SECRET` corto en producción → error;
  - `PORT` y `TRUST_PROXY_HOPS` inválidos → error;
  - el mensaje no incluye los valores recibidos;
  - en desarrollo, sin nada definido → valores por defecto.
- `src/app.test.ts`:
  - `GET /api/health` → 200 `{ status: 'ok' }`;
  - `GET /api/health/ready` → 200 si `checkDatabase` resuelve, y 503 `application/problem+json` si rechaza o tarda más del timeout;
  - el pedido 31 dentro del minuto a `/api/health/ready` → 429;
  - con `PROXY_SECRET`: sin header o con uno equivocado → 403 `proxy_required`; con el correcto → pasa; `/api/health` pasa sin header;
  - una ruta inexistente → 404 `application/problem+json`.

## Fases

Un agente ejecuta una fase por vez y se detiene para revisión.

### Fase 0 — Rama y plan · Estado: Hecha
- [x] Rama `feat/30-esqueleto-de-la-api` desde `origin/develop` (`0406fdb`).
- [x] Este plan.

### Fase 1 — Dependencias · Estado: Hecha (en revisión)
- [x] Versiones verificadas el 2026-12-02 en npm y en los advisories de GitHub: `express` 5.3.0 (publicada el 2026-10-09; el único aviso de la 5.x afecta a < 5.2.0 y fue retirado), `@types/express` 5.0.6 (2025-12-01) y `express-rate-limit` 8.7.5 (2026-11-18; tiene menos de un mes, pero es la mínima segura según `docs/stack.md`). Instaladas con OK en `apps/api`.
- [x] `npm ls`: una sola versión de `express` (5.3.0, deduped en `express-rate-limit`) y de `zod` (4.6.7). `npm audit --omit=dev`: 0. `npm install-scripts ls`: vacío. `npm audit` completo: los 4 moderados conocidos de drizzle-kit → esbuild 0.18 (excepción del ADR 0003, solo desarrollo).
- Base local: el 5432 lo ocupa un PostgreSQL instalado en Windows. Para la prueba manual de la Fase 2 se usa la base de Docker que ya corre en `127.0.0.1:5433` (proyecto `cartio`), pasando `DB_PORT=5433` en la terminal.

### Fase 2 — Implementación y tests · Estado: Hecha (en revisión)
- [x] `env.ts`, `app.ts`, `server.ts`, `db/ping.ts`, `middlewares/proxy-secret.ts` y `middlewares/problem.ts` (en `middlewares/`, como la estructura de `apps/api/README.md`), con sus tests (`config/env.test.ts`, 7; `app.test.ts`, 7). `createReadyHandler` quedó en `src/health.ts`, junto a `buildHealthPayload`.
- [x] Scripts `dev` y `start`.
- [x] `npm run build`, `npm test` (122 tests: 85 de scripts, 35 de la API y 2 de shared), `npm run lint` y `npm run typecheck` en verde. `apps/api/dist/server.js` existe y ningún `.js` de `dist/` importa un `.ts`.
- [x] Prueba manual con `node apps/api/dist/server.js` en el puerto 3100:
  - con la base de Docker (`DB_PORT=5433`): `/api/health` y `/api/health/ready` en 200;
  - sin base (`DB_PORT=5499`): `/api/health/ready` en 503 `service_unavailable`, sin detalle;
  - `NODE_ENV=production` sin variables: sale con código 1 y nombra `DATABASE_URL` y `PROXY_SECRET`;
  - producción con `PROXY_SECRET`: `/api/health` en 200 sin header; `/api/health/ready` en 403 `proxy_required` sin header y en 200 con `X-Proxy-Secret`.

### Fase 3 — Documentación y cierre · Estado: En curso
- [x] `docs/deployment.md` y `docs/sad.md`: header `X-Proxy-Secret`, respuesta 403 y `/api/health/ready` por la URL de Vercel.
- [x] `apps/api/.env.example` (comentario de `PROXY_SECRET`) y `apps/api/README.md` (cómo arrancar la API).
- [x] Plan base: Fase 3a marcada.
- [x] `CHANGELOG.md` (Sin publicar).
- [x] `/evaluate`: resueltos los 2 medios (mensaje de `DB_PORT` en `loadEnv`, comentario de `database-url.ts`) y los bajos de tests, `.env.example` y plan. Descartados: callback de `listen` (Express 5 registra `server.once('error', done)`), `/api/health` sin límite y 403 en rutas inexistentes (decisiones del plan). Fuera de este ticket: `TRUST_PROXY_HOPS` real (#31) y `npm run dev` en AGENTS.md (#69).
- [ ] Commit, push y PR con `Closes #30`, con OK.

## Fuera de alcance

- Middleware único de errores, pino, `X-Request-Id`, helmet, `no-store`, límite de 100 kB, OpenAPI y `SIGTERM`: #32.
- Vitest, Supertest, Testcontainers y fixtures: #33.
- Deploy en Render y Vercel, y el header en el rewrite: #31.
