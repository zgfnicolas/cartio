# Plan: 6.1 · Crear una reseña

Fecha: 2026-12-06 · Issue: #60 (spec #19) · Rama: `feat/60-crear-una-resena` · Estado: Completa

## Contexto

Un cliente verificado reseña una visita verificada propia, no anulada, de hace menos de `7 × 24 h` y sin reseña previa (HU-10, RN-10, RN-11, RN-12). En la misma transacción se crea la reseña con sus productos (`review_menu_items`) y se actualizan `score_sum` y `review_count` del comercio y de cada producto del menú reseñado (RN-14).

Ya está en `develop` (`0e4ae11`):
- **#33:** Testcontainers y fixtures (`apps/api/test/support/`).
- **#39:** `requireAuth`, `requireRole` y `requireVerified`.
- Tablas `reviews`, `review_menu_items`, `visits`, `merchants`, `merchant_members` y `menu_items` con todas sus restricciones en `apps/api/src/db/schema/`. Sin migraciones ni dependencias nuevas.

## Criterios de aceptación (#60 / #19)

- [x] Visita propia, no anulada, de menos de 7 días y sin reseña (RN-10 a RN-12)
- [x] Puntuación general, al menos un producto con puntaje y texto de 80 a 2000; lo demás opcional
- [x] `score_sum` y `review_count` del comercio y de cada producto en la misma transacción (RN-14)
- [x] Un miembro no reseña su comercio (RN-08); tests unitarios y de integración con Testcontainers

## Decisiones (aprobadas el 2026-12-06)

1. **Módulo y ruta HTTP (ADR 0008):** módulo `apps/api/src/modules/reviews/` con `reviews.{rules,repository,service,controller,routes}.ts`, montado en `app.ts` bajo `/api/v1/reviews`: `POST /api/v1/reviews` responde `201 Created` con `Location: /api/v1/reviews/<id>` y `Cache-Control: no-store`. `customerId` sale del token y `merchantId` de la visita validada.
2. **Permisos y códigos de error (`docs/roles.md`, `docs/sad.md`):**
   - Ruta: `[authenticate, requireRole('customer'), requireVerified()]` (`401` visitante o baja, `403` admin o sin verificar).
   - Visita inexistente o de otro cliente → `404 not_found`.
   - Miembro del comercio reseñando su propio comercio (RN-08) → `403 forbidden`.
   - Comercio desactivado (RN-24) → `409 merchant_inactive`.
   - Visita anulada (RN-10, RN-25) → `409 visit_voided`.
   - Plazo de `7 × 24 h` vencido (RN-12) → `409 review_window_expired`.
   - Visita ya reseñada, incluso si la reseña fue borrada (RN-11) → `409 review_already_exists`.
   - Producto inexistente, de otro comercio o archivado → `400 invalid_menu_item`.
