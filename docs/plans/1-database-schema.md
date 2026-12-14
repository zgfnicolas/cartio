# Plan: esquema de la base con Drizzle

Fecha: 2026-11-29 · Issue: #1 · Rama: `feat/1-esquema-base-drizzle` · PR: #3 · Estado: Hecho (mergeado el 2026-11-29)

## Contexto
Cartio necesita su base reproducible en cualquier máquina o servidor. Ya tiene el diseño relacional completo, en SQL y en español. Este ticket lo pasa a esquemas de Drizzle en inglés, con los nombres de `docs/data_model.md` y `GLOSSARY.md`, y genera las migraciones en `apps/api/drizzle/`. Docker ya levanta PostgreSQL 17 con PostGIS 3.7 y pgvector, pgAdmin y Mailpit. Solo falta registrar el servidor en pgAdmin.

`apps/api` hoy tiene solo un README. Se agrega lo mínimo para Drizzle: `package.json` y `tsconfig`. El resto de la Fase 1 sigue pendiente.

- **Rama:** `feat/1-esquema-base-drizzle`, desde `origin/develop`.
- **Plan en el repo:** `docs/plans/1-database-schema.md`, copia de este plan con el estado de cada paso.

## Pasos (cada 🔐 pide tu confirmación aparte)

### 1. Rama y plan
- `git switch -c feat/1-esquema-base-drizzle origin/develop`.
- Escribo `docs/plans/1-database-schema.md`.
- Ajusto la Fase 2 de `docs/plans/2026-11-30_project-foundation.md`: modelo completo e issue #1.

### 2. Mínimo de `apps/api` y dependencias 🔐
- **`apps/api/package.json`:**
  - `"name": "@cartio/api"`, `"type": "module"`, `engines` con Node 26.x.
  - Scripts: `db:generate` (`drizzle-kit generate`), `db:migrate` (`drizzle-kit migrate`), `db:check` (`drizzle-kit check`), `db:seed` (`node --env-file-if-exists=.env src/db/seed/index.ts`) y `typecheck` (`tsc --noEmit`).
- **`apps/api/tsconfig.json`:** strict, `noUncheckedIndexedAccess`, `module`/`moduleResolution` NodeNext, `allowImportingTsExtensions` y `rewriteRelativeImportExtensions`. El seed corre con el type stripping nativo de Node 26, sin sumar `tsx`.
- **Dependencias,** con las versiones de `docs/stack.md` y re-verificadas en npm el día de la instalación:
  - `apps/api`: `drizzle-orm@0.45.4`, `pg@8.23.1`, `argon2@0.45.2` (para hashear las contraseñas de las cuentas de demo).
  - devDependencies de `apps/api`: `drizzle-kit@0.31.11`, `@types/pg@8.23.1`.
  - devDependencies de la raíz: `typescript@6.0.3`.
- Raíz: agrego `db:generate` y `db:check`, que delegan al workspace como ya lo hacen `db:migrate` y `db:seed`.
- `npm install` genera el `package-lock.json`.

### 3. Configuración y cliente
- **`apps/api/drizzle.config.ts`:**
  - `dialect: 'postgresql'`, `schema: './src/db/schema/index.ts'`, `out: './drizzle'`.
  - `casing: 'snake_case'`, `extensionsFilters: ['postgis']`, `strict` y `verbose`.
  - Credenciales desde `DATABASE_URL`.
- **`apps/api/src/db/client.ts`:** `createDb(url)` con un Pool `max: 5`, los timeouts de la skill `drizzle-persistence` y `casing: 'snake_case'`. Exporta `type Db`.
- 🔐 **`apps/api/.env.example`:** agrego `DATABASE_URL=postgres://cartio:cartio@127.0.0.1:5432/cartio` y `SEED_PASSWORD`. Es un `.env.example`, pero el guardia lo trata como configuración de entorno.

### 4. Esquema (`apps/api/src/db/schema/`)

