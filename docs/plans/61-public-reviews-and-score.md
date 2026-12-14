# Plan: 6.2 · Reseñas públicas y Puntuación

Fecha: 2026-12-07 · Issue: #61 (spec #19) · Rama: `feat/61-resenas-publicas-y-puntuacion` · Estado: Completa

## Contexto

Un visitante, sin iniciar sesión, consulta las reseñas publicadas de un comercio y ve la **Puntuación** tanto del comercio como de cada producto del menú (HU-04, RN-14, RN-15, RN-23, RN-24).

Ya está en `develop` (`e681c97`):
- **#60 (`reviews`):** `POST /api/v1/reviews` actualiza `score_sum` y `review_count` en `merchants` y `menu_items` dentro de la misma transacción.
- **#47 (`merchants-listing`):** `GET /api/v1/merchants` ordena comercios activos por **Puntaje ajustado** (RN-15) usando `C` solo de `merchants`, y expone `averageScore`, `reviewCount` e `isNew` en `merchantCardSchema` (reutilizado en favoritos #67 y métricas #68).
- Esquema DB completo (`reviews`, `review_menu_items`, `review_photos`, `review_replies`, `merchants`, `menu_items` e índice parcial `ix_reviews_merchant_published_created`). Sin migraciones ni dependencias nuevas.

## Criterios de aceptación (#61 / #19)

- [x] Reseñas publicadas y no borradas, de la más nueva a la más vieja, con el nombre de pila
- [x] Puntuación desde 3 reseñas y "Nuevo" antes (RN-14) en comercios y productos
- [x] Puntaje ajustado en el listado (RN-15) con los dos `C` separados; tests unitarios y de integración

## Decisiones (aprobadas el 2026-12-07)

1. **Ruta pública y caché (`docs/roles.md`, `docs/sad.md`):**
   - `GET /api/v1/merchants/:slug/reviews`, pública (`security: []`), consistente con `GET /api/v1/merchants/:slug` y `GET /api/v1/merchants/:slug/menu`.
   - Comercio inexistente, desactivado (`active = false`, RN-24) o `slug` inválido → `404 not_found` ("No encontramos este comercio"), igual que la ficha del comercio.
   - Caché HTTP: arranca con `Cache-Control: no-store` y `Vary: Authorization, Cookie`; solo en `200` sin `Authorization` ni `Cookie` fija `Cache-Control: public, max-age=60`. En errores o con sesión, siempre `no-store`.
2. **Filtrado, orden y paginación por cursor:**
   - Solo reseñas con `status = 'published'` y `deleted_at IS NULL` (RN-13, RN-16, RN-23).
   - Orden: `created_at DESC, id DESC` (desempate determinista).
   - Query (`publicReviewListQuerySchema`): `cursor` (base64url opaco, máx. 512 chars) y `limit` (`1..50`, default `20`). Cursor inválido → `400 invalid_cursor`; parámetros desconocidos/inválidos → `400 validation_failed`.
   - Keyset `(created_at < $1) OR (created_at = $1 AND id < $2)` aprovechando `ix_reviews_merchant_published_created`.
   - Respuesta: `{ items, nextCursor }`.
3. **DTO de cada reseña pública (`publicReviewSchema`) y privacidad:**
   - **Nombre del autor (`authorName`):** regla pura `toReviewAuthorName(name, deactivatedAt)`:
     - si `deactivatedAt !== null` → `'Usuario dado de baja'` completo (RN-23);
     - si es un usuario activo → primer nombre de pila (primer token al dividir por espacios tras `trim()`), sin apellido.
   - Sin datos internos ni privados: no expone `customerId`, `visitId`, `email`, `status` ni campos `hidden*`.
   - **Productos reseñados (`items`):** carga en lote (`inArray`) con `LEFT JOIN menu_items` para devolver `id`, `menuItemId`, `name` (nombre del catálogo —aunque hoy esté archivado— o `customName`), `score`, `tags`, `comment` y `recommends`.
   - **Fotos (`photos`) y respuesta del dueño (`reply`):** carga en lote (`inArray`) desde `review_photos` (ordenadas por `sort_order ASC`, URL resuelta con `storage.publicUrl`) y `review_replies` (`{ body, createdAt, editedAt } | null`, sin `userId`), manteniendo el contrato estable para #62 y #64.
4. **Reglas de puntuación compartidas sin acoplar módulos (ADR 0008, RN-14, RN-15):**
   - Centralizar `MIN_REVIEWS_FOR_SCORE`, `ADJUSTED_SCORE_PRIOR_WEIGHT`, `toScoreSummary`, `globalAverage`, `adjustedScore`, `scoreSummaryFields`, `scoreMatchesReviewCount` y `scoreMismatchMessage` en `packages/shared/src/score.ts`, re-exportando desde `apps/api/src/modules/merchants/merchants-score.rules.ts`.
5. **Puntuación en ficha del comercio y en el menú (RN-14):**
   - `merchantProfileResponseSchema` y `menuItemResponseSchema` (más `managedMenuItemResponseSchema`) incorporan `averageScore`, `reviewCount` e `isNew` con el refine `scoreMatchesReviewCount`.
   - `merchants.repository.ts` y `menu.repository.ts` proyectan `scoreSum` y `reviewCount`, y sus servicios mapean `toScoreSummary`.
6. **Estructura dentro del módulo `reviews` (ADR 0008):**
   - `apps/api/src/modules/reviews/reviews-public.{rules,repository,service,controller,routes}.ts`, montado bajo `/api/v1/merchants` en `app.ts` y `server.ts`.