3. **Productos reseñados (`review_menu_items`):** 1 a 20 ítems; cada uno con exactamente `menuItemId` (UUID) o `customName` (2–80 chars), `score` (1–5), `recommends` (booleano), `comment` opcional (≤ 280) y `tags` opcional (≤ 10 de 1–30 chars). Sin `menuItemId` repetidos. Productos agotados (`available = false`, `archivedAt = null`) permitidos; archivados rechazados. Solo los ítems con `menuItemId` actualizan `menu_items.score_sum` y `menu_items.review_count`.
4. **Concurrencia y orden de bloqueos:** dentro de `repository.transaction`: `users` (`FOR SHARE`) → `visits` (`FOR UPDATE`) → verificación de membresía → `merchants` (`FOR UPDATE`) → `menu_items` ordenados por `id ASC` (`FOR UPDATE`), con traducción de `23505` sobre `uq_reviews_visit` como red de seguridad.
5. **Punto de extensión para embeddings (Spec #19):** hook opcional `onReviewPublished?: (reviewId: string) => void | Promise<void>` en `ReviewsServiceDeps`, ejecutado después del commit con fallos capturados y logueados para no afectar el `201`.

## Diseño

### `packages/shared/src/reviews.ts`
- Listas cerradas de `docs/data_model.md`: `reviewStatusSchema`, `reviewTagSchema`, `mealTimeSchema`, `serviceModeSchema`, `occasionSchema`, `waitTimeSchema`.
- `createReviewMenuItemSchema`, `createReviewRequestSchema`, `reviewMenuItemResponseSchema` y `reviewResponseSchema`.
- Exportado desde `packages/shared/src/index.ts`, con tests en `packages/shared/src/reviews.test.ts`.

### `apps/api/src/modules/reviews/`
- `reviews.rules.ts` (+ `reviews.rules.test.ts`): `REVIEW_WINDOW_MS` (`7 * 24 h`) e `isWithinReviewWindow(visitCreatedAt, now)` (RN-12).
- `reviews.repository.ts`: `transaction(operation)` con `hasActiveVerifiedCustomer`, `lockCustomerVisit`, `isMerchantMember`, `lockMerchant`, `hasReviewForVisit`, `lockActiveMenuItems`, `insertReview`, `insertReviewMenuItems`, `incrementMerchantScore`, `incrementMenuItemScores` (lote), y traducción de `23505`/`uq_reviews_visit`.
- `reviews.service.ts` (+ `reviews.service.test.ts`): `createReview(customerId, input)` valida reglas en transacción, actualiza contadores, dispara `onReviewPublished` post-commit y devuelve el DTO.
- `reviews.controller.ts` y `reviews.routes.ts`: `POST /api/v1/reviews` con `noStore`, validación Zod, traducción de errores de dominio a RFC 9457, `201` y `Location`.

### Composición y OpenAPI
- `apps/api/src/app.ts` y `apps/api/src/server.ts`: `reviews?: Router` montado en `/api/v1/reviews` con `authenticate ?? authUnavailable`.
- `apps/api/src/openapi.ts` y `apps/api/src/app.test.ts`: registra y verifica `POST /api/v1/reviews`.

## Fases

### Fase 0 — Rama y plan · Estado: Hecha
- [x] `develop` actualizado con `origin/develop` (`0e4ae11`).
- [x] Rama `feat/60-crear-una-resena` creada desde `develop`.
- [x] Plan y decisiones aprobados y guardados en `docs/plans/60-create-review.md`.

### Fase 1 — Contratos, reglas puras, repositorio y servicio · Estado: Hecha
- [x] `packages/shared/src/reviews.ts`, `reviews.test.ts` (4 tests) y export en `index.ts`.
- [x] `apps/api/src/modules/reviews/reviews.rules.ts` y `reviews.rules.test.ts` (1 test).
- [x] `apps/api/src/modules/reviews/reviews.repository.ts`.
- [x] `apps/api/src/modules/reviews/reviews.service.ts` y `reviews.service.test.ts` (11 tests).
- [x] Verificación: `npm run lint`, `npm run typecheck`, `npm run build -w apps/api`, `shared` y unitarios de `api` (30 archivos, 222/222) en verde.

### Fase 2 — HTTP, OpenAPI, composición e integración · Estado: Hecha
- [x] `reviews.controller.ts` y `reviews.routes.ts`.
- [x] Montaje en `apps/api/src/app.ts` y `apps/api/src/server.ts`.
- [x] Registro en `apps/api/src/openapi.ts` y verificación en `apps/api/src/app.test.ts`.
- [x] `apps/api/test/integration/reviews.test.ts` (Supertest + Testcontainers, 10 tests).
- [x] Verificación completa en verde: `npm run lint`, `npm run typecheck`, `npm run build -w apps/api`, `shared`, `web`, unitarios de `api` (30 archivos, 223/223) e integración de `api` (14 archivos, 122/122 + 1 skipped preexistente).

### Fase 3 — Documentación, `/evaluate` y cierre · Estado: Hecha
- [x] Actualizar `docs/sad.md`, `docs/business_rules.md` (precisión en RN-10) y `CHANGELOG.md`.
- [x] Correr `/evaluate` (6 agentes) y resolver o justificar hallazgos (0 bloqueantes; todas las observaciones resueltas).
- [x] Commit, push y PR hacia `develop` con `Closes #60` (cada paso con confirmación).

## Fuera de alcance

- Listado público de reseñas y puntaje ajustado (#61).
- Fotos de reseñas (#62), edición/borrado (#63), respuestas del dueño (#64), denuncias/moderación (#65) y denuncia automática al anular visita (#66).
- Generación de embeddings (#99).
