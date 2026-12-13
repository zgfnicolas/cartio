# Plan: Entrega del canje en caja

Fecha: 2026-12-12 · Issue: #58 (spec #18, ticket 5.4) · Rama: `feat/58-entrega-canje-caja` · Estado: Implementado y evaluado; listo para PR

## Contexto
Con `#57` mergeado en `develop`, los clientes ya piden, consultan y cancelan sus canjes (`/api/v1/me/redemptions`), y la base ya tiene todas las tablas, índices y restricciones necesarias (`apps/api/src/db/schema/loyalty.ts` y `misc.ts`):
- `redemptions` con `uq_redemptions_pending_code (merchant_id, code) WHERE status = 'pending'`, `ck_redemptions_delivered_consistency` y `ck_redemptions_delivered_by_not_customer` (`RN-08`);
- `stamps` con `redemption_id`, `fk_stamps_redemption_same_customer_merchant` (`RN-09`), índice parcial `ix_stamps_balance (customer_id, merchant_id, expires_at) WHERE redemption_id IS NULL AND voided_at IS NULL` y `ck_stamps_voided_not_redeemed` (`RN-25`);
- `availableStampAt(now)` en `apps/api/src/modules/redemptions/redemptions-balance.repository.ts`;
- `idempotency_keys` en `misc.ts`.

No hace falta crear ni modificar migraciones de base de datos.

Queda **fuera** de este ticket:
- Cancelación automática de canjes pendientes al agregarse como miembro, darse de baja o desactivar el comercio (`#59` · 5.5, `RN-08`, `RN-23`, `RN-24`).
- Historial completo de canjes del dueño (solo lectura de pendientes del Modo caja en este ticket, según Spec 5 US 12–18 y `#58`).
- Pantallas web de entrega en caja (`#87` · 11.3) y canje del cliente (`#82` · 10.4).

## Decisiones (para objetar al revisar)
1. **Rutas de Modo caja bajo `/api/v1/merchants/:merchantId/redemptions` (montadas en el router `merchants`, igual que `stamps-checkout`, siempre `Cache-Control: no-store`):**
   Todas exigen `authenticate`, `requireMembership(['owner', 'staff'], findMembership)` (`404` para `admin`, no miembro o comercio desactivado, `RN-24`, `RN-27`) y `requireVerified()` (`RN-22`), y revalidan staff activo/verificado, comercio activo y membresía vigente dentro de la transacción.
   - `GET /api/v1/merchants/:merchantId/redemptions/pending` — consulta de pendientes del Modo caja (Spec 5 US 13, `#87`).
     - Aplica vencimiento (`pending → expired`) sobre los pendientes vencidos del comercio antes de leer (`RN-07`).
     - Devuelve `200` con `{ items }` ordenados por `expires_at ASC, id ASC` (tope 50): cada ítem trae `id`, `reward: { id, name }`, `stampCost`, `customerFirstName` (solo nombre de pila), `createdAt` y `expiresAt`. **Nunca expone el código de 6 dígitos**, para que la lista sirva solo para consultar (`RN-07` punto 4).
   - `POST /api/v1/merchants/:merchantId/redemptions/preview` — vista previa al ingresar el código (`HU-14`, Spec 5 US 12 y 17).
     - Recibe `{ code }` en el cuerpo (`cashierRedemptionCodeRequestSchema`) para no filtrar el código de 6 dígitos en URLs ni logs de acceso.
     - Vence pendientes expirados del comercio y busca el `pending` vigente para `(merchantId, code)`.
     - Si no existe un `pending` vigente (código inexistente, de otro comercio, vencido, cancelado o entregado): responde `404 redemption_code_invalid` con `"Código inválido o vencido"`.
     - Si el cliente es el mismo empleado o miembro del comercio (`RN-08`): responde `403 member_cannot_redeem`.
     - Devuelve `200` con `{ id, code, reward: { id, name }, stampCost, customerFirstName, expiresAt }`.
   - `POST /api/v1/merchants/:merchantId/redemptions/deliver` — entrega atómica del canje (`RN-07`, `RN-08`, `RN-09`).
     - Recibe `{ code }` (`cashierRedemptionCodeRequestSchema`) y acepta header opcional `Idempotency-Key` (`redemptionIdempotencyKeySchema`, ventana de 24 h, `200` en replay, `422 idempotency_conflict` ante otro código).
     - Devuelve `200` con `{ id, merchantId, reward: { id, name }, stampCost, customerFirstName, status: 'delivered', deliveredAt, deliveredBy, consumedStamps }`.
