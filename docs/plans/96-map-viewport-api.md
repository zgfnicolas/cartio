# Plan del #96 · API del viewport del mapa

Rama: `feat/96-api-viewport-mapa`. Base: `develop` (`528ffb9`).
Issue: #96 · Spec: #25 (Spec 12) · HU-03 · Reglas: RN-14, RN-15, RN-24, RN-40, RN-41.

## Contexto y piezas que se reutilizan

- **Esquema e índice existentes (`apps/api/src/db/schema/merchants.ts`):**
  - `merchants.location` (`geometry(Point, 4326)`, modo `xy`) ya tiene el índice GiST `ix_merchants_location`. No hace falta ninguna migración.
- **Filtros compartidos (`apps/api/src/modules/merchants/merchants-listing-filters.repository.ts`):**
  - `buildActiveMerchantFilterConditions(db, filters)` y `loadOpeningHoursByMerchant(db, ids)` ya aplican `active = true` (RN-24), `type`, `openNow` (RN-41), `minScore` (RN-14), `priceRange` y `tags`.
- **Listado y cercanía existentes (`#75` / `#94`):**
  - `merchants-listing.routes.ts` ya fija el patrón de caché pública (`Vary: Authorization, Cookie`, `public, max-age=60` solo en `200` sin sesión; `no-store` con sesión o ante error).
  - `packages/shared/src/merchants-listing.ts` define `merchantCardFields` y los parsers de query (`commaSeparatedList`, `openNow`, `minScore`, `priceRange`, `tags`), y `packages/shared/src/score.ts` define `scoreSummaryFields`.

## Decisiones a confirmar

1. **Ruta y método:** `GET /api/v1/merchants/map`, montada en `app.ts` (cableada desde `server.ts`) **antes** de `GET /api/v1/merchants/:slug` para no colisionar con `:slug`. Pública, con `Cache-Control: public, max-age=60` en `200` sin sesión y `no-store` con sesión o error.
2. **Parámetros del rectángulo y área máxima:** `west`, `south`, `east`, `north` (en grados WGS 84, `west < east` y `south < north`), con un límite máximo de `1` grado por lado (`east - west <= 1` y `north - south <= 1`, ~100 km × 100 km — cubre con holgura Corrientes–Resistencia y evita barridos de toda la tabla). Rectángulo inválido o demasiado grande responde `400 validation_failed`.
3. **Consulta espacial:** `merchants.location && ST_MakeEnvelope(west, south, east, north, 4326)` (compatible con PostGIS 3.3 en Supabase), aprovechando `ix_merchants_location` sin cast a `geography`.
4. **Filtros, límite y respuesta:** mismos filtros del listado (`type`, `openNow`, `minScore`, `priceRange`, `tags`), `limit` por defecto `100` y máximo `200` (ordenado por Puntaje ajustado RN-15 + `id`), devolviendo `{ items, truncated }`. Cada item incluye `id`, `slug`, `name`, `typeSlug`, `address`, `priceRange`, `logoUrl`, `coverUrl`, `averageScore`, `reviewCount`, `isNew`, `openNow` y `location: { longitude, latitude }` (lo que consumen `09c-mapa-mobile` y `09-descubrir-desktop` en `#97`).

## Diseño y archivos

- `packages/shared/src/merchants-map.ts` (nuevo) + `merchants-map.test.ts` (nuevo) + `merchants-listing.ts` (extrae `merchantCatalogQueryFields`) + export en `packages/shared/src/index.ts`:
  - `MAP_MAX_SPAN_DEGREES = 1`, `MAP_DEFAULT_LIMIT = 100`, `MAP_MAX_LIMIT = 200`.
  - `merchantMapQuerySchema`, `merchantMapPinSchema`, `merchantMapResponseSchema` y sus tipos inferidos.
- `apps/api/src/modules/merchants/merchants-map.repository.ts` (nuevo) + `merchants-listing.repository.ts` (exporta `adjustedScore`):
  - `buildFindInViewportQuery(db, filters)` con `&& ST_MakeEnvelope(...)`, `buildActiveMerchantFilterConditions`, orden determinista (`adjustedScore DESC`, `id ASC`) y `limit + 1`.
  - `createMerchantMapRepository(db)` cargando horarios en lote (`loadOpeningHoursByMerchant`).
- `apps/api/src/modules/merchants/merchants-map.service.ts` (nuevo) + `.test.ts` (nuevo):
  - Calcula `openNow` con `wallClockAt(now(), timeZone)` (RN-40, RN-41), `toScoreSummary` (RN-14), `toMerchantImages` y `truncated`.
- `apps/api/src/modules/merchants/merchants-map.controller.ts` (nuevo) y `merchants-map.routes.ts` (nuevo):
  - Valida `req.query` con `merchantMapQuerySchema`, fija `Vary: Authorization, Cookie` y `Cache-Control: public, max-age=60` solo en `200` sin sesión.
- `apps/api/src/app.ts`, `apps/api/src/server.ts` y `apps/api/src/openapi.ts` (modificar):
  - Montar `merchantMap` en `app.ts` antes de `merchants`, cablear dependencias en `server.ts` y registrar `GET /api/v1/merchants/map` en OpenAPI.
- `apps/api/test/integration/merchant-map.test.ts` (nuevo):
  - Tests contra PostGIS real (Testcontainers): inclusión/exclusión en rectángulo, exclusión de desactivados (RN-24), filtros combinados (`type`, `openNow`, `minScore`, `priceRange`, `tags`), rectángulos inválidos y área máxima (`400`), `Cache-Control` con y sin sesión, `truncated`, y `EXPLAIN` verificando `ix_merchants_location`.

## Fases

### Fase 1 — Contrato compartido y capas de la API
- Crear `packages/shared/src/merchants-map.ts` (+ tests) y exportarlo en `packages/shared/src/index.ts`.
- Implementar `merchants-map.{repository,service,controller,routes}.ts`, tests unitarios de servicio, montaje en `server.ts` y documentación en `openapi.ts`.
- Verificación rápida: `npm run build -w packages/shared`, `npm test -w packages/shared`, `npm run test:api:unit`, `npm run lint:changed`, `npm run typecheck`.

### Fase 2 — Integración contra PostGIS real, evaluación y cierre
- Crear `apps/api/test/integration/merchant-map.test.ts` (requiere Docker Desktop corriendo).
- Actualizar `docs/sad.md` y `CHANGELOG.md`.
- Correr `/evaluate` (6 agentes) y resolver o justificar hallazgos.
- Verificación de cierre: `npm test -w apps/api` (unit + integration con PostGIS real), `npm run lint` (porque tocamos `packages/shared`), `npm run typecheck` y `npm run build`.

## Fuera de alcance
- Pestaña de mapa con Leaflet en `apps/web` (`#97`).
- Selector de ubicación en el mapa para alta/perfil (`#98`).
- Migraciones nuevas (el índice `ix_merchants_location` ya existe).
