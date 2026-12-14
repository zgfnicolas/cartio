# Plan: 7.1 · Favoritos

Fecha: 2026-12-06 · Issue: #67 (spec #20) · Rama: `feat/67-favoritos` · Estado: Fase 3 hecha, pendiente de commit y PR

## Contexto

El cliente marca, desmarca y lista sus comercios favoritos (HU-22), en una ruta propia que nunca se cachea para no mezclar datos de usuario con las respuestas públicas del listado, el mapa y la ficha (`docs/sad.md` › Abuso y red).

Ya está en `develop` (`a9dab7d`):
- **#33:** Testcontainers y fixtures (`apps/api/test/support/`).
- **#39:** `requireAuth`, `requireRole` y los middlewares de permisos.
- **#41:** la baja de cuenta borra `favorites` en `auth-deactivation.repository.ts` (RN-23).
- **#43, #44, #45:** el módulo `merchants`, con `toMerchantImages` y las reglas puras de horarios (`isOpenNow`, `wallClockAt` en `merchants-hours.rules.ts`).
- La tabla `favorites` ya existe en `apps/api/src/db/schema/misc.ts` (`pk_favorites(customer_id, merchant_id)`). Sin migraciones ni dependencias nuevas.

## Criterios de aceptación (#67 / #20)

- [x] `GET`, `PUT` y `DELETE` sobre `/api/v1/me/favorites` con `Cache-Control: no-store`, idempotentes
- [x] Permitido sin verificar el email (RN-22)
- [x] Los comercios desactivados no aparecen en el listado mientras estén desactivados (RN-24)
- [x] Tests unitarios y de integración HTTP con Testcontainers

## Decisiones (aprobadas el 2026-12-06)

1. **Dónde vive el código (ADR 0008):** dentro de `apps/api/src/modules/merchants/`, como `merchants-favorites.{routes,controller,service,repository}.ts`. Respeta los 8 módulos fijos de `AGENTS.md`, evita cruzar fronteras entre módulos y reutiliza `toMerchantImages`, `isOpenNow` y `wallClockAt`. Se monta en `app.ts` con `favorites?: Router` bajo `/api/v1/me/favorites`.
2. **Rutas y códigos de estado:**
   - `GET /api/v1/me/favorites` → `200 { items: FavoriteMerchant[] }`, solo comercios activos, ordenados del más reciente al más antiguo (`created_at DESC, merchant_id ASC`).
   - `PUT /api/v1/me/favorites/:merchantId` → `204`, idempotente. Responde `404` si el comercio no existe o está desactivado, y `400` si `:merchantId` no es un UUID válido.
   - `DELETE /api/v1/me/favorites/:merchantId` → `204`, idempotente (si no existía o el comercio está desactivado/inexistente también devuelve `204`; `400` si `:merchantId` no es un UUID válido).
   - Todas con `Cache-Control: no-store`.
