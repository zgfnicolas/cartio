# Plan: Pedido, cancelación y vencimiento del canje

Fecha: 2026-12-12 · Issue: #57 (spec #18, ticket 5.3) · Rama: `feat/57-pedido-cancelacion-vencimiento-canje` · Estado: Implementado y evaluado; listo para PR

## Contexto
Las tablas, índices y restricciones de canjes e idempotencia ya existen en PostgreSQL (`apps/api/src/db/schema/loyalty.ts` y `misc.ts`):
- `redemptions` con `status` (`pending | delivered | expired | cancelled`), `stamp_cost`, `code` (`^[0-9]{6}$`), `expires_at`, `delivered_by`, `delivered_at`, `cancelled_at`;
- índices parciales únicos `uq_redemptions_pending_code (merchant_id, code) WHERE status = 'pending'` y `uq_redemptions_pending_customer_merchant (customer_id, merchant_id) WHERE status = 'pending'`;
- `idempotency_keys (user_id, route, key)` con `request_hash`, `http_status` y `response`;
- `availableStampAt(now)` ya extraído en `apps/api/src/modules/redemptions/redemptions-balance.repository.ts` por `#56` para reutilizar en `#57`.

No hace falta crear ni modificar migraciones de base de datos.

Queda **fuera** de este ticket (se implementa en los dos tickets siguientes de la misma spec):
- Entrega del canje en caja y descuento de sellos con `FOR UPDATE` (`#58` · 5.4, `RN-09`).
- Cancelación automática de canjes pendientes al agregarse como miembro, darse de baja o desactivar el comercio (`#59` · 5.5, `RN-08`, `RN-23`, `RN-24`).
- Pantallas web del canje (`#82` · 10.4, que se desbloquea con este ticket).

## Decisiones (para objetar al revisar)
1. **Rutas bajo `/api/v1/me/redemptions` (montadas en el router de `profile`, igual que `/me/stamp-cards`, `/me/visits` y `/me/qr`), todas con `Cache-Control: no-store`:**
   - `POST /api/v1/me/redemptions` — `authenticate`, `requireRole('customer')`, `requireVerified()`.
     - Body (`createRedemptionRequestSchema`): `{ rewardId: uuid }` (`merchantId` se obtiene de la recompensa en la base, evitando inconsistencias).
     - Header opcional `Idempotency-Key` (8–100 caracteres, `redemptionIdempotencyKeySchema`).
     - Responde `201 Created` + header `Location: /api/v1/me/redemptions/<id>` con `redemptionResponseSchema`.
   - `GET /api/v1/me/redemptions` — `authenticate`, `requireRole('customer')` (lectura permitida también sin verificar email según `docs/roles.md:36`).
     - Query opcional (`customerRedemptionsQuerySchema`): `{ merchantId?: uuid, status?: redemptionStatus, cursor?: string, limit?: 1..50 (default 20) }`.
     - Antes de listar, vence (`pending → expired`) los canjes del cliente con `expires_at <= now` (`RN-07`).
     - Responde `200` con `{ items, nextCursor }` ordenado por `created_at DESC, id DESC`.
   - `GET /api/v1/me/redemptions/:redemptionId` — `authenticate`, `requireRole('customer')` (lectura permitida sin verificar email según `docs/roles.md:36`; usada por el polling de `#82`).
     - Vence el canje propio si está `pending` y `expires_at <= now`, y responde `200` con `redemptionResponseSchema` (`404` si no existe o es de otro cliente).
   - `POST /api/v1/me/redemptions/:redemptionId/cancel` — `authenticate`, `requireRole('customer')`, `requireVerified()` (`docs/roles.md:37`).
     - Transición atómica `pending → cancelled` (o confirma `pending → expired` si ya venció y responde `409 redemption_expired`). Responde `200` con el canje cancelado (`404` si no existe o es ajeno).
