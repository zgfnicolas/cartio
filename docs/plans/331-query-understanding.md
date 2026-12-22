# Plan #331: comprensión de la consulta (especificación de búsqueda, sinónimos, entidades y negaciones)

Ticket `#331` (sub-issue de `#320`, Spec 19). Rama `feat/331-comprension-consulta` desde `develop` (`352642c`). PR hacia `develop` con `Closes #331` y `Refs: RN-30, RN-40, RN-42, RN-45`.

## Frontera con `#332`, `#333` y compatibilidad con `#326`

- **`#331` (este ticket):** define `assistantQuerySpec` en `packages/shared`, construye el prompt dinámico con el vocabulario de `#325` (`AgentVocabulary`), agrega la tabla `search_synonyms` + seed curado, implementa la normalización determinista (sinónimos, números informales, momentos `RN-40`, descarte con log de valores fuera de vocabulario) y la vinculación de entidades con `pg_trgm` + `f_unaccent`, reemplaza `assistant-plan.*` y traduce `AssistantQuerySpec` a las 4 herramientas actuales sin regresiones.
- **`#332` (siguiente):** reemplaza las 4 herramientas actuales por las 9 del catálogo e implementa el ranking multicriterio usando `hard`, `exclude`, `soft` y `sort` de `AssistantQuerySpec`.
- **`#333` (siguiente):** agrega la repregunta libre en lenguaje natural y la relajación automática de restricciones usando `ambiguity` y `hard` de `AssistantQuerySpec`. Hasta entonces, se mantiene compatible la repregunta cerrada de `#278` (`clarification`).
- **`#326` (caché semántico de planes):** ya mergeado en `develop`; al migrarlo a `assistantQuerySpecSchema` y cambiar el prefijo de versión de `PLAN_CACHE_PROMPT_VERSION` (`spec-v1-r<REDACTION_VERSION>-<hash>`), las entradas cacheadas del esquema viejo quedan invalidadas automáticamente sin tocar la tabla `assistant_plan_cache`.

## Decisiones

1. **Especificación de búsqueda tipada (`packages/shared/src/query-spec.ts`):**
   - `assistantQuerySpecSchema` (`AssistantQuerySpec`) en `packages/shared` como única fuente de tipos para API, caché de planes y eval (`ADR 0011`):
     - `target`: `dish`, `merchant`, `review_insight`, `reward`, `merchant_info`, `compare`, `out_of_scope`;
     - `keywords`, `semantic`, `entities` (`merchant | dish | category | place` con `resolvedId?` y `confidence?`);
     - `hard`: restricciones duras alineadas con el inventario (tipos, categorías, etiquetas de dieta, precio mín/máx, gasto máx por persona, rango de precios, servicios, pagos, `openNow` / `at`, `near` / lugar / distancia máx, puntaje mín general o por aspecto, ocasión, momento de comida, modo de servicio, espera máx, recompensa, novedad);
     - `exclude`: negaciones duras (etiquetas, tipos, categorías, términos, comercios);
     - `soft`: preferencias blandas con peso (`0.1..1`);
     - `sort`: hasta 3 claves multiclave con dirección;
     - `groupSize`: cantidad de personas (`1..30`);
     - `ambiguity`: lista tipada (`entity_multiple`, `entity_weak`, `vague_request`, `conflicting_constraints`, `dubious_price_unit`, `near_without_location`, `missing_context`) + `clarification` cerrada compatible con `#278`.

2. **Tabla `search_synonyms` (`apps/api/src/db/schema/misc.ts` + migración `0013` + seed):**
   - Mapea lunfardo, abreviaturas y regionalismos (`term` normalizado único, `uq_search_synonyms_term`) a un término canónico (`canonical_term`) o directamente a un valor cerrado de `AgentVocabulary` (`menu_item_tag`, `merchant_type`, `menu_category`, `service`, `payment_method`, `occasion`, `meal_time`, `service_mode`, `wait_time`, `review_tag`).
   - Catálogo curado inicial en `apps/api/src/db/seed/catalog/search-synonyms.ts` (`birra`, `chori`, `milanga`, `morfar`, `veggie`, `sin tacc`, `celiaco`, `cafecito`, `helado de agua`, `pizza a la piedra`, `facturas`, etc.), cargado en `run-seed.ts`.

