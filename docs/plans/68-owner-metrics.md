# Plan: 7.2 · Métricas del dueño

Fecha: 2026-12-06 · Issue: #68 (spec #20) · Rama: `feat/68-metricas-del-dueno` · Estado: Fase 3 hecha, pendiente de commit y PR

## Contexto

El dueño ve cómo le fue en los últimos 30 días (HU-19): visitas por día sin las anuladas (RN-25), canjes entregados (RN-07) y el promedio de la puntuación general de las reseñas publicadas en el período (RN-13, RN-16) junto a la Puntuación acumulada del comercio (RN-14). Todos los cortes de día usan la hora de Argentina (`BUSINESS_TZ`, RN-40).

Ya está en `develop` (`9909268`):
- **#33:** Testcontainers y fixtures (`apps/api/test/support/`).
- **#39:** `requireAuth`, `requireMembership` y `requireVerified`.
- **#43–#45:** módulo `merchants` con `findMembership` y patrón de rutas exclusivas de dueño verificado.
- Tablas `merchants`, `visits`, `redemptions` y `reviews` ya existen con sus índices (`ix_reviews_merchant_published_created`, etc.). Sin tablas nuevas, sin migraciones ni dependencias nuevas.

## Criterios de aceptación (#68 / #20)

- [x] Visitas por día sin anuladas, canjes entregados y promedio de la puntuación general del período, junto a la Puntuación acumulada
- [x] Días en hora de Argentina (`BUSINESS_TZ`, RN-40)
- [x] Un empleado recibe `403`; tests unitarios y de integración con Testcontainers

## Decisiones (aprobadas el 2026-12-06)

1. **Dónde vive el código y ruta (ADR 0008):** dentro de `apps/api/src/modules/merchants/`, como `merchants-metrics.{rules,repository,service,controller,routes}.ts`. Montado en `app.ts` con `merchantMetrics?: Router` bajo `/api/v1/merchants`, exponiendo `GET /api/v1/merchants/:merchantId/metrics`, siempre con `Cache-Control: no-store`.
2. **Permisos (`docs/roles.md`, RN-22, RN-24, RN-27):** `[authenticate, requireMembership(['owner'], findMembership), requireVerified()]`. Visitante o baja → `401`; `:merchantId` inválido → `400`; empleado → `403`; dueño sin verificar → `403`; ajeno, administrador o comercio desactivado/inexistente → `404`.
3. **Ventana exacta de 30 días en hora de Argentina (RN-40):** `[from, to]` inclusive en `BUSINESS_TZ`, donde `to` es el día de negocio actual y `from = to - 29 días`:
   - **Visitas:** `voided = false` y `business_date BETWEEN from AND to`. Se devuelven siempre los 30 días completos (`from` → `to`) con `count: 0` en los días sin visitas, más `total`.
   - **Canjes entregados:** `status = 'delivered'` y `delivered_at >= (from::timestamp AT TIME ZONE $tz) AND delivered_at < (nextDayAfterTo::timestamp AT TIME ZONE $tz)`.
   - **Reseñas del período:** `status = 'published' AND deleted_at IS NULL` y `created_at` dentro del mismo rango `[from_start, nextDayAfterTo_start)` en `$tz`.
4. **Promedios (HU-19, RN-14):**
   - **Período (30 días):** promedio simple de `reviews.overall` redondeado a 1 decimal desde 1 reseña (`null` si `periodReviewCount === 0`).
   - **Acumulada:** sigue RN-14 sobre `merchants.score_sum` y `merchants.review_count` (`isNew: true` y `cumulativeAverageScore: null` si `< 3` reseñas; promedio redondeado a 1 decimal e `isNew: false` desde 3).
5. **Contrato en `packages/shared/src/merchant-metrics.ts`:** `{ period: { days: 30, from, to }, visits: { total, byDay }, redemptions: { deliveredCount }, reviews: { periodAverageScore, periodReviewCount, cumulativeAverageScore, cumulativeReviewCount, isNew } }`.

## Diseño

### `packages/shared/src/merchant-metrics.ts`
- `businessDateSchema` (`z.iso.date()`), `merchantMetricsParamsSchema`, `merchantMetricsDaySchema` y `merchantMetricsResponseSchema` (con validaciones de consistencia del total diario, promedio del período y RN-14).
- Exportado en `packages/shared/src/index.ts`, con tests en `packages/shared/src/merchant-metrics.test.ts`.