2. **Esquema compartido en `packages/shared/src/redemptions.ts` (ADR 0011):**
   - `redemptionStatusSchema` (`'pending' | 'delivered' | 'expired' | 'cancelled'`), `redemptionCodeSchema` (`/^[0-9]{6}$/`), `redemptionIdempotencyKeySchema` (8–100 chars), `createRedemptionRequestSchema`, `customerRedemptionsQuerySchema`, `redemptionResponseSchema` (`id`, `merchant: { id, name }`, `reward: { id, name }`, `stampCost`, `code`, `status`, `createdAt`, `expiresAt`, `deliveredAt`, `cancelledAt`), `customerRedemptionsListResponseSchema`.
   - Re-exportados desde `packages/shared/src/index.ts` para que `#58` y `#82` los consuman directamente.
3. **Reglas y concurrencia en `POST /api/v1/me/redemptions` (`RN-06`, `RN-07`, `RN-08`, `RN-24`, `RN-25`, `RN-26`, `RNF-08`):**
   - **Cupo de abuso (`RNF-08`):** `consumeRedemptionRequest(customerId)` en `auth-rate-limits.ts` — **5 pedidos por hora** por cliente (`429 rate_limited` con `Retry-After`).
   - **Orden de bloqueos en transacción:** `users` (`FOR UPDATE` cuando llega `Idempotency-Key` para serializar reintentos del mismo cliente incluso entre comercios distintos, o `FOR SHARE` sin clave; cliente activo y verificado) → lectura de `rewards` → bloqueo de `merchants` (`FOR UPDATE`, serializa canjes del comercio, código único y pendiente único; respeta el orden global `users` → `merchants` → `redemptions` → `stamps`).
   - **Idempotencia:** si llega `Idempotency-Key`, se consulta `idempotency_keys` (ventana de 24 h) para `(customerId, 'POST /api/v1/me/redemptions', key)`. Mismo `requestHash` (`sha256(rewardId)`) devuelve la respuesta guardada (`201`) sin crear otro canje; distinto `requestHash` responde `422 idempotency_conflict`.
   - **Validaciones dentro de la transacción:**
     - recompensa inexistente → `404 not_found`;
     - comercio desactivado (`RN-24`) → `409 merchant_inactive`;
     - recompensa inactiva (`RN-26`) → `409 reward_inactive`;
     - cliente miembro del comercio (`RN-08`) → `403 member_cannot_redeem`;
     - vence pendientes expirados del cliente en ese comercio (`UPDATE ... SET status = 'expired' WHERE ... AND expires_at <= now`);
     - si queda un pendiente vigente → `409 pending_redemption_exists`;
     - cuenta saldo vigente con `availableStampAt(at)` (`RN-06`, `RN-25`); si `balance < reward.stampCost` → `409 insufficient_stamps`;
     - genera código de 6 dígitos (`node:crypto` `randomInt(0, 1_000_000)` con `padStart(6, '0')`) libre entre los `pending` del comercio (ya serializado por el lock `FOR UPDATE` sobre `merchants`), inserta con `stampCost: reward.stampCost` y `expiresAt = at + 15 min`, y guarda la clave de idempotencia si corresponde.
   - **Auditoría post-commit:** `redemption.requested` y `redemption.cancelled` con solo IDs (`redemptionId`, `merchantId`, `customerId`, y `rewardId`/`stampCost` en el pedido). Nunca se loguea el código de 6 dígitos.
4. **Cancelación con vencimiento persistido (`RN-07`):**
   - Si al cancelar un canje `pending` ya pasó `expiresAt`, la transacción **confirma** el `UPDATE status = 'expired'` y luego el servicio lanza `RedemptionError('redemption_expired')` → `409 redemption_expired`. Así no hace rollback del vencimiento (coherente con `RN-07`: *"el vencimiento se aplica cada vez que se lee o se escribe un canje"*).

