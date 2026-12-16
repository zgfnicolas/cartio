# Plan: base del proyecto (semana 1)

Fecha: 2026-11-30 · Última revisión: 2026-11-30 (#10) · Estado: En curso

Plan de arranque, anterior a la convención de "un ticket = un plan". Cada fase se trabaja como un ticket propio: un issue, una rama y un PR. La Fase 2 fue el issue #1.

## Objetivo

Dejar el monorepo funcionando de punta a punta: herramientas, base de datos, API con autenticación, web con el sistema de diseño, CI y despliegue en los dos entornos. Al terminar, el inicio rápido del README funciona en una máquina limpia.

## Contexto que el agente debe leer

- AGENTS.md y CONTRIBUTING.md (idiomas, Gitflow y política de versiones)
- GLOSSARY.md (nombres en inglés de cada término)
- docs/stack.md (versiones exactas y límites de los servicios)
- docs/sad.md (estructura de la API, entornos y conceptos transversales)
- docs/deployment.md (entornos, variables y migraciones)
- docs/data_model.md (incluida la migración 0003 propuesta)
- docs/business_rules.md (RN-20 a RN-27 y RN-40)
- docs/roles.md
- docs/design.md
- ADR 0005, 0010, 0011 y 0012

## Orden y responsables

```
Fase 1 (herramientas) ──► Fase 3a (esqueleto de la API: app, health, build) ──► Fase 6a (esqueleto desplegado, días 2–3)
                     ├──► Fase 3 (resto de la API base) ──► Fase 4 (autenticación)
                     ├──► Fase 5 (web base; su criterio necesita la Fase 4)
                     └──► Sistema de diseño y mapa con MSW (en paralelo)
Fase 2 (base de datos): hecha
Fase 6b (CI y despliegue completo) después de la Fase 4
```

| Persona | Fases |
|---|---|
| Back 1 | 1, 3 y 4 |
| Back 2 | 2 (hecha), 6a, 6b y el seed de demo |
| Front 1 | 5 |
| Front 2 | Componentes de `docs/design.md` y el mapa, con datos simulados (MSW) sobre los esquemas de `packages/shared` |

## Fases

Una fase por vez por persona; alguien del equipo revisa antes de liberar la siguiente.

> **Desacople del 2026-12-01 (spec #119):** los tickets de los specs 1 a 14 quedaron bloqueados solo por código. El detalle está en `docs/plans/119-decouple-ticket-dependencies.md` y la regla en CONTRIBUTING.md › Specs, tickets y planes. Cambios para esta base:
> - #33 suma los fixtures de prueba;
> - #34 suma el adaptador de Storage;
> - #39 (permisos y núcleo de auth) pasa a la base y depende solo de #32.
>
> Después de la base, los cuatro carriles avanzan en paralelo:
> - **Back 1:** cuenta → reseñas → asistente;
> - **Back 2:** comercios → sellos → canjes → favoritos y métricas → mapa;
> - **Front 1:** cuenta web → descubrimiento → cliente;
> - **Front 2:** comercio y administración → mapa web → asistente web.

### Fase 1 — Herramientas del monorepo · Back 1 · Estado: Hecha (#28 y #29; detalle en docs/plans/28-monorepo-tooling.md y docs/plans/29-adr-0012-api-build-and-shared.md)
- [x] `package.json` mínimo en `apps/web` y `packages/shared` con `"type": "module"` y `engines` (el de `apps/api` ya existe)
- [x] **Prueba del ADR 0012 (ticket #29):** armada la opción 1 (`tsconfig.build.json` con `composite` y `tsc -b`, condición `"@cartio/source"` en `exports`), verificada con Node 26 en producción y desarrollo, y ADR pasado a "Aceptada" (confirmación con Vite queda en #69)
- [x] Dependencias de desarrollo de la raíz con las versiones de docs/stack.md, verificadas el día de la instalación (2026-12-01). Quedaron `typescript-eslint` 8.72.1, `lint-staged` 17.6.0 y `concurrently` 10.0.6: sus parches más nuevos todavía no tenían un mes publicados.
  - `typescript` 6.0.3, `eslint`, `typescript-eslint` y `prettier`;
  - `husky`, `lint-staged`, `@commitlint/cli` y `@commitlint/config-conventional`;
  - `concurrently`.

  Desde #113, `.npmrc` no resuelve versiones con menos de 3 días y falla ante un install script sin aprobar: si un paquete nuevo lo tiene, se aprueba con `npm install-scripts approve <paquete>` (ver docs/stack.md › Instalación). Parches que salieron después del relevamiento, a revisar ese día; se adoptan si ya tienen un mes:
  - `jose 6.2.19`, `vitest 5.1.2`, `react-router 8.5.3`, `msw 3.0.8`;
  - `testcontainers 12.2.2`, `@testing-library/user-event 14.6.13`, `typescript-eslint 8.72.2`;
  - `lint-staged 17.6.3`, `@types/node 26.6.11`, `@playwright/test 1.65.1`, `barcode-detector 3.2.5`.
- Configuración de TypeScript:
  - [x] `tsconfig.base.json` estricto con `noUncheckedIndexedAccess`;
  - [x] `apps/api/tsconfig.json`, `apps/web/tsconfig.json` y `packages/shared/tsconfig.json` lo extienden;
  - [x] la configuración de build de la API y de `shared` que salió de la prueba del ADR 0012 (#29).
- [x] Configuración plana de ESLint.
- [x] husky:
  - se activa con el script `"prepare": "husky"`, usando los hooks que ya están en `.husky/` y el `commitlint.config.mjs` de la raíz;
  - no se corrió `husky init`, porque pisa `.husky/pre-commit`.
- [x] Script `"test:scripts": "node --test \"scripts/**/*.test.mjs\""` en la raíz, incluido en `npm test`
- [x] `npm run build`, `npm test` y `npm run typecheck` **fallan si ningún workspace define el script** (`scripts/run-workspaces.mjs`). `npm run lint` corre ESLint y `format:check` sobre todo el repo.
- [x] `npm install` para actualizar el `package-lock.json`

Criterio:
- `npm run lint`, `npm run typecheck` y `npm test` en verde, corriendo algo de verdad;
- un commit dispara lint-staged, y commitlint rechaza un mensaje mal formado;
- un push a `develop` desde la máquina se rechaza.

### Fase 2 — Base de datos · Back 2 · Estado: Hecha (issue #1, PR #3, plan docs/plans/1-database-schema.md)
- [x] `drizzle-orm` 0.45.x, `drizzle-kit` 0.31.x y `pg` en `apps/api`; `drizzle.config.ts` con `casing: 'snake_case'` y `extensionsFilters: ['postgis']`
- [x] Migración manual `0000` con las extensiones `postgis` y `vector`
- [x] Esquema completo: las 23 tablas, de `users` a `idempotency_keys`
- [x] pgAdmin con el servidor local registrado
- [x] Scripts `db:generate`, `db:migrate`, `db:check` y `db:seed`; seed mínimo con tipos de comercio y cuentas de demo

Pendientes que salieron de la revisión del MVP (#10), cada uno como ticket propio:
- [ ] **Migración 0003**, con los cambios propuestos en `docs/data_model.md`. Se genera y aplica con permiso.
- [ ] **Tests de las restricciones de la base:** se reabre el #2, bloqueado por la Fase 3 (Vitest y Testcontainers).

### Fase 6a — Esqueleto desplegado · Back 2 · Estado: Hecha (#31, plan docs/plans/31-deployed-skeleton.md)
Objetivo: descubrir los bloqueos de los servicios gratuitos en los días 2–3, no en la semana 3.

Depende de la **Fase 3a**, la parte mínima de la Fase 3: `app.ts`, `server.ts`, `/api/health`, `/api/health/ready`, los scripts de build y arranque, y el control de `PROXY_SECRET`. Back 1 la entrega primero.

El esqueleto se despliega desde `develop` al entorno de **producción**, solo esta vez y antes de que exista contenido real. Cuando llegue la primera release, producción pasa a desplegar desde `main` (ADR 0010).
- [x] API mínima con `GET /api/health` y `GET /api/health/ready` (consulta a la base) desplegada en Render (`https://cartio-api.onrender.com`), con **Node `26.14.0`** confirmado
- [x] Supabase: proyecto `cartio-prod` (East US - North Virginia) con Data API desactivada, migraciones aplicadas, RLS activo y versiones confirmadas: **PostGIS `3.3.7`** y **pgvector `0.8.2`**
- [x] Vercel: proyecto `cartio-web` (`https://cartio-web-six.vercel.app`, reemplazado por `cartio-ar.vercel.app` en #206) con `apps/web/skeleton/`, rewrite `/api/*` vía `apps/web/vercel.json` (sin `@vercel/config`) y header `X-Proxy-Secret`
- [x] Un mail de prueba enviado por la API de Mailjet desde Render (`202 Accepted`, llega a spam con remitente Gmail)
- [x] Prueba de SSE a través del rewrite de Vercel (streaming en vivo de a 1 evento/s)
- [x] Medición de la memoria de la API con el modelo de embeddings `q8` cargado (37,9 s carga inicial, RSS pico 436,2 MB, estable 422,6 MB en 512 MB)
- [x] Medición de cuántos saltos de proxy llegan a Express: **`TRUST_PROXY_HOPS=4`** (`cliente → Vercel → Cloudflare → Render → app`)
- [x] Resultados anotados en `docs/deployment.md` y en los riesgos de `docs/stack.md`; endpoints temporales `/api/_diag` eliminados de la API

Criterio: `/api/health/ready` responde 200 por la URL de Vercel y el mail llega.

### Fase 3 — API base · Back 1 · Estado: En curso
> **Fase 3a hecha (#30, plan docs/plans/30-api-skeleton.md):** `app.ts` sin `listen` y `server.ts`; variables validadas con Zod (`src/config/env.ts`, que usa `resolveDatabaseUrl`); `GET /api/health` y `GET /api/health/ready` (503 sin base, 30 por minuto por IP); control de `X-Proxy-Secret`; scripts `dev` (con el `.env` de la raíz) y `start`. **#32 implementado** (errores, logs, cache, OpenAPI y `SIGTERM`; plan `docs/plans/32-api-cross-cutting.md`). **#33 implementa Vitest, Supertest, Testcontainers, fixtures y prueba de RN-02** (plan `docs/plans/33-integration-test-infrastructure.md`).

- [ ] Express 5 con `app.ts` (sin `listen`) y `server.ts`; variables de entorno validadas con Zod. La cadena de la base sale de `resolveDatabaseUrl` (`src/db/database-url.ts`), y `dev` carga también el `.env` de la raíz (`--env-file-if-exists=../../.env` antes del de `apps/api`), para que `DB_PORT` funcione en un solo lugar. Los tests de `database-url` pasan de `node:test` a Vitest.
- [ ] Scripts `start` (`node dist/server.js`) y `dev` (con `--conditions=@cartio/source`), y migración de `test` a Vitest (`build` con `tsc -b tsconfig.build.json` y `test` con `node:test` quedaron en #29, ADR 0012)
- [ ] `helmet`; `pino-http` con `X-Request-Id` y redacción de credenciales y ubicación; middleware único de errores en formato RFC 9457
- [ ] `Cache-Control: no-store` por defecto en las respuestas privadas
- [ ] OpenAPI generado desde Zod en `/api/docs`; `GET /api/health` y `GET /api/health/ready`
- [x] Cierre ordenado con `SIGTERM`; Vitest, Supertest y Testcontainers configurados (#33)

Criterio: `GET /api/health` responde 200 con su test en verde, y un test de integración corre contra Testcontainers.

### Fase 4 — Autenticación · Back 1 · Estado: Pendiente
- [ ] Registro con argon2id, aceptación de términos y verificación de email
  - el enlace vence a las 24 h y se reenvía hasta 3 veces por hora;
  - Mailpit en local, Mailjet en prueba y producción.
- [ ] Login, refresh rotativo con detección de reutilización, logout
- [ ] Recuperación de contraseña: el enlace vence a 1 h y, al cambiarla, se cierran las sesiones
- [ ] Middlewares `requireAuth`, `requireVerified`, `requireRole`, `requireMembership`
- [ ] Límites de intentos por cuenta y por IP (RNF-08)
- [ ] Tests de cada flujo, incluidos RN-22 y RN-27

Criterio: los tests de auth en verde; un refresh reutilizado revoca todas las sesiones.

### Fase 5 — Web base · Front 1 · Estado: En curso (#69 arma la base y la PWA; detalle en docs/plans/69-web-base-and-pwa.md)
> Cambio de stack (#141, ADR 0013): la web pasa de Vite a Next.js (App Router) como frontend puro.

- [x] Next.js 16.4.6 + React + TypeScript en `:5173`; Tailwind CSS 4 (`@tailwindcss/postcss`) con los tokens de docs/design.md; `shadcn` inicializado
- [x] Fuentes con `next/font/google` (Bricolage Grotesque, Inter, Space Mono); rutas por carpetas de `app/`; TanStack Query
- [x] `packages/shared` consumido desde su `dist`: `tsc -b --watch` al lado de `next dev` en `npm run dev`, y build de `shared` antes de `next build`
- [x] Rewrite de `/api` a `localhost:3000` en `next.config.ts`, solo en desarrollo, sin CORS; `npm run dev:https` (`next dev --experimental-https`) para probar en el celular
- [x] Cliente HTTP propio sobre `fetch`, solo de cliente, tipado con los esquemas de `packages/shared` (ADR 0011). Renueva la sesión ante un 401, trata los errores RFC 9457 y reintenta mostrando "Estamos despertando el servidor…" (RNF-10)
- [x] PWA instalable: `app/manifest.ts` y un service worker propio; la interfaz en caché y la API siempre por red; "Sin conexión" sin red
- [x] Vercel con el preset Next.js: `vercel.json` conserva `routes` y deja el esqueleto (hecho en #69); `/api/health/ready` pasa por el rewrite, verificado en #205 (absorbió #146). El SSE queda para #101
- [x] Pantallas de login, logout, recuperación de contraseña y bienvenida del dueño, con la sesión recuperada al recargar (#73; detalle en docs/plans/73-login-logout-and-recovery.md)
- [x] Pantallas de registro y verificación, y página de términos y privacidad (#72; detalle en docs/plans/72-registration-verification-and-terms.md)
- [x] Pantalla de perfil (nombre y foto) y baja del Usuario, con el origen de Storage en la CSP (`STORAGE_ORIGIN`) (#74; detalle en docs/plans/74-profile-and-deactivation.md)

Criterio: un usuario se registra, verifica el email desde Mailpit e inicia sesión.

### Fase 6b — CI y despliegue completo · Back 2 · Estado: En curso (entorno de prueba hecho en #205 y producción en `main` en #206; falta el CI, #105)
- [ ] GitHub Actions: `npm ci`, lint, typecheck, tests (con Testcontainers) y `npm run agents:check` en cada PR a `develop` y a `main`, con un check agregador
- [ ] GitHub:
  - el check del CI pasa a ser obligatorio en `main` y en `develop`;
  - aprobaciones de los PR según lo que decida el equipo (pendiente).
  - `develop` ya es la rama por defecto, y las dos ramas ya están protegidas sin push directo ni force push.
- [x] Supabase: proyecto de prueba `cartio-dev` (el segundo gratuito, #205); en los dos, Data API desactivada, RLS en todas las tablas y migraciones aplicadas a mano (`docs/deployment.md`)
- [x] Render: segundo Web Service `cartio-api-dev` (#205), que despliega desde `develop` contra la base de prueba; las dos APIs duermen
- [ ] Vercel: cargar `STORAGE_ORIGIN` (*Preview* hecho en #205; *Production* hecho en #206; sin ella la foto de perfil no se sube, #74), y `API_ORIGIN` y `PROXY_SECRET` del entorno *Preview* hacia la API de prueba sobre `apps/web/vercel.json` (sin `vercel.ts` ni `@vercel/config`, hallazgo de #31; Preview hecho en #205); vistas previas sin login y con `noindex` (Hobby no permite miembros)
- [ ] `docs/deployment.md` completo: variables de cada entorno y flujo de release

Criterio: registro y login funcionan desde un celular en la URL de producción de Vercel y en una vista previa contra la API de prueba.

## Después del plan base

- **E2E del guion de la demo:** ticket de Front 1 para la semana 3, con Playwright y axe, más su job en el CI (`docs/demo-script.md` › Qué cubre el E2E).

- **Seed de demo:** ticket de Back 2.
  - Datos: 15 comercios con los 5 tipos, 20 clientes y unas 200 reseñas que cumplen las reglas.
  - Casos: algunos comercios "Nuevo", y un cliente al que le falta un sello para su recompensa.
  - Embeddings ya calculados.
- **Specs del producto (semanas 2 y 3):** los arma el equipo según `CONTRIBUTING.md`.

## Notas de revisión

- 2026-11-30 (#10): se reordenó el plan después de la revisión del MVP. El esqueleto desplegado se adelanta a la Fase 6a, se reparten responsables y la Fase 2 queda marcada como hecha.