## Diseño

### `packages/shared`
- `packages/shared/src/score.ts` (+ `score.test.ts`): constantes, helpers puros de RN-14/RN-15 (con tests explícitos de los dos `C` separados) y campos/validación Zod de puntuación.
- `packages/shared/src/merchants-listing.ts`: reutiliza `scoreSummaryFields`, `scoreMatchesReviewCount` y `scoreMismatchMessage`.
- `packages/shared/src/merchants.ts` (+ `merchants.test.ts`): suma puntuación a `merchantProfileResponseSchema`.
- `packages/shared/src/menu.ts` (+ `menu.test.ts`): suma puntuación a `menuItemResponseSchema` y `managedMenuItemResponseSchema`.
- `packages/shared/src/reviews.ts` (+ `reviews.test.ts`): `publicReviewPhotoSchema`, `publicReviewReplySchema`, `publicReviewMenuItemSchema`, `publicReviewSchema`, `publicReviewListQuerySchema`, `publicReviewListResponseSchema`.
- Exports actualizados en `packages/shared/src/index.ts`.

### `apps/api`
- `apps/api/src/modules/merchants/`: re-export en `merchants-score.rules.ts` (+ tests de dos `C` separados); `scoreSum`/`reviewCount` en `merchants.repository.ts` y `toScoreSummary` en `merchants.service.ts`.
- `apps/api/src/modules/menu/`: `scoreSum`/`reviewCount` en `menu.repository.ts` y `toScoreSummary` en `menu.service.ts`.
- `apps/api/src/modules/reviews/`: `reviews-public.{rules,repository,service,controller,routes}.ts` + tests unitarios.
- Composición y OpenAPI: `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/openapi.ts`, `apps/api/src/app.test.ts`.

## Fases

### Fase 0 — Rama y plan · Estado: Hecha
- [x] `develop` verificado al día con `origin/develop` (`e681c97`).
- [x] Rama `feat/61-resenas-publicas-y-puntuacion` creada desde `develop`.
- [x] Plan y decisiones aprobados y guardados en `docs/plans/61-public-reviews-and-score.md`.

### Fase 1 — Contratos compartidos y reglas puras · Estado: Hecha
- [x] `packages/shared/src/score.ts` + `score.test.ts` (RN-14 y RN-15 con los dos `C` separados).
- [x] Actualizar `merchants-listing.ts`, `merchants.ts`, `admin-merchants.ts`, `menu.ts`, `reviews.ts`, `index.ts` y sus tests.
- [x] Re-export en `apps/api/src/modules/merchants/merchants-score.rules.ts` y ampliar `merchants-score.rules.test.ts`.
- [x] Crear `apps/api/src/modules/reviews/reviews-public.rules.ts` y `reviews-public.rules.test.ts`.
- [x] Verificación: `npm run build -w @cartio/shared`, `npm test -w @cartio/shared` (50/50), `npm run test:unit -w apps/api` (37 archivos, 250/250), `npm run typecheck`, `npm run lint` y `npm run format:check` en verde.

### Fase 2 — Puntuación en `merchants`/`menu` y reseñas públicas · Estado: Hecha
- [x] Actualizar `merchants.{repository,service}.ts` y sus tests unitarios.
- [x] Actualizar `menu.{repository,service}.ts` y sus tests unitarios.
- [x] Implementar `reviews-public.{repository,service,controller,routes}.ts` y `reviews-public.service.test.ts`.
- [x] Conectar en `app.ts`, `server.ts`, `openapi.ts` y `app.test.ts`.
- [x] Verificación: `npm run build -w apps/api`, `npm run test:unit -w apps/api` (38 archivos, 255/255), `npm run typecheck`, `npm run lint` y `npm run format:check` en verde.

### Fase 3 — Tests de integración con Testcontainers · Estado: Hecha
- [x] Actualizar tests de integración existentes de ficha (`merchant-profile.test.ts`).
- [x] Crear `apps/api/test/integration/public-reviews.test.ts` cubriendo listado público, filtros de ocultas/borradas, orden, paginación por cursor, nombre de pila y baja (RN-23), comercio desactivado/inexistente (RN-24), caché HTTP, y flujo integrado desde `POST /api/v1/reviews` hasta ficha, menú (RN-14) y listado de comercios por Puntaje ajustado con `C` separados (RN-15).
- [x] Verificación completa en verde: `test:scripts` (85/85), `@cartio/shared` (50/50), `apps/api` unit (38 archivos, 255/255), `apps/api` integration (18 archivos, 145/145 + 1 skipped preexistente), `@cartio/web` (23 archivos, 304/304), `npm run lint`, `npm run typecheck` y `npm run build`.

### Fase 4 — Documentación, `/evaluate` y cierre · Estado: Hecha
- [x] Actualizar `docs/sad.md` y `CHANGELOG.md`.
- [x] Correr `/evaluate` (6 agentes) y resolver hallazgos (3 bloqueantes de `test-auditor` y las observaciones de seguridad, arquitectura, reglas y docs resueltas).
- [x] Commit, push y PR hacia `develop` con `Closes #61` (con confirmación del usuario).

## Fuera de alcance

- Subida y eliminación de fotos de reseñas (#62).
- Edición y borrado de reseñas (#63).
- Creación, edición y borrado de respuestas del dueño (#64).
- Denuncias, moderación y vista del autor de sus reseñas ocultas (#65, #66).
- Embeddings y uso de `C` de productos en el asistente (#99).
- Pantallas web (specs 9 y 10).