## Diseño
```
packages/shared/src/
├── redemptions.ts                                # esquemas Zod y tipos de canjes del cliente
├── redemptions.test.ts                           # unitarios de esquemas compartidos
└── index.ts                                      # re-export de redemptions.ts

apps/api/src/
├── modules/
│   ├── auth/
│   │   ├── auth-rate-limits.ts                   # + consumeRedemptionRequest (5/hora por cliente, RNF-08)
│   │   └── auth-rate-limits.test.ts              # + test del límite 5/hora
│   └── redemptions/
│       ├── redemptions.rules.ts                  # REDEMPTION_TTL_MINUTES = 15, redemptionExpiresAt, isRedemptionExpired, generateRedemptionCode
│       ├── redemptions.rules.test.ts             # tests puros sin base
│       ├── redemptions.repository.ts             # Drizzle: locks ordenados, vencer pendientes, saldo con availableStampAt, CRUD, idempotency_keys, cursor
│       ├── redemptions.service.ts                # request, listForCustomer, getForCustomer, cancel (transacciones, RN-07, auditoría)
│       ├── redemptions.service.test.ts           # unitarios con repositorio en memoria y reloj fijo
│       ├── redemptions.controller.ts             # HTTP ↔ servicio y mapa de errores RFC 9457
│       └── redemptions.routes.ts                 # POST/GET /redemptions, GET /redemptions/:redemptionId, POST /redemptions/:redemptionId/cancel
├── openapi.ts                                    # registro OpenAPI 3.1 de las 4 rutas
└── server.ts                                     # montaje en el router `profile` (`/api/v1/me`)

apps/api/test/integration/
└── redemptions.test.ts                           # Testcontainers: RN-06, RN-07, RN-08, RN-22, RN-24, RN-25, RN-26, RN-27, RNF-08, BOLA, idempotencia
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Contratos compartidos, reglas puras y rate limit
- Crear `packages/shared/src/redemptions.ts`, `redemptions.test.ts` y exportar desde `packages/shared/src/index.ts`.
- Agregar `consumeRedemptionRequest` (5/hora por cliente, `RNF-08`) en `apps/api/src/modules/auth/auth-rate-limits.ts` (+ test).
- Crear `apps/api/src/modules/redemptions/redemptions.rules.ts` y `redemptions.rules.test.ts`.

### Fase 2 — Repositorio, servicio, controlador, rutas y montaje
- Implementar `redemptions.repository.ts` (reutilizando `availableStampAt` de `redemptions-balance.repository.ts`, locks ordenados, vencimiento en lectura y escritura, paginación por cursor e `idempotency_keys`).
- Implementar `redemptions.service.ts` (+ `redemptions.service.test.ts`), `redemptions.controller.ts` y `redemptions.routes.ts`.
- Montar en `apps/api/src/server.ts` y registrar las 4 rutas en `apps/api/src/openapi.ts`.

### Fase 3 — Tests de integración con PostgreSQL real, documentación y verificación
- Implementar `apps/api/test/integration/redemptions.test.ts` cubriendo:
  - `rn07`: pedido `201` con código de 6 dígitos, vencimiento a los 15 min, `stampCost` congelado ante cambios de la recompensa, segundo pendiente rechazado (`409`), otro comercio permitido, vencido sin marcar que se vence en la misma transacción y no bloquea;
  - `rn07`: vencimiento al leer (`GET /me/redemptions` y `GET /me/redemptions/:id`) y al cancelar (confirma `expired` y devuelve `409`);
  - `rn07`: cancelación exitosa (`200`, `cancelledAt`, no toca sellos), cancelar ya cancelado o entregado (`409`);
  - `rn06` / `rn25`: saldo insuficiente excluyendo sellos vencidos, anulados y ya canjeados (`409`);
  - `rn08`: miembro del comercio bloqueado (`403`) en su comercio pero habilitado en otro;
  - `rn22` / `rn24` / `rn26` / `rn27`: sin verificar (`403` al escribir, `200` al leer), comercio desactivado (`409`), recompensa inactiva (`409`), admin (`403`), otro cliente (`404` BOLA);
  - `rnf08` + idempotencia: 5 pedidos por hora (`429` con `Retry-After`), replay con `Idempotency-Key` y conflicto `422`.
- Actualizar `docs/sad.md` y `CHANGELOG.md`.
- Correr `npm run typecheck`, `npm run lint`, `npm test` (shared + API unitarios e integración) y `npm run build`.

## Verificación
- `npm test -w packages/shared`, `npm test -w apps/api` (unitarios e integración con Testcontainers), `npm run typecheck`, `npm run lint` y `npm run build` en verde.
- `/api/docs` (OpenAPI 3.1) incluye las 4 rutas nuevas sin errores de generación.