3. **Forma del listado y sin paginación:** `{ items: FavoriteMerchant[] }` sin paginación, para que la web pueda cruzar los favoritos contra pantallas públicas cacheadas y armar la pantalla de favoritos (#78). Cada ítem incluye: `id`, `slug`, `name`, `typeSlug`, `address`, `priceRange`, `logoUrl`, `coverUrl`, `averageScore` (`null` si `reviewCount < 3`, RN-14), `reviewCount`, `isNew` (`reviewCount < 3`, RN-14), `openNow` (RN-40/RN-41) y `favoritedAt` (ISO datetime). Sin Storage configurado, `logoUrl` y `coverUrl` salen `null`.
4. **Permisos (RN-08, RN-22, RN-27):** `requireAuth` + `requireRole('customer')`, sin `requireVerified()`. Visitante o usuario dado de baja → `401`; administrador → `403`. Dueños y empleados pueden marcar favoritos sin restricción de RN-08 (que aplica a sellos, canjes y reseñas).
5. **Comercio desactivado y reactivado (RN-24):** no se borran filas al desactivar; `GET` filtra `merchants.active = true` (desaparece al desactivarse y vuelve al reactivarse). `PUT` sobre un comercio desactivado responde `404`; `DELETE` borra si existía y responde `204`.

## Diseño

### `packages/shared/src/favorites.ts`
- `favoriteMerchantParamsSchema`: `z.strictObject({ merchantId: z.uuid() })`.
- `favoriteMerchantSchema`: `z.strictObject` con los campos de tarjeta definidos en la decisión 3.
- `favoriteListResponseSchema`: `z.strictObject({ items: z.array(favoriteMerchantSchema) })`.
- Exportado desde `packages/shared/src/index.ts`, con tests en `packages/shared/src/favorites.test.ts`.

### `apps/api/src/modules/merchants/`
- `merchants-favorites.repository.ts`:
  - `listActiveByCustomer(customerId)`: `favorites INNER JOIN merchants` (`active = true`, proyección explícita, `ORDER BY favorites.created_at DESC, favorites.merchant_id ASC`) + carga en lote de `opening_hours` con `inArray` (2 consultas fijas, sin N+1).
  - `transaction(operation)`: abre la transacción de Drizzle y expone `hasActiveCustomer(customerId)` (bloqueo `FOR SHARE` sobre `users`, mismo orden que `auth-deactivation` y `merchants.repository.ts`), `hasActiveMerchant(merchantId)` (bloqueo `FOR SHARE` sobre `merchants` con `active = true`) e `insertIfAbsent(customerId, merchantId, createdAt)` (`onConflictDoNothing`).
  - `remove(customerId, merchantId)`: borra la fila de `(customerId, merchantId)`.
- `merchants-favorites.service.ts`:
  - `listFavorites(customerId)`: resuelve imágenes con `toMerchantImages`, `openNow` con `isOpenNow` + `wallClockAt(now(), timeZone)` (RN-40, RN-41) y `averageScore`/`isNew` según RN-14 (`reviewCount < 3` → `isNew: true, averageScore: null`; si no, `Number((scoreSum / reviewCount).toFixed(1))`).
  - `addFavorite(customerId, merchantId)`: lanza `FavoriteCustomerNotFoundError` o `FavoriteMerchantNotFoundError` según corresponda.
  - `removeFavorite(customerId, merchantId)`: delega al repositorio (idempotente).
- `merchants-favorites.controller.ts`: traduce HTTP ↔ servicio, valida la salida con `favoriteListResponseSchema` y convierte errores de dominio a `ApiError` (`401`/`404`).
- `merchants-favorites.routes.ts`: `favoritePaths` (`/api/v1/me/favorites`, `/`, `/:merchantId`), `authenticate` + `requireRole('customer')`, validación de `req.params`.

### Composición y OpenAPI
- `apps/api/src/app.ts`: suma `favorites?: Router` a `AppDeps`, montado en `favoritePaths.base`.
- `apps/api/src/server.ts`: instancia repositorio, servicio (con `storage` y `env.BUSINESS_TZ`) y router de favoritos.
- `apps/api/src/openapi.ts`: registra `GET /api/v1/me/favorites`, `PUT /api/v1/me/favorites/{merchantId}` y `DELETE /api/v1/me/favorites/{merchantId}` con `bearerToken` y los códigos de respuesta.

## Fases

### Fase 0 — Rama y plan · Estado: Hecha
- [x] `develop` actualizado con `origin/develop` (`a9dab7d`).
- [x] Rama `feat/67-favoritos` creada desde `develop`.
- [x] Plan y decisiones aprobados y guardados en `docs/plans/67-favorites.md`.

### Fase 1 — Contratos, repositorio y servicio · Estado: Hecha, pendiente de revisión
- [x] `packages/shared/src/favorites.ts`, `favorites.test.ts` (3 tests) y export en `index.ts`.
- [x] `apps/api/src/modules/merchants/merchants-favorites.repository.ts`.
- [x] `apps/api/src/modules/merchants/merchants-favorites.service.ts` y `merchants-favorites.service.test.ts` (7 tests).
- [x] Verificación: `npm run lint`, `npm run typecheck`, `npm test -w packages/shared` (23/23), `npm run test:unit -w apps/api` (204/204) y `npm run build -w apps/api` en verde.

### Fase 2 — HTTP, OpenAPI, composición e integración · Estado: Hecha, pendiente de revisión
- [x] `apps/api/src/modules/merchants/merchants-favorites.controller.ts` y `merchants-favorites.routes.ts`.
- [x] Montaje en `apps/api/src/app.ts` y `apps/api/src/server.ts`.
- [x] Registro en `apps/api/src/openapi.ts` y verificación en `apps/api/src/app.test.ts`.
- [x] `apps/api/test/integration/favorites.test.ts` (9 tests HTTP con Supertest + Testcontainers).
- [x] Verificación: `npm run lint`, `npm run typecheck`, `npm run build -w apps/api`, `npm run test:scripts`, `shared` (23/23), `web`, `api` unitarios (204/204) e integración completa (12 archivos, 105 pasados) en verde.

### Fase 3 — Documentación, `/evaluate` y cierre · Estado: En curso (listo para commit y PR)
- [x] Actualizar `docs/sad.md`, `docs/roles.md`, `docs/business_rules.md` y `CHANGELOG.md`.
- [x] Correr `/evaluate` (6 agentes) y resolver los 7 hallazgos medios y las 5 mejoras bajas:
  - inyección obligatoria de `authenticate` desde `server.ts` sin importar `auth.routes.ts` en `merchants-favorites.routes.ts` (ADR 0008);
  - tests de `rn08` (dueños y empleados en su propio comercio), `rn40` (zona horaria inyectada y cruce de medianoche), cliente verificado, resolución positiva de `logoUrl`/`coverUrl`, múltiples franjas en `opening_hours`, desempate `asc(merchantId)`, borrado de favorito en comercio desactivado y caso simétrico de `rn14` en `shared`;
  - documentación sincronizada (`docs/roles.md`, `docs/sad.md`, `docs/business_rules.md`, comentarios de RN y este plan).
- [ ] Commit, push y PR hacia `develop` con `Closes #67` (cada paso con confirmación).

## Fuera de alcance

- Pantallas y toggle optimista en la web (#78).
- Métricas del dueño (#68).
- Paginación del listado de favoritos.