> Nota (#12): las migraciones 0003 y 0004 cambiaron parte de lo que sigue. Se eliminaron `reward_type`, el descuento y el límite diario de las recompensas, y `average_score_cache`. `redemption_status` suma `cancelled`. El esquema vigente está en `docs/data_model.md`.
Un archivo por área. Los enums van en `enums.ts` y `index.ts` reexporta todo. Los comentarios van en español y citan las RN.

| Archivo | Tablas |
|---|---|
| `enums.ts` | `pgEnum` con valores en inglés: `user_role` (customer, admin), `merchant_role` (owner, staff), `verification_token_type` (email_verification, password_reset), `qr_token_type` (customer, merchant), `visit_method` (customer_shows, customer_scans), `reward_type` (menu_item, add_on, discount), `redemption_status` (pending, delivered, expired), `review_status` (published, hidden), `meal_time` (breakfast, lunch, afternoon_snack, dinner, late_night), `service_mode` (dine_in, takeaway, delivery), `occasion` (solo, couple, family, friends, work), `wait_time` (under_10, from_10_to_20, from_20_to_40, over_40), `review_flag_status` (open, accepted, rejected) |
| `auth.ts` | `users`, `sessions`, `verification_tokens` |
| `merchants.ts` | `merchant_types`, `merchants`, `opening_hours`, `merchant_members` |
| `menu.ts` | `menu_categories`, `menu_items` |
| `loyalty.ts` | `stamp_programs`, `rewards`, `qr_tokens`, `visits`, `redemptions`, `stamps` |
| `reviews.ts` | `reviews`, `review_menu_items`, `review_photos`, `review_replies`, `review_flags` |
| `misc.ts` | `favorites`, `assistant_queries`, `idempotency_keys` |
| `relations.ts` | `relations()` de la 0.45 para las relational queries |

**Columnas.** Se traducen con `docs/data_model.md`:
- `price_cents`, `business_date`, `voided`, `expiration_days`, `average_score_cache` (el plan decía `adjusted_score_cache`, que nunca existió: el puntaje ajustado se calcula al consultar. La migración 0003 lo reemplaza por `score_sum`, ver `docs/data_model.md`), `review_count`, `body`, `would_return`, etc.
- `merchant_types.slug` con los valores en inglés, más un `name` en español para mostrar.

**Tipos.**
- `uuid().defaultRandom()`, `timestamp({ withTimezone: true })`.
- Ubicación: `geometry('location', { type: 'point', mode: 'xy', srid: 4326 })`.
- Embeddings: `vector({ dimensions: 384 })`.
- `text().array()` con default `'{}'`, `jsonb` con default.

**Restricciones.** Todas las del SQL original, cada una con nombre explícito (`pk_`, `fk_`, `uq_`, `ck_`, `ix_`):
- FKs compuestas con `foreignKey({ columns, foreignColumns, name })`:
  - categoría ↔ producto del mismo comercio;
  - recompensa ↔ producto;
  - canje ↔ recompensa;
  - reseña ↔ visita en `(visit_id, customer_id, merchant_id)` (RN-10);
  - plato reseñado ↔ producto y ↔ reseña.
- Los `unique` de soporte que esas FKs necesitan.
- `uq_visits_customer_merchant_business_date` (RN-02).
- `visit_id` único en `stamps` (RN-05) y en `reviews` (RN-11).
- `jti` como PK de `qr_tokens`, `visits.token_jti` único (RN-03).
- Índices únicos parciales con `.where(sql\`...\`)`: un dueño por comercio y un código de canje pendiente por comercio.
- Los CHECKs con `check(name, sql\`...\`)`:
  - rangos 1–5;
  - consistencia de `qr_tokens` por tipo;
  - `staff_id <> customer_id` (RN-08);
  - `voided = (voided_at IS NOT NULL)`;
  - consistencia de `delivered`;
  - recompensa de descuento con porcentaje;
  - texto de la reseña ≥ 80 caracteres;
  - plato reseñado: o `menu_item_id` o `custom_name`.

**Borrado.** `onDelete: 'restrict'` por defecto. `cascade` solo en:
- users → sessions, verification_tokens, merchant_members, favorites, idempotency_keys;
- reviews → review_menu_items, review_photos, review_replies.

`favorites` e `idempotency_keys` no tienen justificación en `docs/data_model.md`: la agrego en el mismo cambio.

**Índices.**
- Ubicación: GIST sobre `location` y GIST de expresión sobre `((location::geography))` (`.agents/rules/db.md`).
- HNSW `vector_cosine_ops` sobre los tres `embedding`.
- Los índices de consulta del SQL original, incluidos los parciales (`WHERE active`, `WHERE redemption_id IS NULL`, etc.).

**Diferencias con el original.**
- `visits.business_date` sin default: lo llena el servicio (RN-40).
- `redemptions.expires_at` mantiene el default `now() + interval '15 minutes'` (RN-07).
- Sin el bloque de RLS: queda para la Fase 6.

### 5. Migraciones 🔐
1. `npx drizzle-kit generate --custom --name enable_extensions -w apps/api` → `0000_enable_extensions.sql`, que completo con `CREATE EXTENSION IF NOT EXISTS postgis;` y `vector;`. Drizzle no puede generar extensiones: por eso es una migración `--custom`.
2. `npm run db:generate -- --name initial_schema` → `0001_initial_schema.sql`.

Reviso el SQL generado con la checklist de `.agents/rules/migrations.md`:
- ningún DROP;
- los CASCADE justificados;
- la constraint de RN-02 presente;
- los índices de expresión y HNSW bien emitidos.

Si `drizzle-kit` no emite bien algún índice de expresión o un CHECK, lo resuelvo en el esquema, no editando el `.sql`.

### 6. Seed (`apps/api/src/db/seed/index.ts`) 🔐 al correrlo
- **Idempotente:** en una transacción, borra en orden inverso a las FK y recarga con ids fijos.
- **Datos:**
  - los 5 tipos de comercio;
  - 4 cuentas de demo: `admin@cartio.test` (admin), `owner@cartio.test` (owner), `staff@cartio.test` (staff) y `customer@cartio.test` (customer), con el email verificado;
  - un comercio de demo con su programa de sellos, para que owner y staff tengan membresía.
- **Contraseñas:** hasheadas con argon2id a partir de `SEED_PASSWORD`. Si la variable falta, el seed falla con un mensaje claro: ninguna contraseña queda escrita en el repo, ni siquiera para Supabase.

### 7. pgAdmin 🔐 (configuración de Docker)
- **`docker/pgadmin/servers.json`:** servidor "Cartio local", host `db`, puerto 5432, base `cartio`, usuario `cartio`.
- **`docker-compose.yml`:**
  - monto el archivo en `/pgadmin4/servers.json:ro`;
  - `PGADMIN_CONFIG_SERVER_MODE: "False"` y `PGADMIN_CONFIG_MASTER_PASSWORD_REQUIRED: "False"`, para que abra sin pedir la contraseña maestra (solo escucha en 127.0.0.1).
- pgAdmin pide la contraseña de la base la primera vez. Para evitarlo hace falta un passfile; lo dejo afuera para no meter más configuración.

### 8. Documentación
- **`docs/data_model.md`:**
  - diccionario de las tablas que faltan (users, merchants, menu_items, rewards, review_menu_items…) con los nombres finales en inglés;
  - lista de enums;
  - justificación de los CASCADE nuevos.
- **`apps/api/README.md`:** cómo levantar la base, migrar y sembrar, y dónde está pgAdmin.
- **`CHANGELOG.md`:** una entrada en "Sin publicar".

## Archivos críticos
- `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/drizzle.config.ts`
- `apps/api/src/db/client.ts`, `apps/api/src/db/schema/*.ts`, `apps/api/src/db/seed/index.ts`
- `apps/api/drizzle/0000_enable_extensions.sql`, `apps/api/drizzle/0001_initial_schema.sql` y `apps/api/drizzle/meta/`
- `docker/pgadmin/servers.json`, `docker-compose.yml`
- `docs/data_model.md`, `docs/plans/1-database-schema.md`, `docs/plans/2026-11-30_project-foundation.md`

## Verificación
1. `docker compose up -d` y esperar a que `db` esté healthy. 🔐 Aplica a la base local `cartio` en `127.0.0.1:5432`; se revierte recreando el volumen, cosa que hacés vos.
2. `npm run db:migrate`, luego `SEED_PASSWORD=... npm run db:seed` dos veces seguidas: la segunda prueba que el seed es idempotente.
3. `npm run db:check` y `npm run db:generate`: no tiene que aparecer ninguna migración nueva.
4. `docker compose exec db psql -U cartio -c '\dt'`: tienen que aparecer las 23 tablas más `spatial_ref_sys`, y `\dx` tiene que listar postgis y vector.
5. Pruebas negativas manuales en una transacción con `ROLLBACK`, con psql:
   - segunda visita del mismo día → `uq_visits_customer_merchant_business_date` (RN-02);
   - reseña con la visita de otro cliente → la FK compuesta (RN-10);
   - segunda reseña de la misma visita → el UNIQUE (RN-11).
6. Abrir http://127.0.0.1:5050: el servidor "Cartio local" tiene que aparecer registrado.
7. `npm run typecheck` en verde.

`npm test` y `npm run lint` todavía no existen en `apps/api`: llegan con la Fase 1 y la 3. Los tests de integración con Testcontainers que cubren estas constraints entran con la Fase 3, que trae Vitest. Lo dejo anotado en el plan del repo.

Al terminar, me detengo para que lo revises. El commit, el `/evaluate` y el PR van después, con tu confirmación.

## Estado de la verificación (2026-11-29)

- [x] `db:migrate` sobre una base vacía: 23 tablas, PostGIS 3.7.0 y pgvector 0.8.7.
- [x] `db:seed` dos veces seguidas sin errores (idempotente).
- [x] `db:check` sin problemas y `db:generate` sin cambios pendientes.
- [x] Pruebas negativas con `ROLLBACK`: RN-02 (`uq_visits_customer_merchant_business_date`), RN-10 (`fk_reviews_visit_same_customer_merchant`) y RN-11 (`uq_reviews_visit`).
- [x] pgAdmin con el servidor "Cartio local" registrado.
- [x] `npm run typecheck` en verde.
- [x] `/evaluate`: un hallazgo alto (el seed podía vaciar una base remota), corregido con la guarda `SEED_ALLOW_REMOTE`.
- [x] Migración `0002`: `ck_qr_tokens_max_ttl` (RN-03) y `fk_stamps_visit_same_customer_merchant` (RN-01), aplicadas y probadas en local.
- [x] Revisión y merge del PR.

Desvíos:
- `@types/node@26.6.6` agregado (lo necesita el tsconfig).
- `apps/api/.env.example` no cambió: `DATABASE_URL` y `DEMO_SEED_PASSWORD` ya existían, y el seed usa esta última en lugar de `SEED_PASSWORD`.
- Los tests automáticos de estas restricciones (Testcontainers) quedan en el #2, para la Fase 3.
