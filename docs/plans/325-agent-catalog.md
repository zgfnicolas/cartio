# Plan #325: catálogo completo del agente (`insights`, etiquetas de platos, recompensas, lugares y vocabulario)

Ticket `#325` (`19.6`, sub-issue de `#320`, Spec 19). Rama `feat/325-catalogo-agente` desde `develop` (worktree `C:/Users/Facundo/dev/feat-325-catalogo-agente`). PR hacia `develop` con `Closes #325` y `Refs: RN-15, RN-26, RN-30, RN-42`.

> Bloqueante `#322` (anonimización en `*_redacted`) ya está en `develop` (`29f7f4f`). Este ticket no tiene bloqueos pendientes y tampoco toca el bucle ni el proveedor de IA (eso corre en paralelo en `#323` y `#324`).

## Decisiones técnicas

1. **Tabla `places` (`apps/api/src/db/schema/merchants.ts` + migración `0010_*`):**
   - Columnas:
     - `id` (UUID PK `pk_places`);
     - `slug` (`text`, única `uq_places_slug`, formato `^[a-z0-9-]+$`);
     - `name` (`text`, `CHECK char_length BETWEEN 2 AND 80`);
     - `aliases` (`text[]`, default `'{}'`, p. ej. `["costanera", "av costanera", "costanera general san martín"]` o `["playa arazaty", "arazaty", "juan pablo ii"]`);
     - `center` (`geometry(Point, 4326)`, orden `(lon, lat)`) con índice GiST `ix_places_center`, índice de expresión GiST `ix_places_center_geography` sobre `(center::geography)` e índice trigrama `ix_places_name_trgm` sobre `name`;
     - `radiusMeters` (`integer`, `CHECK BETWEEN 100 AND 20000`);
     - `createdAt` (`timestamptz`).
   - **Seed de Corrientes capital:** zonas y puntos reales curados con coordenadas de OpenStreetMap / Nominatim (Costanera Sur, Costanera Norte, Peatonal Junín, Centro, Plaza 25 de Mayo, Plaza Cabral, Parque Cambá Cuá, Puente General Belgrano, Barrio Cambá Cuá, Barrio Libertad, Barrio San Benito y Terminal de Ómnibus), cargados idempotentemente en `run-seed.ts` (el `TRUNCATE` descubre todas las tablas desde `schema` y `run-seed.ts` inserta `data.places`) y documentados con atribución ODbL en `docs/demo-data.md`.