2. **Orden de bloqueos, concurrencia y consistencia (`RN-07`, `RN-08`, `RN-09`, `RN-25`):**
   - **Orden global de locks:** `users` (`FOR UPDATE` sobre `staffId` si llega `Idempotency-Key` para serializar reintentos concurrentes, `FOR SHARE` si no) → `merchants` (`FOR SHARE`, activo) → `merchant_members` (`FOR SHARE`) → `redemptions` (`FOR UPDATE`) → `stamps` (`FOR UPDATE`, orden determinístico `expires_at ASC, created_at ASC, id ASC`).
   - Este orden coincide con `stamps-void` (`RN-25`: `users` → `visits` → `merchants` → `merchant_members` → `stamps`) y con `redemptions` (`#57`: `users` → `merchants` → `redemptions` → `stamps`), por lo que no introduce ciclos de deadlock con anulaciones concurrentes ni con pedidos/cancelaciones del cliente.
   - **Transición atómica `pending → delivered` (`RN-07` punto 5):**
     - Busca primero el canje `status = 'pending'` por `(merchantId, code)` con `FOR UPDATE`.
     - Si no aparece ningún `pending` (por ejemplo, otro empleado ya lo entregó o el cliente lo canceló mientras competían), consulta el registro más reciente de `(merchantId, code)`:
       - si está `delivered` → `409 redemption_already_delivered`;
       - si está `cancelled` → `409 redemption_already_cancelled`;
       - si está `expired` → `409 redemption_expired` (`"Código inválido o vencido"`);
       - si no existe en este comercio (código equivocado o de otro comercio) → `404 redemption_code_invalid` (`"Código inválido o vencido"`).
     - Si el `pending` ya pasó `expiresAt` (`isRedemptionExpired`): **confirma** `UPDATE redemptions SET status = 'expired'` dentro de la transacción y luego responde `409 redemption_expired`.
   - **Autoentrega y membresía (`RN-08`):** si `customerId === staffId` o el cliente es miembro del comercio, rechaza con `403 member_cannot_redeem` sin modificar el canje (respaldado además por `ck_redemptions_delivered_by_not_customer`).
   - **Descuento de los N sellos que vencen antes (`RN-09`) y falta de saldo (`RN-07` punto 6):**
     - Bloquea `FOR UPDATE` hasta `stampCost` sellos del cliente en ese comercio que cumplan `availableStampAt(at)` (`redemption_id IS NULL AND voided_at IS NULL AND expires_at > at`), ordenados por `expires_at ASC, created_at ASC, id ASC LIMIT stampCost`.
     - Si la cantidad bloqueada es menor que `stampCost` (por vencimiento de un sello o anulación concurrente de una visita): **confirma** `UPDATE redemptions SET status = 'expired' WHERE id = $1 AND status = 'pending'` en la base y luego lanza `409 insufficient_stamps` (`"Al cliente ya no le alcanzan los sellos; el canje quedó vencido"`).
     - Si alcanza: ejecuta `UPDATE redemptions SET status = 'delivered', delivered_by = $staffId, delivered_at = $at WHERE id = $id AND status = 'pending' AND expires_at > $at` verificando 1 fila actualizada, y luego `UPDATE stamps SET redemption_id = $id WHERE id IN (...) AND redemption_id IS NULL AND voided_at IS NULL` verificando exactamente `stampCost` filas actualizadas.
     - Si llegó `Idempotency-Key`, guarda el replay en `idempotency_keys` (ruta `POST /api/v1/merchants/${merchantId}/redemptions/deliver`, `httpStatus: 200`).
3. **Auditoría post-commit:**
   - Emite `redemption.delivered` solo cuando se concreta la entrega (no en replay), con `{ event: 'redemption.delivered', redemptionId, merchantId, customerId, rewardId, staffId, stampCost }` — nunca escribe el código de 6 dígitos ni datos personales en los logs.
4. **Reglas puras (`redemptions.rules.ts`):**
   - Agregar `customerFirstName(name)` (extrae primer nombre con fallback seguro) y `selectExpiringStampIds(stamps, count, at)` (filtra vigentes y elige los `N` que vencen antes por `expiresAt ASC, createdAt ASC, id ASC`, con tests unitarios de reloj fijo tal como pide Spec 5).

