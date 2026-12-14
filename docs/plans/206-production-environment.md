# Plan: entorno de producción

Fecha: 2026-12-14 · Issue: #206 (spec #204) · Ramas: `chore/206-entorno-de-produccion`, `release/v0.2.0-beta.1` y `docs/206-cierre-de-produccion` · Estado: producción desplegada y verificada el 2026-12-14; falta confirmar el login con una cuenta del seed y cerrar el issue

## Contexto

Hasta #206, producción seguía en la Fase 6a: Render `cartio-api` desplegaba `develop` y Vercel publicaba en `cartio-web-six.vercel.app`. #205 ya separó el entorno de prueba, así que producción puede pasar a `main` y estrenarse con la release intermedia `v0.2.0-beta.1`, ensayo del flujo antes del MVP (#108).

Dos cambios respecto del texto original de #206:
- **Dominio:** `cartio-ar.vercel.app` (el ticket decía `cartio-arg.vercel.app`). Hay que confirmar que esté libre en Vercel.
- **Seed:** producción usa **el mismo seed de demo**, sin uno aparte. Cartio es una app demo sin usuarios reales: los datos ficticios en producción son deliberados. No hay un seed aparte; la única modificación en `apps/api/src/db/seed/` es el arreglo de `images.ts` de abajo. Sus guardias (`SEED_ALLOW_REMOTE`, `SEED_CONFIRM_TARGET`, dos contraseñas distintas) ya cubren una base remota.

## Criterios de aceptación (#206, ajustados)

- [x] Release `v0.2.0-beta.1` según `CONTRIBUTING.md`, con migraciones aplicadas en `cartio-prod` antes del merge.
- [x] Render `cartio-api` desde `main`, `WEB_ORIGIN=https://cartio-ar.vercel.app`, secretos propios.
- [x] Vercel: `cartio-ar.vercel.app` en Production, variables de Production y `cartio-web-six.vercel.app` quitado.
- [x] Supabase `cartio-prod` con el seed de demo, contraseñas propias de producción.
- [ ] Verificación con `curl.exe` y login.
- [x] Documentación: `docs/deployment.md` y `CHANGELOG.md`.

## Fase 1 · Documentación (hecha)

- [x] `cartio-arg` → `cartio-ar` en `docs/deployment.md`, ADR 0010, plan 205 y la skill `cicd-github-actions` (`.agents/` y `.claude/` con `npm run agents:sync`).
- [x] `docs/deployment.md`: producción lleva el mismo seed de demo; contraseñas propias de producción que se rotan solo si se filtran.
- [x] `apps/api/src/db/seed/images.ts` (y su test): al cargar `cartio-prod`, Supabase Storage respondió `Too many connections issued to the database` con 5 subidas a la vez y 2 reintentos cortos. Ahora sube de a 2 y reintenta 5 veces, con esperas de 1 s, 2 s, 3 s… (2026-12-14).
- [x] Al terminar las Fases 2 y 3: quitar la excepción de la Fase 6a, anotar las fechas de las pruebas y cerrar `[0.2.0-beta.1]` en `CHANGELOG.md`. (El tilde cubre la documentación; el login con una cuenta del seed de la Fase 3 sigue pendiente.)

## Fase 2 · Pasos del dueño

0. **Dominio** (hecho 2026-12-14): `cartio-ar.vercel.app` estaba libre y quedó asignado a Production en Vercel.
1. **Supabase `cartio-prod`:** revisar qué migraciones tiene aplicadas. Aplicar las pendientes por el pooler en modo sesión (5432), con permiso, y `pg_dump` si alguna transforma datos.
2. **Vercel `cartio-web`:** asignar `cartio-ar.vercel.app` a Production. Cargar en Production `API_ORIGIN=https://cartio-api.onrender.com`, `PROXY_SECRET` y `STORAGE_ORIGIN` (de `cartio-prod`). Redeploy.
3. **Render `cartio-api`:** rama `main`, `WEB_ORIGIN=https://cartio-ar.vercel.app`; revisar que `PROXY_SECRET`, Groq y Mailjet no se repitan con `cartio-api-dev`.
4. **Seed en `cartio-prod`** (con permiso; vacía la base): el procedimiento de `docs/deployment.md` › Seed, con `DEMO_SEED_PASSWORD` y `ADMIN_SEED_PASSWORD` propias de producción.
5. **Dominio viejo** (hecho 2026-12-14): se quitó `cartio-web-six.vercel.app` cuando `cartio-ar` funcionó.

## Fase 3 · Release y verificación

Rama `release/v0.2.0-beta.1` desde `develop` → PR a `main` con merge commit → tag sobre ese merge → PR de `main` a `develop` con merge commit.

Verificación (`$P = "https://cartio-ar.vercel.app"`):
- [x] `curl.exe -i "$P/api/health/ready"` → `200`.
- [x] `curl.exe -I "$P/"` → headers de seguridad y **sin** `x-robots-tag: noindex`.
- [ ] Login con una cuenta del seed y recorrido de la ficha de un comercio (con fotos).
- [x] `cartio-web-six.vercel.app` ya no responde.

## Hallazgos de la ejecución (2026-12-14)

- **`cartio-prod` no tenía el bucket `images`:** el seed falló con `Bucket not found`. Se creó (público, JPG/PNG/WebP, 2 MB).
- **Storage se saturaba con 5 subidas a la vez** (`Too many connections issued to the database`, en las fotos de reseñas): `images.ts` sube ahora de a 2 y reintenta 5 veces con esperas de 1 s, 2 s, 3 s… (#247).
- **`/evaluate` de la release** encontró que la API exige `LLM_API_KEY` con `NODE_ENV=production` y que `deployment.md` no la listaba (`1cfab94`).
- **El `PROXY_SECRET` de Vercel Production tenía el valor de Preview** (el de `cartio-api-dev`): se reemplazó por el de Render `cartio-api`.
- **`cartio-api` no arrancaba con la release:** le faltaban `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, exigidas desde #40, y la API en vivo era el esqueleto de la Fase 6a (7 rutas en `/api/docs`). El log solo dice `Configuración inválida`, sin la variable. Quedó anotado en `docs/deployment.md` › Render.
- **Tests de la web, frágiles por tiempo:** 4 tests (`owner-profile-screen` y `cashier-screen`) fallaron en una corrida completa y pasaron al repetir; `vitest.config.ts` no define `testTimeout` ni `asyncUtilTimeout`. Queda como ticket aparte.

## Verificación en producción (2026-12-14)

`https://cartio-ar.vercel.app`: `/api/health/ready` → `200`; `/api/docs` lista 79 rutas; `/api/v1/merchants` devuelve los comercios del seed; la portada responde `200` sin `x-robots-tag: noindex`; `cartio-web-six.vercel.app` responde `404`.