2. **Funciones parametrizadas y vistas SQL sin crons (`merchant_insights` y `menu_item_insights`, D11):**
   - La migración `0010` define las funciones SQL estables `merchant_insights_for_redaction(p_redaction_version integer)` y `menu_item_insights_for_redaction(p_redaction_version integer)` junto con las vistas `merchant_insights` y `menu_item_insights` (`WITH (security_invoker = true)`, declaradas en Drizzle con `pgView(...).existing()`). Se mantienen sin materializar y **solo** se materializan con refresco al escribir reseñas si las consultas filtradas por candidato en `#332` superan la latencia objetivo.
   - **Filtros inviolables en todas las vistas (`RN-30` y `RN-42`):**
     - Comercios: `merchants.active = true` (`RN-24`).
     - Platos: `menu_items.archived_at IS NULL` (y `available = true` para precios/etiquetas ofertables).
     - Reseñas: `status = 'published'`, `deleted_at IS NULL`, `redaction_version = REDACTION_VERSION` (pasado por parámetro al repositorio) y `body_redacted IS NOT NULL` (falla cerrado: nunca expone filas sin anonimizar ni comentarios originales).
     - Recompensas: `rewards.active = true` y su `menu_items` asociado con `archived_at IS NULL` (`RN-26`).
   - **`merchant_insights` (una fila por comercio activo):**
     - Subpuntajes promedio (`food_avg`, `service_avg`, `ambience_avg`, `cleanliness_avg`, `value_for_money_avg`, redondeados a 2 decimales) y `would_return_rate` (sobre reseñas publicadas con `would_return IS NOT NULL`).
     - Conteo total de reseñas visibles (`published_review_count`) y popularidad (`recent_reviews_90d`, `created_at >= now() - interval '90 days'`).
     - Conteo por etiqueta de reseña (`review_tag_counts` en `jsonb`, que el servicio convierte a `reviewTagStats` con conteo y proporción) y lista cerrada de rasgos destacados (`featuredTraits` en `assistant-catalog.rules.ts`): solo entran si el comercio tiene ≥ 3 reseñas y proporción ≥ 30 % (`AGENT_INSIGHT_TRAIT_MIN_REVIEWS` y `AGENT_INSIGHT_TRAIT_MIN_RATIO`).
     - Distribución de `occasion`, `meal_time` y `service_mode`, mediana del gasto por persona (`median_spend_per_person_cents` con `percentile_cont(0.5)`) y espera típica (`typical_wait_time`, moda determinista).
     - Agregados del menú disponible (`available = true`): `min_price_cents`, `median_price_cents`, `max_price_cents`, conteo por etiqueta (`vegan`, `vegetarian`, `gluten_free`, `lactose_free`, `spicy`) y nombres de categorías con platos disponibles (`categories`).
     - Recompensas activas (`RN-26`): `active_rewards_count` y la más barata en sellos (`cheapest_reward_name`, `cheapest_reward_stamp_cost`, `cheapest_reward_menu_item_id`, desempate por `created_at ASC, id ASC`).
   - **`menu_item_insights` (una fila por plato no archivado de comercio activo):**
     - `menu_item_id`, `merchant_id`, `tags` (`menu_items.tags`), `available`, `price_cents`, `score_sum`, `review_count` y `adjusted_score` desde `menu_items` (`RN-14`/`RN-15`, `C` calculado sobre `menu_items`), más `recommend_rate` y hasta **2 comentarios anonimizados** (`recent_comments_redacted`: `comment_redacted` no nulo/vacío de reseñas publicadas con `redaction_version = REDACTION_VERSION` y `body_redacted IS NOT NULL` ordenados por `reviews.created_at DESC, review_menu_items.id ASC`, truncados al tope seguro, `RN-42`).

3. **Vocabulario único y contratos compartidos (`packages/shared`):**
   - Nuevo archivo `packages/shared/src/agent-catalog.ts` re-exportado desde `index.ts`:
     - Esquemas Zod estrictos (`merchantInsightSchema`, `menuItemInsightSchema`, `placeSchema`, `agentVocabularySchema`, `vocabularyEntrySchema`) con topes explícitos de longitud/arrays y función pura `fitItemsWithinByteBudget` para garantizar tope de bytes por resultado hacia el LLM (en `getMerchantInsights`, `getMenuItemInsights`, `listPlaces` y `getVocabulary`).
     - Vocabulario estático canónico en español con etiqueta y alias curados para todos los enums cerrados existentes en `packages/shared` (`merchantTypeSchema`, `menuItemTagSchema`, `merchantServiceSchema`, `merchantPaymentMethodSchema`, `reviewTagSchema`, `occasionSchema`, `mealTimeSchema`, `serviceModeSchema`, `waitTimeSchema`).
     - `assistant-catalog.service.ts` combina ese vocabulario estático con las categorías reales vigentes (de comercios activos y platos disponibles no archivados) y los `places` para exponer un `AgentVocabulary` único que consumirán `#331` y `#332`.

4. **Arquitectura en capas y alcance limpio (ADR 0008):**
   - Repositorio `apps/api/src/modules/assistant/assistant-catalog.repository.ts`, reglas puras `assistant-catalog.rules.ts` y servicio `assistant-catalog.service.ts` dentro del módulo `assistant`.
   - Este ticket **no** modifica todavía el prompt ni las herramientas de `assistant-tools.ts` (eso pertenece a `#331`/`#332`), ni agrega dependencias nuevas (`D10` intacto).
   - Nota de coordinación con `#324`: tanto `#324` como `#325` agregan una migración; antes de generar la migración de Fase 2 revisamos el último número en `apps/api/drizzle/` (hoy `0009`), sabiendo que si uno mergea antes a `develop` habrá que renumerar o regenerar la migración del segundo.