## Diseño
```
packages/shared/src/
├── redemptions.ts                                # + esquemas y tipos de caja (code request, pending list, preview, deliver)
├── redemptions.test.ts                           # + tests de esquemas de caja (sin code en lista pendiente)
└── index.ts                                      # + re-export de los esquemas/tipos nuevos

apps/api/src/
├── modules/redemptions/
│   ├── redemptions.rules.ts                      # + customerFirstName, selectExpiringStampIds (reglas puras RN-09)
│   ├── redemptions.rules.test.ts                 # + tests puros de selección de sellos que vencen antes
│   ├── redemptions-cashier.repository.ts         # Drizzle: locks ordenados, vencer pendientes del comercio, pending list, preview, deliver con FOR UPDATE en stamps e idempotency_keys
│   ├── redemptions-cashier.service.ts            # listPending, preview, deliver (transacciones, RN-07/08/09, auditoría)
│   ├── redemptions-cashier.service.test.ts       # unitarios con repositorio falso y reloj fijo
│   ├── redemptions-cashier.controller.ts         # HTTP ↔ servicio y mapa de errores RFC 9457
│   └── redemptions-cashier.routes.ts             # GET /:merchantId/redemptions/pending, POST .../preview, POST .../deliver
├── openapi.ts                                    # registro OpenAPI 3.1 de las 3 rutas de caja
└── server.ts                                     # montaje en el router `merchants`

apps/api/test/integration/
└── redemptions-cashier.test.ts                   # Testcontainers: RN-07, RN-08, RN-09, RN-22, RN-24, RN-25, RN-27, concurrencia real con Promise.all
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Contratos compartidos y reglas puras
- Extender `packages/shared/src/redemptions.ts`, `packages/shared/src/redemptions.test.ts` y `packages/shared/src/index.ts` con los esquemas y tipos de caja (verificando que `cashierPendingRedemptionItemSchema` rechace `code`).
- Agregar `customerFirstName` y `selectExpiringStampIds` en `apps/api/src/modules/redemptions/redemptions.rules.ts` y sus tests unitarios en `redemptions.rules.test.ts`.

### Fase 2 — Repositorio, servicio, controlador, rutas y OpenAPI
- Implementar `redemptions-cashier.repository.ts`, `redemptions-cashier.service.ts` (+ `redemptions-cashier.service.test.ts`), `redemptions-cashier.controller.ts` y `redemptions-cashier.routes.ts`.
- Montar `createCashierRedemptionsRouter` en `apps/api/src/server.ts` bajo `merchants` y registrar las 3 rutas en `apps/api/src/openapi.ts`.

### Fase 3 — Tests de integración con PostgreSQL real, documentación y verificación
- Implementar `apps/api/test/integration/redemptions-cashier.test.ts` cubriendo:
  - `rn07`: lista de pendientes solo lectura sin `code` y vencimiento al leer; preview con nombre de pila y recompensa; `"Código inválido o vencido"` (`404`) ante código inexistente, de otro comercio, vencido, cancelado o entregado;
  - `rn07` + `rn09`: entrega exitosa (`200`), descuento de los `N` sellos que **vencen antes** (verificando en BD exactamente cuáles recibieron `redemption_id` y que el resto quedó libre), auditoría `redemption.delivered` sin el código;
  - `rn07` sin saldo al entregar (sello vencido o visita anulada entre pedido y entrega): persiste `status = 'expired'` en BD y responde `409 insufficient_stamps`;
  - `rn07` vencimiento exacto al entregar (`expiresAt <= now`): persiste `status = 'expired'` y responde `409 redemption_expired`;
  - `rn08`: rechazo `403 member_cannot_redeem` si el miembro intenta entregarse su propio canje (o entregar a otro miembro del mismo comercio);
  - **Concurrencia real con `Promise.all`:**
    1. dos empleados entregando el mismo código en paralelo → `[200, 409 redemption_already_delivered]`, `N` sellos descontados una sola vez y 1 log `redemption.delivered`;
    2. entrega en caja y cancelación del cliente en paralelo → exactamente uno gana (`[200, 409]`), sin sellos descontados si ganó cancelación;
    3. entrega en caja y anulación de visita (`RN-25`) concurrentes sobre el último sello disponible → sin deadlock, exactamente uno consume o anula el sello (nota: dos canjes `pending` simultáneos del mismo cliente en el mismo comercio no son posibles en PostgreSQL por `uq_redemptions_pending_customer_merchant`, `RN-07`);
    4. dos entregas concurrentes con misma `Idempotency-Key` → `[200, 200]` idénticos (mismo código) y `[200, 422 idempotency_conflict]` (otro código).
  - permisos y validación HTTP (`400`, `401`, `403`, `404` y `application/problem+json` en las 3 rutas: visitante, cliente ajeno, miembro de otro comercio, empleado sin verificar, admin, comercio desactivado, dueño y empleado habilitados).
- Actualizar `docs/sad.md`, `docs/data_model.md` (nota de `idempotency_keys` para `deliver`) y `CHANGELOG.md`.
- Correr `npm test -w packages/shared`, `npm test -w apps/api` (unitarios e integración), `npm run typecheck`, `npm run lint` y `npm run build`.

## Verificación
- Todos los tests de `packages/shared` y `apps/api` (unitarios e integración con Testcontainers), `npm run typecheck`, `npm run lint` y `npm run build` en verde.
- `/api/docs` genera el contrato OpenAPI 3.1 con las 3 rutas nuevas sin errores.
