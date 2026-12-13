# Plan: Cancelaciones de canjes por otras reglas

Fecha: 2026-12-12 · Issue: #59 (spec #18, ticket 5.5) · Rama: `feat/59-cancelaciones-canjes-por-reglas` · Estado: Implementado y evaluado; listo para PR

## Contexto
Con `#57` y `#58` mergeados en `develop`, el módulo `redemptions` ya cubre pedido, consulta, cancelación voluntaria, vencimiento y entrega en caja. Al auditar los tres disparadores externos de `#59`:
- **`RN-08` (alta como miembro):** hoy ni `POST /api/v1/merchants/:merchantId/staff` (`merchants-staff`) ni `POST /api/v1/admin/merchants/:merchantId/transfer` (`admin-merchants`) cancelan los canjes pendientes del cliente que pasa a ser miembro (empleado o dueño) de ese comercio.
- **`RN-23` (baja de cuenta):** `auth-deactivation.repository.ts` actualiza `redemptions` directamente (cruzando el límite de módulo), no separa pendientes vencidos sin marcar (`RN-07`) y no emite eventos `redemption.cancelled`.
- **`RN-24` (desactivación del comercio):** `admin-merchants.repository.ts` actualiza `redemptions` directamente, no separa pendientes vencidos sin marcar (`RN-07`) y no emite eventos `redemption.cancelled`.

No hace falta crear ni modificar migraciones de base de datos ni contratos HTTP nuevos.

Queda **fuera** de este ticket:
- Cambios en `apps/web/` (`#82` · 10.4 y `#87` · 11.3).
- Nuevos endpoints o cambios de contrato en OpenAPI (se mantienen exactamente los endpoints existentes).

## Decisiones (para objetar al revisar)
1. **Servicio transaccional en el módulo `redemptions` (ADR 0008, mismo patrón que `reviews-visit-flag` en `#66`):**
   - Crear `apps/api/src/modules/redemptions/redemptions-cancellation.repository.ts` y `redemptions-cancellation.service.ts` para que ningún otro módulo toque la tabla `redemptions` directamente.
   - Tres operaciones con alcance explícito, inyectadas en el composition root (`apps/api/src/server.ts`) dentro de la misma transacción del llamador:
     - `cancelForNewMember(customerId, merchantId, at)` — `RN-08` (usado por `merchants-staff.service.ts` en `addStaff` y por `admin-merchants.service.ts` en `transfer`).
     - `cancelForDeactivatedCustomer(customerId, at)` — `RN-23` (usado por `auth-deactivation.service.ts` en `deactivate`).
     - `cancelForDeactivatedMerchant(merchantId, at)` — `RN-24` (usado por `admin-merchants.service.ts` en `deactivate`).
2. **Coherencia con vencimiento al escribir (`RN-07`):**
   - Cada operación primero marca como `expired` los pendientes del alcance que ya pasaron su vencimiento (`status = 'pending' AND expires_at <= at`), y luego cancela atómicamente los pendientes vigentes (`status = 'pending' AND expires_at > at`, seteando `status = 'cancelled', cancelled_at = at`), devolviendo `{ id, merchantId, customerId }[]`.
   - Así nunca se sobreescribe como cancelado un canje que ya había vencido antes del evento, ni se tocan canjes `delivered`, `expired` ni canjes de otros comercios/clientes fuera del alcance.
3. **Respeto exacto de `RN-08` al agregarse como miembro:**
   - Al sumar un empleado (`POST /merchants/:merchantId/staff`) o transferir la titularidad (`POST /admin/merchants/:merchantId/transfer`), solo se cancelan los canjes pendientes de esa persona en **ese comercio**.
   - Se conservan intactos sus sellos (sin vencerlos ni descontarlos), sus reseñas publicadas y sus canjes pendientes en **otros comercios**.
4. **Orden global de bloqueos sin deadlocks:**
   - `addStaff` (`RN-08`): `users` (`FOR SHARE`, ordenados por ID) → `merchants` (`FOR UPDATE`) → `merchant_members` (`INSERT`) → `redemptions` (`UPDATE`).
   - `transfer` (`RN-08`): `users` (`FOR UPDATE`) → `merchants` (`FOR UPDATE`) → `merchant_members` (`FOR UPDATE`/upsert) → `redemptions` (`UPDATE`).
   - `deactivate` cliente (`RN-23`): `users` (`FOR UPDATE`) → `merchant_members` (`FOR UPDATE`) → `redemptions` (`UPDATE`) → `stamps` (`UPDATE`).
   - `deactivate` comercio (`RN-24`): `merchants` (`FOR UPDATE`) → `redemptions` (`UPDATE`).
   - Todas las transacciones respetan `users → merchants → merchant_members → redemptions → stamps`, compatibles sin ciclos con `POST /me/redemptions`, `POST /me/redemptions/:id/cancel` y `POST /merchants/:merchantId/redemptions/deliver`.
