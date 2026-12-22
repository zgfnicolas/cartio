# Plan #326: caché semántico de planes con pgvector

Ticket `#326` (sub-issue de `#320`, Spec 19). Rama `feat/326-cache-planes` desde `develop`. PR hacia `develop` con `Closes #326` y `Refs: RN-30, RN-42, RN-45`.

## Dependencia `#331` y estrategia de desacoplamiento

El issue `#326` figura bloqueado por `#331` ("19.7 · Comprensión de la consulta"), todavía abierto en `develop`. Para avanzar sin esperar ni duplicar trabajo, el caché se diseña detrás de `AssistantPlanCacheService` (`apps/api/src/modules/assistant/assistant-plan-cache.service.ts`), desacoplado del esquema concreto de la especificación:

- Hoy `spec jsonb` se valida con `assistantPlanSchema` (`assistant-plan.schema.ts`) y se versiona con `prompt_version` derivado de `REDACTION_VERSION` y del hash de `ASSISTANT_PLAN_PROMPT`.
- Cuando llegue `#331`, solo se cambia el esquema Zod del caché (`assistantQuerySpec`) y cambia `prompt_version`, invalidando automáticamente las filas anteriores sin tocar la tabla, el repositorio ni la lógica de búsqueda y poda.

## Decisiones

1. **Tabla `assistant_plan_cache` (`apps/api/src/db/schema/misc.ts` + migración `0012`):**
   - Columnas: `id` (`uuid` PK `pk_assistant_plan_cache`), `question_normalized` (`text`, `uq_assistant_plan_cache_question`), `embedding` (`vector(384)`, índice HNSW `ix_assistant_plan_cache_embedding` con `vector_cosine_ops`), `spec` (`jsonb`), `prompt_version` (`text`, índice `ix_assistant_plan_cache_prompt_version`), `hits` (`integer` default `0`, `CHECK >= 0`), `created_at` y `last_used_at` (`timestamptz`, índice de poda `ix_assistant_plan_cache_eviction` en `(last_used_at, hits)`).
   - Solo almacena preguntas ya anonimizadas (`RN-42`).

2. **Búsqueda en dos pasos (`assistant-plan-cache.service.ts`):**
   - **Paso 1 (exacto):** consulta por `(question_normalized, prompt_version)` vigente y dentro del TTL. Si coincide, devuelve el plan sin calcular el embedding de la consulta (0 ms de CPU).
   - **Paso 2 (semántico):** si no hay coincidencia exacta, calcula `embedQuery(questionNormalized)` fuera de cualquier transacción con `Xenova/multilingual-e5-small` (prefijo `"query:"`, vector normalizado de 384 dimensiones) y consulta los 5 vecinos más cercanos con `ORDER BY embedding <=> $1 LIMIT 5` filtrando `prompt_version` vigente y `last_used_at >= cutoff`.
   - Evalúa la similitud (`1 - cosineDistance`) contra el umbral calibrado y exige además pasar la guardia determinista de modificadores críticos (`hasCompatibleModifiers`) y la validación con `assistantPlanSchema.safeParse(spec)`.

3. **Calibración empírica con pares opuestos (`assistant-plan-cache.rules.ts`):**
   - `Xenova/multilingual-e5-small` suele asignar similitud coseno alta (> 0,93) a pares antónimos cortos como `"café barato"` vs `"café caro"` o `"con TACC"` vs `"sin TACC"`.
   - Por eso combinamos dos barreras:
     1. **Umbral coseno calibrado empíricamente** contra una batería de pares equivalentes y pares opuestos con el modelo local real (`0` falsos positivos en opuestos).
     2. **Guardia determinista de polaridad y modificadores críticos** sobre las preguntas normalizadas: verifica negaciones (`sin`, `no`, `nada`), antónimos de precio/orden (`barato`/`economico` vs `caro`, `mejor` vs `peor`, `mas barato` vs `mas caro`), montos/números (`$10.000` vs `$5.000`) y modificadores de momento/cercanía (`ahora`, `hoy`, `mañana`, `cerca`). Si difieren, nunca comparten plan aunque el coseno supere el umbral.

4. **Elegibilidad y privacidad (`RN-30`, `RN-42`):**
   - **Cuándo se lee y escribe:** únicamente en preguntas independientes sin historial ni contexto (`!contextBlock` y `history.length === 0`), sin memorias aplicadas (`!hasMemoriesApplied`), sin respuesta a repregunta ni refinamiento (`clarificationAnswer` / `refine` ausentes) y que pasen `containsPersonalData` (defensa en profundidad sobre la pregunta ya anonimizada en `assistant.service.ts` y sobre `plan.query`/`plan.merchantName`).
   - **Al guardar y leer:** tampoco se reutilizan ni guardan planes con `clarification` ni `out_of_scope`.
   - **Filtros dinámicos:** las expresiones de momento y lugar (`"ahora"`, `"cerca"`) se guardan como filtros abstractos (`filters.openNow`, `filters.at`, `near`), nunca como coordenadas ni timestamps resueltos; al reutilizar el plan, las herramientas ejecutan contra los datos actuales de PostgreSQL (`RN-30`).

5. **Limpieza sin cron (`D11`):**
   - Sin tareas programadas: en cada escritura, `assistant-plan-cache.service.ts` abre una transacción sobre el repositorio (`repository.transaction`) y en el mismo paso hace `upsert` (`ON CONFLICT (question_normalized) DO UPDATE`), `deleteObsolete` (`prompt_version <> currentPromptVersion OR last_used_at < cutoff`, TTL de 30 días) y `pruneToMaxEntries` (conserva las `1000` entradas más recientes/usadas con `ORDER BY last_used_at DESC, hits DESC, id ASC` y borra el resto).