### `apps/api/src/modules/merchants/`
- `merchants-metrics.rules.ts`: funciones puras (`businessDateAt`, `buildMetricsWindow`, `fillDailyVisits`, `summarizeReviewMetrics`), sin I/O ni reloj implícito.
- `merchants-metrics.repository.ts`: `getMetricsSnapshot(merchantId, window, timeZone)` consulta dentro de una transacción `repeatable read` de solo lectura (1 conexión y snapshot MVCC único) primero `merchants` (`active = true`, con corte temprano si está desactivado) y luego `visits` (`voided = false`, agrupadas por `business_date`), `redemptions` (`status = 'delivered'`, rango por `AT TIME ZONE $tz`) y `reviews` (`status = 'published' AND deleted_at IS NULL`, rango por `AT TIME ZONE $tz`).
- `merchants-metrics.service.ts`: `getMerchantMetrics(merchantId)` construye la ventana con `now()` y `timeZone`, consulta el repositorio, lanza `MerchantMetricsNotFoundError` si el comercio no está activo y arma el resultado con las reglas puras.
- `merchants-metrics.controller.ts` y `merchants-metrics.routes.ts`: `GET /api/v1/merchants/:merchantId/metrics`, `Cache-Control: no-store`, permisos de dueño verificado y validación de salida.

### Composición y OpenAPI
- `apps/api/src/app.ts`: `merchantMetrics?: Router` en `AppDeps`.
- `apps/api/src/server.ts`: instancia repositorio, servicio (con `env.BUSINESS_TZ`) y router (con `authenticate ?? authUnavailable` y `merchantService.findMembership`).
- `apps/api/src/openapi.ts` y `apps/api/src/app.test.ts`: registra y verifica `GET /api/v1/merchants/{merchantId}/metrics`.

## Fases

### Fase 0 — Rama y plan · Estado: Hecha
- [x] Rama `feat/68-metricas-del-dueno` creada desde `develop` (`9909268`).
- [x] Plan y decisiones aprobados y guardados en `docs/plans/68-owner-metrics.md`.

### Fase 1 — Contratos, reglas puras, repositorio y servicio · Estado: Hecha, pendiente de revisión
- [x] `packages/shared/src/merchant-metrics.ts`, `merchant-metrics.test.ts` (3 tests) y export en `index.ts`.
- [x] `apps/api/src/modules/merchants/merchants-metrics.rules.ts` y `merchants-metrics.rules.test.ts` (4 tests).
- [x] `apps/api/src/modules/merchants/merchants-metrics.repository.ts`.
- [x] `apps/api/src/modules/merchants/merchants-metrics.service.ts` y `merchants-metrics.service.test.ts` (3 tests).
- [x] Verificación: `npm run lint`, `npm run typecheck`, `npm run build -w apps/api`, `shared` (23/23) y unitarios de `api` (28 archivos, 211/211) en verde.

### Fase 2 — HTTP, OpenAPI, composición e integración · Estado: Hecha, pendiente de revisión
- [x] `merchants-metrics.controller.ts` y `merchants-metrics.routes.ts`.
- [x] Montaje en `apps/api/src/app.ts` y `apps/api/src/server.ts`.
- [x] Registro en `apps/api/src/openapi.ts` y verificación en `apps/api/src/app.test.ts`.
- [x] `apps/api/test/integration/merchant-metrics.test.ts` (6 tests HTTP con Supertest + Testcontainers).
- [x] Verificación: `npm run lint`, `npm run typecheck`, `npm run build -w apps/api`, `npm run test:scripts`, `shared` (23/23), `web`, unitarios de `api` (28 archivos, 211/211) e integración completa (13 archivos, 112 pasados) en verde.

### Fase 3 — Documentación, `/evaluate` y cierre · Estado: En curso (listo para commit y PR)
- [x] Actualizar `docs/sad.md`, `docs/roles.md`, `docs/prd.md` y `CHANGELOG.md`.
- [x] Correr `/evaluate` (6 agentes) y resolver los 6 hallazgos medios y las 5 mejoras bajas:
  - `Cache-Control: no-store` acotado a la ruta `/:merchantId/metrics` (sin afectar rutas públicas hermanas bajo `/api/v1/merchants`);
  - transacción `repeatable read` de solo lectura en `merchants-metrics.repository.ts` (1 conexión, snapshot consistente y corte temprano si el comercio está desactivado);
  - tests reforzados: asimetría AR vs UTC en canjes entregados, borde superior exclusivo `lt(reviews.createdAt, windowEndExclusive)`, fechas fijas en canjes no entregados, las 4 combinaciones inválidas de RN-14 + rangos en `shared`, comercio consolidado con `0` reseñas en el período, `401` con `code` y `no-store` y `404` de dueño de otro comercio;
  - `docs/roles.md` y `docs/prd.md` sincronizados con el comportamiento de HU-19 y RN-22.
- [ ] Commit, push y PR hacia `develop` con `Closes #68` (cada paso con confirmación).

## Fuera de alcance

- Gráficos, exportación, rangos configurables u otras métricas.
- Pantalla del panel del comercio (#91).