5. **Auditoría post-commit:**
   - Por cada canje cancelado automáticamente, el servicio llamador emite `redemption.cancelled` tras el commit con `{ event: 'redemption.cancelled', redemptionId, merchantId, customerId, reason: 'member_added' | 'customer_deactivated' | 'merchant_deactivated' }`, solo con IDs y motivo, nunca el código de 6 dígitos ni datos personales.

## Diseño
```
apps/api/src/
├── modules/
│   ├── redemptions/
│   │   ├── redemptions-cancellation.repository.ts   # expira vencidos (RN-07) y cancela pendientes activos por alcance
│   │   ├── redemptions-cancellation.service.ts      # cancelForNewMember (RN-08), cancelForDeactivatedCustomer (RN-23), cancelForDeactivatedMerchant (RN-24)
│   │   └── redemptions-cancellation.service.test.ts # unitarios del servicio transaccional
│   ├── merchants/
│   │   ├── merchants-staff.repository.ts            # exporta createMerchantStaffTransaction(tx)
│   │   ├── merchants-staff.service.ts               # + cancelForNewMember en addStaff + auditoría post-commit + reloj inyectable
│   │   └── merchants-staff.service.test.ts          # + tests unitarios RN-08
│   ├── auth/
│   │   ├── auth-deactivation.repository.ts          # saca acceso directo a redemptions y exporta createDeactivationTransaction(tx)
│   │   ├── auth-deactivation.service.ts             # + cancelForDeactivatedCustomer en transacción + auditoría post-commit
│   │   └── auth-deactivation.service.test.ts        # + tests unitarios RN-23
│   └── admin/
│       ├── admin-merchants.repository.ts            # saca acceso directo a redemptions
│       ├── admin-merchants.service.ts               # + cancelForNewMember en transfer (RN-08) y cancelForDeactivatedMerchant en deactivate (RN-24) + auditoría post-commit
│       └── admin-merchants.service.test.ts          # + tests unitarios RN-08 y RN-24
└── server.ts                                        # inyecta redemptions-cancellation en los 3 servicios

apps/api/test/integration/
├── redemptions-cancellations.test.ts                # Testcontainers: RN-08 (staff + transfer), RN-23, RN-24, RN-07 vencidos sin marcar y 3 carreras concurrentes Promise.all vs deliver
├── merchant-staff.test.ts                           # actualiza composición del servicio
├── account-deactivation.test.ts                     # actualiza composición del servicio
└── admin-merchants.test.ts                          # actualiza composición del servicio
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde)

### Fase 1 — Servicio transaccional de cancelaciones en `redemptions`
- Crear `redemptions-cancellation.repository.ts`, `redemptions-cancellation.service.ts` y `redemptions-cancellation.service.test.ts`.

### Fase 2 — Integración en `merchants-staff`, `auth-deactivation`, `admin-merchants` y `server.ts`
- Integrar `cancelForNewMember` en `merchants-staff` (`addStaff`) y `admin-merchants` (`transfer`), `cancelForDeactivatedCustomer` en `auth-deactivation` (`deactivate`) y `cancelForDeactivatedMerchant` en `admin-merchants` (`deactivate`).
- Quitar los imports directos de `redemptions` de `auth-deactivation.repository.ts` y `admin-merchants.repository.ts`.
- Conectar las tres transacciones en `apps/api/src/server.ts` y actualizar los unitarios de los tres módulos.

### Fase 3 — Tests de integración con PostgreSQL real, documentación y verificación
- Actualizar el wiring en `merchant-staff.test.ts`, `account-deactivation.test.ts` y `admin-merchants.test.ts`.
- Crear `apps/api/test/integration/redemptions-cancellations.test.ts` cubriendo:
  - `rn08` al agregar empleado (`POST /merchants/:merchantId/staff`): cancela solo el pendiente de ese comercio, expira vencidos sin marcar, conserva sellos, reseñas, canjes entregados y pendientes de otros comercios;
  - `rn08` al transferir dueño (`POST /admin/merchants/:merchantId/transfer`): cancela solo el pendiente del nuevo dueño en ese comercio y conserva el resto;
  - `rn23` en la baja del cliente (`POST /me/deactivate`): cancela pendientes en todos los comercios, expira vencidos sin marcar, conserva entregados y canjes ajenos;
  - `rn24` al desactivar comercio (`POST /admin/merchants/:merchantId/deactivate`): cancela pendientes de ese comercio sin tocar sellos ni otros comercios, y reactivar no los restituye;
  - concurrencia real (`Promise.all`) contra `POST /merchants/:merchantId/redemptions/deliver` para `addStaff` (`RN-08`), `deactivate` cliente (`RN-23`) y `deactivate` comercio (`RN-24`) sin deadlocks y con exclusión mutua.
- Actualizar `docs/sad.md` y `CHANGELOG.md`.
- Correr `npm test -w apps/api` (unitarios + integración de los 4 archivos tocados), `npm run typecheck`, `npm run lint` y `npm run build`.

## Verificación
- Tests unitarios y de integración con Testcontainers (`redemptions-cancellations.test.ts`, `merchant-staff.test.ts`, `account-deactivation.test.ts`, `admin-merchants.test.ts`), `npm run typecheck`, `npm run lint` y `npm run build` en verde.
