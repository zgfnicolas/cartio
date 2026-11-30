# Plan: migraciones 0003 y 0004 con las definiciones del MVP

Fecha: 2026-11-30 · Issue: #12 · Rama: `feat/12-migracion-definiciones-mvp` · Estado: En curso

## Contexto
El #10 (PR #11) dejó propuestos en `docs/data_model.md` los cambios de esquema de la revisión del MVP, en una sección "Cambios pendientes de migración (0003)" que este ticket retira. Este ticket los lleva al esquema de Drizzle, genera las migraciones y las aplica **solo en la base local de Docker**.

## Prerrequisitos
- [x] Node 26 (`nvm install 26 && nvm use`): con Node 24, `npm ci` falla por `engine-strict`.
- [ ] Docker Desktop abierto y `docker compose up -d`.
- [x] `npm ci` en la raíz: instala lo que ya está en el lockfile, sin agregar dependencias.

## Pasos
- [x] **Esquema TS** (`apps/api/src/db/schema/`):
  - **`loyalty.ts`:** `rewards` sin tipo, descuento ni límite diario, con `menu_item_id` obligatorio; `stamp_programs` con un vencimiento de 30 a 365 días; `visits` con `staff_id` obligatorio y la anulación consistente; `redemptions` con `stamp_cost`, `cancelled_at`, un pendiente por cliente y comercio y el CHECK de cancelado; `stamps` con `voided_at`, la FK compuesta al canje, el índice de saldo y un CHECK que impide un sello anulado y consumido a la vez.
  - **`enums.ts`:** sin `reward_type`; `redemption_status` con `cancelled`.
  - **`reviews.ts`:** aspectos, momento, modalidad y "volvería" opcionales; texto de 80 a 2000 caracteres; `hidden_*` y `deleted_at` con su CHECK; HNSW parcial. En `review_flags`, el CHECK de resolución completo.
  - **`merchants.ts` y `menu.ts`:** sin `average_score_cache`; `opening_hours` admite 00:00–00:00 (24 h); `menu_items.archived_at`.
  - **`auth.ts`:** `terms_accepted_at` y `deactivated_at`.
  - **`misc.ts`:** PK de `idempotency_keys` con `route` y `request_hash`.
- [x] Generar la primera migración: `npm run db:generate -- --name mvp_definitions` (con permiso).
- [x] Sumar `score_sum` a `merchants` y `menu_items` y generar la segunda: `npm run db:generate -- --name score_sum` (con permiso). Van separadas porque, si en la misma tabla se borra una columna y se agrega otra, drizzle-kit pregunta en forma interactiva si es un renombre. Por eso `menu_items.archived_at` también pasó a la segunda.
- [x] Revisar el SQL según `.agents/rules/migrations.md`. Corrección hecha con confirmación: en la 0003, drizzle creaba la FK `fk_stamps_redemption_same_customer_merchant` antes del `UNIQUE` `uq_redemptions_id_customer_merchant` que necesita; se movió el `UNIQUE` antes. `db:check` sigue sin diferencias.
- [ ] Aplicar en la base local: `npm run db:migrate` (con permiso).
- [ ] `npm run db:check`, `npm run db:seed` (con permiso) y verificar las restricciones nuevas en `psql`.
- [x] `docs/data_model.md` sin las marcas (0003) ni la sección de cambios pendientes; CHANGELOG.
- [ ] `/evaluate`; commit, push y PR a `develop` con `Closes #12` (con confirmación).

## Decisiones de implementación
- **CHECK de cancelado:** se escribe `status::text = 'cancelled'`. El valor `cancelled` se agrega al enum en la misma migración, y PostgreSQL no permite usar un valor nuevo como literal dentro de esa transacción.
- **Aspectos opcionales:** `ck_reviews_scores` no cambia. Un aspecto nulo hace que su `BETWEEN` dé NULL, y un CHECK con resultado NULL pasa.

## Requisitos para aplicar las migraciones
- **Tablas vacías.** La 0003 y la 0004 no rellenan datos. Requieren que estén vacías `visits`, `redemptions`, `rewards`, `idempotency_keys` y `reviews`, y que `merchants` y `menu_items` tengan `review_count = 0`. Fallan con filas porque:
  - `redemptions.stamp_cost` e `idempotency_keys.request_hash` son `NOT NULL` sin default;
  - `visits.staff_id` y `rewards.menu_item_id` pasan a `NOT NULL`;
  - el CHECK de `score_sum` no tiene relleno, y `average_score_cache` se borra sin respaldo.
- **Hoy:** solo la base local de Docker, con el seed actual, cumple la condición. Antes de `db:migrate`, se verifica con `SELECT count(*)` en cada una.
- **Base con datos:** aplicarlas en una base con datos exige primero una migración de datos (completar `stamp_cost` y `staff_id`, recalcular `score_sum` y `review_count`).
- **Reversión:** con una migración nueva; las columnas borradas no tienen datos.
- **Edición a mano de la 0003**, confirmada: el `UNIQUE (id, customer_id, merchant_id)` de `redemptions` va antes de la FK compuesta de `stamps` que lo usa. Si se regenera la 0003, hay que repetir la corrección.

## Fuera de alcance
- La lógica de servicios: canje atómico, anulación y purgas.
- Los tests de integración: van en el #2, que suma los casos de las restricciones nuevas (comentario en el #2).
- Supabase.

## Notas de revisión
—