6. **Observabilidad y medición en eval:**
   - `AssistantLoopResult` y `AssistantServiceResult.metrics` exponen `planCacheStatus` (`exact` | `semantic` | `miss` | `bypass`), registrado en los logs `assistant.responded`, `assistant.no_results` y `assistant.clarified` sin texto libre (`RN-42`). Ante error del caché en `lookup`, el servicio devuelve `status: 'error'` para planificar con el LLM sin intentar `store` en el mismo request, y ambas operaciones están acotadas por `raceWithAssistantDeadline`.
   - La calibración reproducible corre con `npm run eval:plan-cache -w apps/api` (`vitest.eval-plan-cache.config.ts`). La medición de ahorro real de tokens sobre `eval:coverage` con proveedor externo queda diferida hasta integrar `#331` (cuando el esquema definitivo `assistantQuerySpec` esté conectado); en este PR el ahorro en la llamada de planificación se verifica determinísticamente en `assistant-loop.service.test.ts`.

7. **Numeración de regla (`RN-45`):**
   - El ticket `#326` mencionaba `RN-44`, pero `#324` ya registró `RN-44` para la cadena de proveedores (y reservó `RN-43` para memoria `#327`). Por eso el caché de planes queda documentado como **`RN-45`** en `docs/business_rules.md`.

## Fases

1. **Esquema, migración y documentación base (`apps/api/src/db/`, `docs/`) (hecha).**
   - Tabla `assistant_plan_cache` en `apps/api/src/db/schema/misc.ts`, regla `RN-45` en `docs/business_rules.md` y diccionario en `docs/data_model.md`.
   - Migración `apps/api/drizzle/0012_assistant_plan_cache.sql` generada y verificada con `npm run db:check`.

2. **Reglas puras, normalización y calibración (`apps/api/src/modules/assistant/`, `apps/api/test/eval/`) (hecha).**
   - `assistant-plan-cache.rules.ts`: `PLAN_CACHE_PROMPT_VERSION`, `normalizePlanCacheQuestion`, `parseCachedPlan`, `isPlanCacheReadEligible` / `isPlanCacheWriteEligible`, `hasCompatibleCacheModifiers`, `selectSemanticCacheHit`, `PLAN_CACHE_SIMILARITY_THRESHOLD` (`0.935`), `PLAN_CACHE_MAX_ENTRIES` (`1000`) y `PLAN_CACHE_TTL_DAYS` (`30`).
   - Tests unitarios en `assistant-plan-cache.rules.test.ts` y calibración empírica con `Xenova/multilingual-e5-small` en `apps/api/test/eval/plan-cache-calibration.eval.ts` (`npm run eval:plan-cache -w apps/api`).

3. **Repositorio pgvector y servicio de caché (`apps/api/src/modules/assistant/`) (hecha).**
   - `assistant-plan-cache.repository.ts`: `findExact`, `findNearest` (`ORDER BY embedding <=> $1 LIMIT 5`), `recordHit`, `transaction`, `upsert`, `deleteObsolete` y `pruneToMaxEntries`.
   - `assistant-plan-cache.service.ts`: búsqueda en dos pasos, reuso del embedding al guardar, coordinación transaccional de escritura y poda, y degradación segura ante fallos (`assistant.plan_cache_failed` en `warn`, `status: 'error'` en lectura).
   - Tests unitarios en `assistant-plan-cache.service.test.ts` e integración con Testcontainers en `apps/api/test/integration/assistant-plan-cache.test.ts`.

4. **Integración en el bucle, métricas y verificación (`apps/api/src/`) (hecha).**
   - Cableado de `planCache` en `assistant-loop.service.ts` (acotado por `raceWithAssistantDeadline`), `assistant.service.ts`, `assistant.controller.ts` y `server.ts`.
   - Tests del bucle, servicio y controlador cubriendo hit exacto, hit semántico, error de caché, bypass, evaluación dinámica de `near` y `openNow`, ahorro de tokens y `planCacheStatus` en métricas/logs.

## Resultados medidos

- **Calibración empírica (`npm run eval:plan-cache -w apps/api` con `Xenova/multilingual-e5-small`, `PLAN_CACHE_SIMILARITY_THRESHOLD = 0.935`):**
  - Pares opuestos (`0.8986`..`0.9807`): **`0/18` aceptados** (los de similitud `>= 0.935`, incluidos `abierto ahora <> cerrado ahora`, `café por la mañana <> café mañana`, `menos de 10 lucas <> menos de 10 gamba`, `café con azúcar <> café sin azúcar` y `pizzería con débito <> pizzería con crédito`, fueron bloqueados por `modifier_guard`).
  - Pares de temas distintos con los mismos modificadores: **`0/4` aceptados** (`0.8367`..`0.9259`).
  - Pares equivalentes: **`6/12` aceptados** por vía semántica (`0.9396` a `0.9683`), además de los aciertos exactos sin llamada al embedder.
- **Ahorro de tokens simulado en el bucle (`assistant-loop.service.test.ts`):**
  - En consultas independientes con hit exacto o semántico se saltea la llamada de planificación al LLM (`1` llamada al modelo en lugar de `2`), ahorrando el **100 %** de los tokens de la fase de planificación (en el fixture del test, de `160`/`80` tokens de prompt/completion a `80`/`40`). La medición con proveedor real en `eval:coverage` queda diferida hasta integrar `#331`.