## Fases

1. **Contratos y vocabulario base (`packages/shared`) (hecha).**
   - Crear `packages/shared/src/agent-catalog.ts` con los esquemas Zod (`merchantInsightSchema`, `menuItemInsightSchema`, `placeSchema`, `agentVocabularySchema`), tope de bytes/longitud, vocabulario canónico español + alias sobre los enums compartidos, y re-export en `packages/shared/src/index.ts`.
   - Tests unitarios en `packages/shared/src/agent-catalog.test.ts` verificando cobertura exhaustiva de todos los enums (sin dejar ningún valor fuera del vocabulario), validación estricta y acotación de bytes.

2. **Base de datos: `places`, vistas SQL y seed (`apps/api/src/db/`) (hecha).**
   - Agregar tabla `places` al esquema (`apps/api/src/db/schema/merchants.ts`) y definiciones de solo lectura de las vistas `merchant_insights` y `menu_item_insights` (con `RN-15`, `RN-24`, `RN-26`, `RN-30` y `RN-42`).
   - Pedir confirmación previa al usuario y generar la migración `0010_*` con `npm run db:generate` (completando las vistas en el SQL generado si corresponde) y verificar `npm run db:check`.
   - Agregar el seed curado de lugares de Corrientes capital en `apps/api/src/db/seed/catalog/places.ts`, cargarlo en `run-seed.ts`, validarlo en `verify.ts` y documentar los lugares + atribución ODbL en `docs/demo-data.md` (cuidando que `demo-data-doc.test.ts` siga pasando).

3. **Servicio del catálogo, tests sobre el seed y medición de latencia (`apps/api/src/modules/assistant/`) (hecha).**
   - Crear `assistant-catalog.rules.ts`, `assistant-catalog.repository.ts` y `assistant-catalog.service.ts` (validación con Zod, rasgos destacados, tope de bytes en todas las lecturas y armado de `AgentVocabulary`).
   - Tests unitarios de reglas y servicio + test de integración con Testcontainers (`apps/api/test/integration/assistant-catalog.test.ts`) cargando el seed (`runSeed`) y comprobando `RN-15`, `RN-24`, `RN-26`, `RN-30` y `RN-42`.
   - **Medición real en Testcontainers (PostgreSQL 17, lectura completa sin `WHERE`, tiempo de pared de una corrida tras `runSeed` y clonado de reseñas/platos reseñados en transacción):**
     - Seed `1×` (~30 comercios, ~280 platos, ~390 reseñas): `merchant_insights` = **20,08 ms**, `menu_item_insights` = **145,13 ms** (escaneo completo sin filtro).
     - Volumen `10×` (~3.900 reseñas y sus platos reseñados clonados en transacción): `merchant_insights` = **82,09 ms**, `menu_item_insights` = **380,57 ms** (escaneo completo de toda la vista).
     - **Decisión:** al ser lecturas sin crons (D11), para el volumen actual de Cartio y las consultas filtradas por candidato (`merchant_id` / `menu_item_id`) en `#332` se mantienen funciones/vistas SQL regulares sin agregar complejidad de materialización (y la clonación `10×` no se deja fija en la suite regular de Vitest para no penalizar cada corrida); si en `#332` la latencia filtrada superara 100 ms, se evalúa parametrizar el filtro en SQL o pasar a vista materializada.

4. **Documentación y cierre (hecha).**
   - Actualizar `docs/data_model.md` (tabla `places` y funciones/vistas `merchant_insights` y `menu_item_insights`), `GLOSSARY.md` (`Insight`, `Lugar`, `Vocabulario`), `docs/demo-data.md` (ODbL + lugares), `docs/deployment.md` (RLS en tablas nuevas), `docs/sad.md` y `CHANGELOG.md`.
   - Correr verificación completa (`db:check`, `lint:changed`, `typecheck`, `build`, `packages/shared`, `test:api:unit` e integración `assistant-catalog.test.ts` + `seed.test.ts`) y `/evaluate` antes de pedir permiso para `git commit`, `git push` y abrir el PR hacia `develop`.
