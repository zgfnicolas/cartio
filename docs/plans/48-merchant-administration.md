# Plan: administración de comercios por el administrador

Fecha: 2026-12-06 · Issue: #48 (spec #16) · Rama: `feat/48-administracion-de-comercios` · Estado: Implementado, pendiente de PR

> Retomado por otro agente: se integró `develop` (#45 y #46), `hasNoOverlaps` y `openingHoursListSchema` se importan de `merchants.ts` (el alta y la edición del admin exigen al menos una franja con `.min(1)`), el detalle del admin excluye `openNow`, la transferencia revisa el rol antes que la verificación (como el alta #42) y se agregó la entrada de `docs/sad.md`.

## Contexto

El ticket #42 implementó el alta de comercios (`POST /api/v1/admin/merchants`). Para completar la administración de comercios del spec #16 (HU-26, RN-20, RN-24, RN-27), el administrador necesita ver todos los comercios —incluidos los desactivados—, consultar su detalle, editar sus datos, transferir su propiedad a otro usuario no administrador y desactivarlos o reactivarlos.

Se apoya en piezas ya mergeadas en `develop`:
- `createAdminMerchantRouter` / `service` / `repository` (#42);
- `requireAuth`, `requireRole('admin')` y `requireMembership` que ya valida `merchantActive` (#39);
- `findPublicBySlug` y `lockOwnedMerchant` en `merchants.repository.ts`, que ya restringen `active = true` (#43, #44);
- orden de bloqueo `users` (`FOR UPDATE`) → `merchant_members` usado en la baja de cuenta (#41).

## Criterios de aceptación (#48)

- [x] Listado admin con los desactivados (y detalle admin para poder editar/administrar cualquiera)
- [x] Edición de datos del comercio por el administrador
- [x] Transferencia a otro usuario que no sea admin (el dueño anterior deja de serlo)
- [x] Desactivar y reactivar: al desactivar deja de verse en la ficha pública y de operar, los miembros no entran al panel y los canjes pendientes se cancelan (RN-24)
- [x] Eventos de log de auditoría (`admin.merchant_*`) sin datos personales
- [x] Tests unitarios (servicio con repositorio falso y reloj controlado) y de integración con Testcontainers

## Decisiones de diseño

1. **Rutas bajo `/api/v1/admin/merchants`** (todas protegidas con `authenticate` + `requireRole('admin')`):
   - `GET /api/v1/admin/merchants`: listado paginado por cursor (`createdAt`, `id` descendente), con filtro opcional `active` (`true` | `false`, por defecto todos) y búsqueda opcional `search` por nombre o slug.
   - `GET /api/v1/admin/merchants/:merchantId`: detalle completo de cualquier comercio (activo o desactivado), incluido el dueño actual (`id`, `name`, `email`) y `stampExpirationDays`.
   - `PATCH /api/v1/admin/merchants/:merchantId`: edición parcial de `name`, `typeSlug`, `description`, `address`, `location`, `phone`, `whatsapp`, `socialLinks`, `priceRange`, `services`, `paymentMethods` y `openingHours` (validando `merchant_types` y no solapamiento RN-41). Mantiene el `slug` estable para no romper URLs públicas.
   - `POST /api/v1/admin/merchants/:merchantId/transfer`: transfiere el comercio por `ownerEmail`.
   - `POST /api/v1/admin/merchants/:merchantId/deactivate`: desactiva el comercio y cancela sus canjes pendientes (`RN-24`).
   - `POST /api/v1/admin/merchants/:merchantId/reactivate`: reactiva el comercio (`RN-24`, sin restituir canjes cancelados).

2. **Transferencia de dueño (`RN-20`, `RN-27`, `RN-23`):**
   - El admin indica `ownerEmail` (consistente con el alta #42).
   - Se bloquea primero el usuario destino por email (`FOR UPDATE`, mismo orden de bloqueo que #41 para evitar deadlocks con una baja simultánea) y luego el comercio y sus membresías (`FOR UPDATE`).
   - Exige un usuario existente, activo (`deactivatedAt IS NULL`), con rol `customer` (`RN-27` → `409 admin_cannot_own_merchant`), email verificado (`emailVerifiedAt IS NOT NULL`) y distinto del dueño actual (`409 already_merchant_owner`). Si no existe, está dado de baja o sin verificar, responde `409 owner_unavailable`.
   - En la misma transacción: elimina la membresía `owner` del dueño anterior y asigna `owner` al nuevo usuario (si ya era `staff` en ese comercio, actualiza su rol a `owner`; si no, inserta la fila). El dueño anterior deja de ser miembro del comercio (HU-26).

3. **Desactivación y reactivación (`RN-24`):**
   - Al desactivar, dentro de la misma transacción se marca `merchants.active = false` y se pasan a `cancelled` (`cancelledAt = now`) todos los `redemptions` del comercio con `status = 'pending'`.
   - Si ya estaba desactivado al pedir `deactivate` (o activo al pedir `reactivate`), responde `409` (`merchant_already_inactive` / `merchant_already_active`).
   - La ficha pública (`GET /api/v1/merchants/:slug`) y los endpoints del panel del dueño (`requireMembership` y `lockOwnedMerchant`) ya filtran `active = true`, por lo que pasan a responder `404` automáticamente y se verifica en los tests de integración.

4. **Auditoría sin PII:**
   - El servicio recibe `logger` e informa eventos `info`:
     - `admin.merchant_updated` (`adminId`, `merchantId`, `fields`)
     - `admin.merchant_transferred` (`adminId`, `merchantId`, `previousOwnerId`, `newOwnerId`)
     - `admin.merchant_deactivated` (`adminId`, `merchantId`, `cancelledRedemptionsCount`)
     - `admin.merchant_reactivated` (`adminId`, `merchantId`)
   - Solo IDs y metadatos operativos, nunca emails ni datos personales.

## Archivos a crear o modificar

- `packages/shared/src/admin-merchants.ts` (y `index.ts`, `admin-merchants.test.ts`): esquemas Zod de query/respuesta de listado, detalle, edición admin, transferencia y estado.
- `apps/api/src/modules/admin/admin-merchants.repository.ts`: métodos de lectura (`list`, `findById`) y operaciones transaccionales (`updateMerchant`, `transferOwnership`, `setMerchantActiveStatus` con cancelación de `redemptions`).
- `apps/api/src/modules/admin/admin-merchants.service.ts`: casos de uso, validaciones de dominio, auditoría y reloj inyectable.
- `apps/api/src/modules/admin/admin-merchants.service.test.ts`: tests unitarios con repositorio falso y reloj fijo.
- `apps/api/src/modules/admin/admin-merchants.controller.ts` y `admin-merchants.routes.ts`: handlers y rutas nuevas con `requireRole('admin')`.
- `apps/api/src/openapi.ts`: documentación OpenAPI 3.1 de las 6 rutas nuevas.
- `apps/api/src/server.ts`: conectar `logger` y repositorio de lectura en `createAdminMerchantService`.
- `apps/api/test/integration/admin-merchants.test.ts`: tests de integración HTTP con Testcontainers (401/403/404/400/409, listado con desactivados y paginación, edición, transferencia y concurrencia con baja, desactivación RN-24 con canjes/ficha/panel, reactivación y logs de auditoría).
- `CHANGELOG.md`: entrada en `[Sin publicar]`.

## Fuera de alcance

- Cambios de esquema o migraciones de base de datos (todo el modelo ya existe en Drizzle).
- Pantallas o componentes de `apps/web/`.
- Cancelación de canjes por baja de usuario (#41) o por pasar a ser miembro (#59 · RN-08).
- Modificar el endpoint de alta (#42) más allá de mantenerlo 100% compatible.

## Verificación

- `npm test` (unitarios de `shared`, unitarios de `admin-merchants.service.test.ts`, e integración en `admin-merchants.test.ts` con Testcontainers).
- `npm run lint` y `npm run typecheck`.
- `npm run build`.
