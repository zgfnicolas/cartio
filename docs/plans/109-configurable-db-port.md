# Plan: puerto de la base local configurable en un solo lugar

Fecha: 2026-11-30 · Issue: #109 · Rama: `fix/109-puerto-configurable-de-la-base` · Estado: En revisión

## Contexto
En algunas máquinas Windows el 5432 está ocupado (un PostgreSQL instalado como servicio) o reservado por Hyper-V/WinNAT. `docker compose up` falla y `db:migrate` falla sin mostrar el motivo. El puerto estaba fijo en `docker-compose.yml` y repetido dentro de `DATABASE_URL`.

**Objetivo:**
- **Local:** sin configurar nada, se usa el 5432. Con `DB_PORT` en el `.env` de la raíz, ese puerto lo toman Docker Compose, drizzle-kit, el seed y, más adelante, la API.
- **Prueba y producción:** no cambian. `DATABASE_URL` explícita, la de Supabase.

## Diseño
`resolveDatabaseUrl(env)` (`apps/api/src/db/database-url.ts`) decide a qué base se conecta cada proceso de la API:
1. Si `DATABASE_URL` tiene valor, gana siempre.
2. Si `NODE_ENV === "production"` y falta `DATABASE_URL`, lanza un error: en el servidor nunca se cae en `localhost`.
3. Si no, `postgresql://cartio:cartio@localhost:${DB_PORT ?? 5432}/cartio`, con las credenciales de ejemplo del compose. Un `DB_PORT` que no sea un entero de 1 a 65535 lanza un error.

El `.env` de la raíz se carga además del de `apps/api`, y el de `apps/api` gana si los dos definen lo mismo:
- `process.loadEnvFile` no pisa lo que ya está definido, así que se carga primero el de `apps/api`;
- con varios `--env-file`, gana el último, así que el de `apps/api` va al final.

Las dos cosas se verificaron con Node 26.

## Pasos
- [x] `database-url.ts` con `resolveDatabaseUrl` y `describeDatabaseTarget` (host, puerto y base, sin la contraseña).
- [x] Tests con `node:test` (`database-url.test.ts`) y script `test` de la API. Pasan a Vitest en la Fase 3.
- [x] `drizzle.config.ts`: carga los dos `.env`, usa `resolveDatabaseUrl` y muestra `drizzle-kit → host:puerto/base`.
- [x] Seed: usa `resolveDatabaseUrl` y `describeDatabaseTarget`, y su script carga el `.env` de la raíz.
- [x] `docker-compose.yml` con `${DB_PORT:-5432}`; `.env.example` en la raíz; `DATABASE_URL` comentada en `apps/api/.env.example`.
- [x] `CONTRIBUTING.md`, `docs/deployment.md`, `CHANGELOG.md` y una nota en la Fase 3 de `docs/plans/2026-11-30_project-foundation.md`.
- [ ] Skill `docker-containers` (`references/development.md`): nombrar `DB_PORT` en lugar de `compose.override.yaml` y correr `agents:sync` (con confirmación; queda para otro cambio).

## Verificación
- `npm test`: 13 tests en verde. `npm run typecheck` en verde.
- `npm run db:check` muestra `drizzle-kit → localhost:5433/cartio` con `DB_PORT=5433` y sin `DATABASE_URL`, y no encuentra diferencias.
- `docker compose config` publica el 5432 sin `DB_PORT` y el 5433 con `DB_PORT=5433`.
