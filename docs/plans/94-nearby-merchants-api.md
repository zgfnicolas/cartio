# Plan: 12.1 · API de cercanía

Fecha: 2026-12-10 · Issue: #94 (spec #25) · Rama: `feat/94-api-de-cercania` (desde `develop`) · PR hacia `develop` con `Closes #94` · Estado: Completa

## Contexto

Un visitante, sin iniciar sesión, busca comercios activos ordenados por cercanía a su ubicación y ve la distancia en metros en cada tarjeta, combinando los mismos filtros que el listado público (HU-02, RN-14, RN-24, RN-40, RN-41).

Ya existe en `develop` y se reutiliza (sin migraciones ni dependencias nuevas):
- `merchants.location` (`geometry(point)` con SRID 4326 en modo `xy`: `x = longitude`, `y = latitude`) y el índice GiST de expresión `ix_merchants_location_geography` sobre `(location::geography)` ya creado en `apps/api/drizzle/0001_initial_schema.sql`.
- `merchantLocationSchema` (`{ longitude, latitude }`) en `packages/shared/src/merchants.ts`.
- `merchantCardFields` y `merchantCardSchema` en `packages/shared/src/merchants-listing.ts`, junto con `scoreSummaryFields` y `toScoreSummary` en `packages/shared/src/score.ts`.
- `isOpenNow` y `wallClockAt` en `apps/api/src/modules/merchants/merchants-hours.rules.ts` (RN-40, RN-41).
- Filtros SQL de comercios activos (`type`, `openNow`, `minScore`, `priceRange`, `tags`) y carga en lote de `openingHours` en `apps/api/src/modules/merchants/merchants-listing.repository.ts`.
- Redacción de `location`, `latitude` y `longitude` (`req.body.*` incluidos) en `apps/api/src/logger.ts` y `apps/api/src/app.ts`, además de `Cache-Control: no-store` por defecto en `app.ts`.

## Criterios de aceptación (#94 / #25)

- [x] `POST` de búsqueda con la ubicación redondeada en el cuerpo, sin caché (`Cache-Control: no-store`).
- [x] KNN `<->` sobre `location::geography` con el índice `ix_merchants_location_geography`; distancia en metros.
- [x] Mismos filtros que el listado (`type`, `openNow`, `minScore`, `priceRange`, `tags`), excluyendo comercios desactivados; tests contra PostGIS real y verificación de que la ubicación no aparece en logs.

## Decisiones a confirmar

1. **Ruta, permisos y caché (`docs/roles.md`, `docs/sad.md`):**
   - `POST /api/v1/merchants/nearby`, pública (`security: []`), accesible para Visitante y cualquier rol.
   - Siempre `Cache-Control: no-store` (sin sesión, con sesión y en errores), porque el cuerpo lleva la ubicación del usuario.
   - Montada en `app.ts` junto a `merchantListing` (antes de `merchants` con `/:slug` para evitar colisión).

2. **Contrato de entrada (`nearbyMerchantsRequestSchema` en `packages/shared/src/merchants-nearby.ts`):**
   - Cuerpo JSON estricto (`z.strictObject`):
     - `location`: `merchantLocationSchema` (`{ longitude: -180..180, latitude: -90..90 }`), obligatorio. Es coherente con el resto del módulo `merchants` y queda cubierto por la redacción de `req.body.location` en `pino-http`.
     - `radiusMeters`: entero entre `100` y `20_000` (tope de 20 km del servidor), por defecto `10_000` (10 km, cubre toda Corrientes capital).
     - Filtros opcionales idénticos al listado: `type` (`merchantTypeSchema`), `openNow` (`boolean`), `minScore` (`1..5` en pasos de `0.5`, excluye a los "Nuevo", RN-14), `priceRange` (array JSON de 1 a 4 valores únicos de `merchantPriceRangeSchema`), `tags` (array JSON de 1 a 5 valores únicos de `menuItemTagSchema`).
     - Paginación: `cursor` (base64url opaco, `1..512` caracteres) y `limit` (entero `1..50`, por defecto `20`).
   - Campos desconocidos o valores fuera de rango responden `400 validation_failed`; un cursor manipulado responde `400 invalid_cursor`.