3. **Prompt dinámico y normalización determinista (`RN-30`, `RN-40`):**
   - `buildQueryUnderstandingPrompt(vocabulary)` arma el prompt de comprensión con los valores válidos, alias y ejemplos rioplatenses desde `AgentVocabulary` (`#325`), cacheado en memoria con TTL corto junto con sinónimos.
   - `normalizeQuerySpec` aplica sinónimos sobre `keywords`/`hard`/`exclude`, normaliza números informales (`"10 lucas"`, `"10 mil"`, `"10k"`, `"una gamba"`), detecta precios fuera de rango del catálogo (`dubious_price_unit`), interpreta momentos (`RN-40`, `BUSINESS_TZ`), descarta valores fuera de vocabulario registrando un aviso estructurado sin texto libre (`assistant.query_spec_dropped_values`, `RN-42`) y traduce la especificación a las herramientas actuales (`querySpecToToolCall`) y parches (`applyQuerySpecPatch`).

4. **Vinculación de entidades con `pg_trgm` y `f_unaccent`:**
   - Consulta comercios activos (`RN-24`), platos disponibles no archivados (`RN-26`, `RN-30`), categorías activas y `places` (`#325`).
   - Vínculo único fuerte → completa `resolvedId` / `resolvedName` / `placeId` / `placeSlug` y limpia ruido; vínculo débil → `ambiguity` (`entity_weak`); dos o más candidatos cercanos → `ambiguity` (`entity_multiple`), nunca elige al azar (`RN-30`).

5. **Eval de cobertura (`#330`):**
   - Agrega métricas de precisión y recall por campo de `AssistantQuerySpec` en `apps/api/test/eval/assistant-coverage/` (`score.ts` + `score.test.ts`).

## Fases

1. **Esquema `assistantQuerySpec` en `packages/shared` (hecha).**
   - Crear `packages/shared/src/query-spec.ts` y re-exportar desde `packages/shared/src/index.ts`.
   - Tests unitarios en `packages/shared/src/query-spec.test.ts`.
   - Verificar `build`, `typecheck`, `test` en `@cartio/shared` y `lint:changed`.

2. **Tabla `search_synonyms`, migración `0013` y seed curado (`apps/api/src/db/`) (hecha).**
   - Agregar `searchSynonyms` en `apps/api/src/db/schema/misc.ts`.
   - Generar `apps/api/drizzle/0013_search_synonyms.sql` (con confirmación explícita) y verificar `npm run db:check`.
   - Crear `apps/api/src/db/seed/catalog/search-synonyms.ts`, cargarlo en `run-seed.ts` y agregar tests de consistencia del catálogo.

3. **Prompt dinámico, normalización determinista y vinculación de entidades (`apps/api/src/modules/assistant/`) (hecha).**
   - Crear `assistant-query-understanding.prompt.ts`, `assistant-query-understanding.rules.ts`, `assistant-entity-linking.repository.ts` y `assistant-query-understanding.service.ts`.
   - Tests unitarios de reglas/normalización/prompt y test de integración con Testcontainers (`assistant-entity-linking.test.ts`).

4. **Reemplazo de `assistant-plan.*`, cableado y caché (`#326`) (hecha).**
   - Eliminar `assistant-plan.schema.ts`, `assistant-plan.rules.ts` y `assistant-plan.rules.test.ts`.
   - Migrar `assistant-loop.service.ts`, `assistant-explanation.rules.ts`, `assistant-response.service.ts`, `assistant-plan-cache.*` y `server.ts` a `AssistantQuerySpec`.
   - Actualizar tests unitarios y de integración afectados.

5. **Eval por campo, documentación y cierre (implementada; corrida real de `eval:coverage` con `LLM_API_KEY` pendiente manual antes de merge).**
   - Sumar precisión/recall por campo en `apps/api/test/eval/assistant-coverage/`.
   - Actualizar `docs/business_rules.md` (`RN-30`), `GLOSSARY.md`, `docs/data_model.md`, `docs/deployment.md`, `docs/sad.md` y `CHANGELOG.md`.
   - Verificación completa (`db:check`, `format:check`, `lint`, `typecheck`, `build`, `test`, Testcontainers y `/evaluate`). Nota: en el entorno local sin clave de Groq, la corrida real de `eval:coverage` (`EVAL_SUBSET=smoke`) contra `docs/eval/assistant-baseline.md` queda pendiente para ejecutar manualmente con `$env:LLM_API_KEY` antes del merge.