3. **Redondeo de la ubicación a ~100 m:**
   - Helper puro `roundLocationTo100m({ longitude, latitude })` en `packages/shared/src/merchants-nearby.ts` que redondea a 3 decimales (`Math.round(v * 1000) / 1000`, ≈ 111 m en latitud y ≈ 99 m en longitud en Corrientes).
   - La web (#95) lo aplica antes de enviar la solicitud y el servicio de la API lo vuelve a aplicar como defensa en profundidad antes de consultar a PostGIS (sin rechazar payloads con más decimales por precisión de flotantes). La ubicación nunca se guarda ni se loguea.

4. **Contrato de respuesta (`nearbyMerchantsResponseSchema`):**
   - `{ items, nextCursor }`.
   - Cada ítem (`nearbyMerchantCardSchema`) extiende `merchantCardFields` con `distanceMeters: z.int().min(0)` (distancia en metros redondeada a entero; la web la formatea en m o km) y mantiene el refine `scoreMatchesReviewCount` (RN-14).

5. **Consulta PostGIS (KNN `<->`, `ST_DWithin` e índice de expresión):**
   - Punto del usuario parametrizado en orden `(lon, lat)`: `ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography` (compatible con PostGIS 3.3 en Supabase y 3.7 en local).
   - Acotado espacial con `ST_DWithin((${merchants.location}::geography), ${origin}, ${radiusMeters})` (nunca `ST_Distance(...) < x` en `WHERE`).
   - Orden con la expresión exacta del índice `ix_merchants_location_geography`: `ORDER BY (${merchants.location}::geography) <-> ${origin}, ${merchants.id} ASC`, `LIMIT (limit + 1)`.
   - Paginación por keyset con cursor opaco `{ distanceMetersExact: number, id: uuid }` usando el `float8` de `<->` para desempate exacto sin saltos ni repetidos (incluso cuando dos comercios están a la misma distancia), y `distanceMeters` redondeado a entero (`round(ST_Distance(...))::int` / `Math.round`) en el DTO.
   - Test de integración con `EXPLAIN` (dentro de una transacción con `SET LOCAL enable_seqscan = off`) para comprobar `Index Scan using ix_merchants_location_geography`.

6. **Reutilización y estructura en el módulo `merchants` (ADR 0008):**
   - Extraer las condiciones compartidas de filtrado de comercios activos (`active`, `type`, `priceRanges`, `minScore`, `openAtWeekMinute`, `tags`) y la carga en lote de `openingHours` desde `merchants-listing.repository.ts` a un helper interno `apps/api/src/modules/merchants/merchants-listing-filters.repository.ts`, compartido por `merchants-listing` (#47), `merchants-nearby` (#94) y luego `merchants-viewport` (#96).
   - Nuevos archivos en `apps/api/src/modules/merchants/`: `merchants-nearby.{rules,repository,service,controller,routes}.ts` y sus tests unitarios.
   - Montaje en `apps/api/src/app.ts` y `apps/api/src/server.ts`, contrato registrado en `apps/api/src/openapi.ts` y cubierto en `apps/api/src/app.test.ts`.

7. **Privacidad y verificación de logs:**
   - Confirmar con un test que las coordenadas enviadas a `POST /api/v1/merchants/nearby` (tanto en `200` como en `400`) no aparecen en los logs de `pino` ni en las respuestas `application/problem+json`.

## Diseño

### `packages/shared`
- `packages/shared/src/merchants-nearby.ts` (+ `merchants-nearby.test.ts`): `roundLocationTo100m`, `nearbyMerchantCardSchema`, `nearbyMerchantsRequestSchema`, `nearbyMerchantsResponseSchema` y sus tipos inferidos.
- `packages/shared/src/index.ts`: exportar los esquemas, tipos y `roundLocationTo100m`.

### `apps/api`
- `apps/api/src/modules/merchants/merchants-listing-filters.repository.ts`: condiciones compartidas de filtrado de comercios activos y carga en lote de `openingHours`.
- `apps/api/src/modules/merchants/merchants-listing.repository.ts`: refactor mínimo para reutilizar `merchants-listing-filters.repository.ts`.
- `apps/api/src/modules/merchants/merchants-nearby.rules.ts` (+ `.test.ts`): codificación/decodificación del cursor (`{ distanceMetersExact, id }`) y `InvalidMerchantNearbyCursorError`.
- `apps/api/src/modules/merchants/merchants-nearby.repository.ts`: consulta PostGIS con `ST_DWithin`, `<->` sobre `(location::geography)`, filtros compartidos, keyset y carga de horarios en lote.
- `apps/api/src/modules/merchants/merchants-nearby.service.ts` (+ `.test.ts`): redondeo a ~100 m, cálculo de `wallClockAt`/`isOpenNow`, `toScoreSummary`, `toMerchantImages` y armado de página/cursor.
- `apps/api/src/modules/merchants/merchants-nearby.controller.ts` y `merchants-nearby.routes.ts`: ruta `POST /api/v1/merchants/nearby` con validación Zod y mapeo de errores RFC 9457.
- Composición y contrato: `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/openapi.ts`, `apps/api/src/app.test.ts`.
- Tests de integración: `apps/api/test/integration/merchant-nearby.test.ts`.

### Documentación
- `docs/sad.md` y `CHANGELOG.md`.

## Fases

### Fase 0 — Rama y aprobación del plan · Estado: Hecha
- [x] Confirmar decisiones de este plan con el usuario.
- [x] Verificar `develop` al día con `origin/develop`.
- [x] Crear la rama `feat/94-api-de-cercania` desde `develop` y actualizar el estado del plan a aprobado.

### Fase 1 — Contratos compartidos y reglas puras · Estado: Hecha
- [x] Crear `packages/shared/src/merchants-nearby.ts` y `packages/shared/src/merchants-nearby.test.ts` (`roundLocationTo100m`, esquemas de request/response y validaciones).
- [x] Exportar los símbolos nuevos desde `packages/shared/src/index.ts`.
- [x] Crear `apps/api/src/modules/merchants/merchants-nearby.rules.ts` y `merchants-nearby.rules.test.ts` (cursor de cercanía).
- [x] Verificación: `npm run build -w @cartio/shared`, `npm test -w @cartio/shared`, `npm run test:unit -w apps/api`, `npm run typecheck` y `npm run lint`.

### Fase 2 — Filtros compartidos, consulta PostGIS, HTTP y OpenAPI · Estado: Hecha
- [x] Extraer `apps/api/src/modules/merchants/merchants-listing-filters.repository.ts` y adaptarlo en `merchants-listing.repository.ts`.
- [x] Implementar `merchants-nearby.{repository,service,controller,routes}.ts` y `merchants-nearby.service.test.ts`.
- [x] Conectar la ruta en `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/openapi.ts` y cubrirla en `apps/api/src/app.test.ts`.
- [x] Verificación: `npm run build -w apps/api`, `npm run test:unit -w apps/api`, `npm run typecheck` y `npm run lint`.

### Fase 3 — Tests de integración contra PostGIS real (Testcontainers) y logs · Estado: Hecha
- [x] Crear `apps/api/test/integration/merchant-nearby.test.ts` cubriendo:
  - orden por distancia con distancias conocidas y verificación de ejes `(lon, lat)`;
  - corte por `radiusMeters` y exclusión de comercios desactivados (RN-24);
  - todos los filtros combinables (`type`, `openNow`, `minScore` excluyendo "Nuevo" según RN-14, `priceRange`, `tags`, RN-40/RN-41);
  - paginación por cursor recorriendo todas las páginas y desempate estable a igual distancia;
  - redondeo a ~100 m;
  - `Cache-Control: no-store` con y sin sesión;
  - validaciones `400` (`validation_failed`, `invalid_cursor`);
  - uso de `ix_merchants_location_geography` mediante `EXPLAIN` en transacción con `SET LOCAL enable_seqscan = off`;
  - ausencia de coordenadas en logs (`200` y `400`) y en respuestas `problem+json`.
- [x] Verificación completa: `npm test`, `npm run lint`, `npm run typecheck` y `npm run build`.

### Fase 4 — Documentación, `/evaluate` y cierre · Estado: Hecha
- [x] Actualizar `docs/sad.md` y `CHANGELOG.md` (sección `[Sin publicar]`).
- [x] Correr `/evaluate` (los 6 agentes de solo lectura) y resolver o justificar los hallazgos (7 hallazgos medios y 5 bajos resueltos).
- [x] Commit, push y PR hacia `develop` con `Closes #94` (cada paso con confirmación explícita del usuario).

## Fuera de alcance

- API del viewport del mapa (#96, 12.3).
- Interfaz web de "Cerca tuyo" (#95, 12.2), mapa Leaflet / "Cómo llegar" (#97, 12.4) y selector de ubicación (#98, 12.5).
- Geocerca RN-04 del QR del comercio (spec 4).
- Migraciones de base de datos (el índice `ix_merchants_location_geography` ya está creado).
