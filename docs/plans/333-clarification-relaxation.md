# Plan #333: ambigüedad, repreguntas en lenguaje natural y relajación de restricciones (19.9)

Ticket `#333` (sub-issue de `#320`, Spec 19). Rama `feat/333-repreguntas-relajacion` desde `develop` (`a4da1d1`, ya trae `#331` y `#332`), en el worktree `C:/Users/Facundo/dev/feat-333-repreguntas-relajacion`. PR hacia `develop` con `Closes #333` y `Refs: RN-30, RN-31, RN-40, RN-42`.

## Punto de partida

- **Ambigüedad detectada pero sin uso.** `AssistantQuerySpec.ambiguity` ya llega tipada (`entity_multiple`, `entity_weak`, `vague_request`, `conflicting_constraints`, `dubious_price_unit`, `near_without_location`, `missing_context`). La completan el modelo, `normalizeQuerySpec` (unidad dudosa) y `linkEntities` (candidatos de `pg_trgm`). Pero el bucle solo repregunta si el modelo manda `clarification`, y para eso usa las 5 dimensiones cerradas de `#278`.
- **Cercanía sin ubicación.** Hoy termina en la abstención fija "Necesito tu ubicación para buscar cerca tuyo".
- **Sin resultados.** Con 0 resultados, el bucle le da al modelo más rondas para que reformule (`needsQuerySpecRefinement`). Nada impide que el modelo saque una restricción en silencio y que la respuesta parezca cumplirla.
- **"Lo que entendí" ya existe en parte.** El servidor manda `criteria` (códigos cerrados que arma `planCriteria`) y la web arma la frase "Busqué…" con `formatCriteria`.

## Decisiones

1. **"Lo que entendí" con criterios ampliados (sin frases del servidor).** Se mantiene la convención de RN-30: el servidor manda códigos y la web arma el texto. La línea "sale de la especificación validada" porque `criteria` la arma `planCriteria` desde la especificación ya normalizada, y nunca del texto del modelo. Se amplía `assistantSearchCriteriaSchema` con:
   - `place`: `{ slug, name }`, con el nombre tomado de `places`, que es dato del catálogo;
   - `excludeDietaryTags` y `excludeTypes`.

   Con eso la frase cubre "en la Costanera" y "que no sea comida rápida". `query`, `category` y `terms` libres siguen sin viajar.

2. **Repregunta libre, escrita solo en la comprensión.**
   - `querySpecClarificationSchema` suma `question?` (texto crudo del modelo). El modelo la escribe en la misma llamada de comprensión, que solo ve la pregunta anonimizada y el contexto de la pestaña, nunca reseñas. Hay que verificar en la fase 2 que `assistant-context.service.ts` no meta texto de reseñas.
   - El servidor la valida con una función pura, `validateClarificationQuestion`, en `assistant-clarification.rules.ts`:
     - recorta espacios y exige de 8 a 160 caracteres;
     - rechaza URLs, `@`, `<`, `>`, caracteres de control y saltos de línea;
     - pasa `redact()` con las excepciones del catálogo y la rechaza si hay **cualquier** hallazgo (RN-42);
     - filtro de salida: rechaza palabras que delatan el prompt o una inyección (`prompt`, `instrucciones`, `sistema`, `ignorá`…) y exige que termine en `?`.
   - Si falla cualquier chequeo, el evento sale sin `question` y la web usa la pregunta cerrada actual.
   - Ni la pregunta libre ni las opciones se guardan: `assistant_queries` sigue guardando `clarification:<dimensión>`. En los logs va solo `{ ambiguityType, dimension, questionAccepted }`, sin texto.

3. **El servidor confirma la ambigüedad.** El modelo propone y el servidor decide si la ambigüedad bloquea. Si no la puede confirmar, la ignora y responde con "lo que entendí". Esto es lo que mueve la precisión de las repreguntas. `confirmBlockingAmbiguity(spec, { hasLocation, hasHistory })` devuelve a lo sumo una ambigüedad, en este orden de prioridad:

   | Tipo | Se confirma si | Chips |
   |---|---|---|
   | `entity_multiple` / `entity_weak` | La vinculación del servidor devolvió de 2 a 4 candidatos (`options` con `entityId`) | `entity`: nombre e id de cada candidato, sacados de la base |
   | `dubious_price_unit` | `normalizeQuerySpec` marcó el monto fuera del rango del catálogo | `price_amount`: el monto literal y el ×1000 (por ejemplo, $10 o $10.000), con el campo afectado |
   | `near_without_location` | `hard.near` sin `placeSlug` y sin ubicación en el pedido | `place`: hasta 3 lugares de `places`, más el chip "Usar mi ubicación", que arma la web |
   | `conflicting_constraints` | Choque verificable: `cheap` con `expensive`, `minPriceCents > maxPriceCents`, la misma etiqueta o tipo en `hard` y en `exclude`, o `priceRanges` contra la preferencia | `sort` (`price_asc` / `score`) o `price_range` |
   | `missing_context` | Pregunta de continuación ("y más barato") sin `history` | `type` |
   | `vague_request` | La especificación no tiene `keywords`, `semantic` útil, `entities`, `hard` ni `exclude` | La dimensión que pidió el modelo, si es válida; si no, `type` |

   Con `allowClarification = false` (ya hubo 2 repreguntas seguidas, RN-31), la vuelta resuelve con la interpretación razonable:
   - entidad: el mejor candidato solo si pasa `ENTITY_STRONG_THRESHOLD`; si no, búsqueda por texto;
   - precio: el ×1000, si cae en el rango del catálogo;
   - cercanía sin ubicación: la abstención de ubicación actual;
   - el resto: búsqueda con lo que haya.

4. **Dimensiones nuevas de repregunta: `entity`, `price_amount` y `place`.**
   - **Datos del evento (`assistantClarificationDataSchema`):**
     - `entity`: `options: [{ value: uuid, label }]`, con `label` igual al nombre del comercio, plato o categoría en la base;
     - `price_amount`: `options: [cents]` y `field: 'maxPriceCents' | 'minPriceCents' | 'maxSpendPerPersonCents'`;
     - `place`: `options: [{ value: placeSlug, label }]`;
     - todas las dimensiones suman `question?: string` (máximo 160).
   - **Respuesta (`assistantClarificationAnswerSchema`):** `{ dimension: 'entity', value: uuid }`, `{ dimension: 'price_amount', value: int }` y `{ dimension: 'place', value: placeSlug }`.
   - **RN-30:** al recibir la respuesta, el servidor vuelve a planificar la pregunta original y revalida el valor elegido:
     - el uuid tiene que estar entre los candidatos que la vinculación vuelve a encontrar para esa entidad;
     - el slug tiene que existir en `places`;
     - el monto tiene que estar dentro del rango del catálogo.

     Si no pasa, el valor se ignora y se responde sin ese filtro. Esto se aplica en `applyQuerySpecPatch`.
   - **"Usar mi ubicación":** la web pide permiso y reenvía con `refine: 'near'` y `location`, que ya existe en el contrato, así que no cambia el esquema.
   - **Compatibilidad:** la web actual valida cada evento con `assistantStreamEventSchema` y descarta lo que no reconoce. Por eso se despliega **primero `apps/web` (Vercel) y después `apps/api` (Render)**, como en `#332`. `question` es opcional y la web vieja lo ignora una vez actualizado el paquete compartido.

5. **Relajación determinista del servidor, sin el modelo.**
   - Vive en `assistant-relaxation.rules.ts`, una función pura con su test. El orden es fijo por destino y va de la restricción menos importante a la más importante:
     - `dish`: `paymentMethods` → `services` → `minScore` → `openNow`/`at` → `maxDistanceMeters`/`near`/`placeSlug` → `priceRanges` → `minPriceCents`/`maxPriceCents` → `types` → `categories`;
     - `merchant`: `paymentMethods` → `services` → `maxWaitTime` → `minAspectScore` → `minScore` → `occasion`/`mealTime`/`serviceMode` → `isNew`/`hasReward` → `openNow`/`at` → `maxDistanceMeters`/`near`/`placeSlug` → `maxSpendPerPersonCents`/`priceRanges` → `types`;
     - `reward`: `types`;
     - `review_insight`, `merchant_info` y `compare`: sin relajación.
   - **Nunca se relajan:** `dietaryTags` (dieta y salud), las exclusiones (`exclude.*`, que el cliente pidió explícitamente) ni los comercios o platos nombrados (la zona sí puede relajarse).
   - **Cómo corre.** Si la primera búsqueda que siembra el servidor trae 0 resultados (y no falló), el servidor saca de a una las restricciones presentes en ese orden, de forma acumulativa, y repite la llamada. Hace como máximo **3 intentos** y cada uno cuenta como ronda y como llamada a herramienta (`MAX_TOOL_ROUNDS = 5` y `MAX_TOOL_CALLS = 8` no cambian, RN-31).
     - Con resultados, se saltean las rondas del modelo y el resultado lleva `relaxed: RelaxedConstraint[]`.
     - Sin resultados ni relajando, hay abstención (RN-30) y el modelo no recibe rondas para reformular en silencio. Si no hay nada para relajar, se conserva el comportamiento de #276 (el modelo puede afinar con las rondas que quedan): abstenerse ahí sería perder recall sin poder medirlo; queda como riesgo a revisar con la corrida real del eval.
     - Las rondas del modelo siguen solo para `merchant_info`, `compare` y los fallos de herramienta.
   - **Nunca se presenta como si cumpliera.** `criteria` se arma con la especificación ya relajada y `reply.data.relaxed` lista los códigos que se sacaron (enum cerrado `relaxedConstraintSchema`: `open_now`, `price`, `distance`, `place`, `score`, `services`, `payment_methods`, `type`, `category`, `wait_time`, `aspect_score`, `occasion`, `meal_time`, `service_mode`, `reward`, `new`). Además:
     - el mensaje fijo cambia a "No encontré todo lo que pediste. Esto es lo más cercano.";
     - los `highlights` se validan contra la especificación relajada, así que `open_now` no aparece en una tarjeta cerrada.
   - **"Estos abren a las 20".** Se suma `signals.opensAt: { day: 'today' | 'tomorrow', time: 'HH:mm' }`, que es la próxima apertura calculada en `merchants-hours.rules.ts` (`nextOpening`, pura, RN-40, con `BUSINESS_TZ`). La llenan `merchants-assistant.service.ts` y la ruta de comercios de `menu-assistant` solo cuando el comercio está cerrado. La web la muestra en la línea de relajación y en la tarjeta ("Abre hoy a las 20:00"). No hay migración.

6. **Caché de planes (`#326`).** El prompt de comprensión cambia, así que hay que confirmar que `PLAN_CACHE_PROMPT_VERSION` incluye el hash del prompt y que las entradas viejas se invalidan solas. La relajación y la respuesta a una repregunta no se cachean: con un parche ya hay bypass, y la relajación corre después del caché, sobre la búsqueda en vivo.

7. **Eval de cobertura (`#330`).** El conjunto suma, desde el seed:
   - preguntas ambiguas, al menos 3 por cada uno de los 6 tipos del ticket;
   - preguntas claras parecidas, donde lo esperado es no repreguntar;
   - casos de relajación, con el código relajado esperado y el oráculo verificando que los resultados cumplen las restricciones que quedan.

   `score.ts` suma `relaxationOk` y desglosa la precisión y el recall de las repreguntas por tipo. La comparación es contra `docs/eval/assistant-baseline.md`.

## Fases

Cada fase termina con la verificación acotada de `AGENTS.md` (`lint:changed`, `typecheck -w` del workspace tocado y los tests puntuales) y se detiene para revisión.

1. **Contratos compartidos (`packages/shared`) (hecha).**
   - `assistant.ts`: dimensiones `entity`, `price_amount` y `place` en la respuesta y en los datos de la repregunta; `question?` (máximo 160) en los datos; `relaxed?` y `relaxedConstraintSchema` en `reply`; `place`, `excludeDietaryTags` y `excludeTypes` en `assistantSearchCriteriaSchema`; `opensAt` en `assistantRecommendationSignalsSchema`.
   - `query-spec.ts`: `question?` en `querySpecClarificationSchema` y la referencia a las dimensiones nuevas (el modelo no puede emitir `entity`, porque esas opciones las arma el servidor).
   - Tests en `assistant.test.ts` y `query-spec.test.ts`, más `npm run build -w @cartio/shared`.

2. **Confirmación de la ambigüedad y repregunta libre (`apps/api/src/modules/assistant/`) (hecha).**
   - Nuevo `assistant-clarification.rules.ts` con `confirmBlockingAmbiguity`, `buildClarificationFromAmbiguity` y `validateClarificationQuestion`, y su test (tipos, prioridad, la interpretación razonable con `allowClarification = false` y cada rechazo del filtro).
   - Prompt de comprensión: cuándo marcar cada tipo, `clarification.question` y ejemplos de una ambigua y de una clara.
   - `assistant-loop.service.ts`: reemplaza la compuerta de `usableQuerySpecClarification` por la confirmación del servidor; la cercanía sin ubicación pasa a repreguntar con lugares cuando se permite.
   - `applyQuerySpecPatch` con las dimensiones nuevas y su revalidación. Si hace falta, se suma `assistant-entity-linking.repository.ts` para verificar un id, y se le avisa al usuario antes de tocar la capa de repositorio.
   - `assistant-response.service.ts` y `assistant.service.ts`: el evento lleva `question` validada; la cuota guarda solo la dimensión.
   - Unitarios de `assistant-loop.service`, `assistant-response.service`, `assistant-query-understanding.rules` y `assistant.service`.

3. **Relajación y próxima apertura (`apps/api`) (hecha).**
   - Nuevo `assistant-relaxation.rules.ts` (orden por destino, lo que nunca se relaja y la traducción a `relaxedConstraintSchema`) con su test.
   - `assistant-loop.service.ts`: los intentos de relajación después de la búsqueda sembrada y la abstención si ni así hay resultados. `result.relaxed` y la especificación relajada en `result.plan`.
   - `assistant-response.service.ts` y `assistant-explanation.rules.ts`: el mensaje fijo de relajación, `relaxed`, los criterios de la especificación relajada y `place` y exclusiones en `planCriteria`.
   - `merchants-hours.rules.ts` (`nextOpening` con su test, incluidas las franjas que cruzan la medianoche), `merchants-assistant.service.ts` y `menu-assistant.service.ts` (`opensAt` en las señales).
   - Unitarios afectados.

4. **Web (`apps/web`) (hecha).**
   - `assistant-clarification.ts`: muestra `question` si llega; las etiquetas de `entity` y `place` salen de `label`, y las de `price_amount` de `formatPriceArs`; preguntas cerradas para las dimensiones nuevas.
   - `assistant-conversation.tsx` y `assistant-provider.tsx`: chips nuevos, el chip "Usar mi ubicación" (pide permiso y reenvía con `refine: 'near'`) y la línea de relajación ("No encontré abiertos ahora. Estos abren hoy a las 20:00"), sobre `relaxed` y `opensAt`.
   - `assistant-explanation.ts`: `place` y exclusiones en `formatCriteria`, y "Abre hoy a las…" en la tarjeta.
   - `npm run test:web:changed`, más tests de `assistant-clarification`, `assistant-explanation` y `assistant-panel`.

5. **Eval de cobertura (hecha).**
   - Preguntas ambiguas y claras por tipo, y casos de relajación, en `apps/api/test/eval/assistant-coverage/questions/`.
   - Oráculo y `score.ts` con `relaxationOk` y el desglose por tipo, más sus tests (`score.test.ts`, `oracle.test.ts` y `subset.test.ts`, para que el subconjunto estratificado incluya relajación).
   - La corrida real (`EVAL_SUBSET=smoke`, con `LLM_API_KEY`) contra la línea de base queda para hacerla a mano antes del merge si no hay clave en el entorno. La diferencia va al PR.

6. **Documentación y cierre (hecha, falta `/evaluate`).**
   - `docs/business_rules.md`: RN-30 (repregunta libre validada, confirmación del servidor y relajación explícita) y RN-31 (dimensiones nuevas, la pregunta libre no se guarda y la relajación cuenta dentro de los topes de rondas y llamadas).
   - `docs/screens.md`, en HU-11: repregunta libre, chips nuevos, "Usar mi ubicación", "lo que entendí" con lugar y exclusiones, y relajación con "abre a las".
   - `GLOSSARY.md`, si falta "Relajación de restricciones"; `docs/sad.md` (paso 6 y 7 del flujo); `CHANGELOG.md`.
   - Verificación antes del PR: `lint:changed`, `typecheck` y tests de los módulos tocados en `@cartio/shared`, `apps/api` y `apps/web`, más `build -w @cartio/shared`. No hay `db:check` porque no hay migración. Después corre `/evaluate`.
   - Anotar en el PR el orden de despliegue: primero web, después API.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Repreguntar de más | Solo bloquea lo que el servidor confirma; el eval mide precisión y recall por tipo |
| La pregunta libre filtra un dato personal o texto inyectado | Se genera sin reseñas, pasa por `redact()` sin hallazgos, por el filtro de salida y por el tope de 160; si falla, se usa la pregunta cerrada |
| La relajación devuelve algo que parece cumplir | `relaxed`, los criterios de la especificación relajada, el mensaje fijo y los motivos validados contra ella |
| La relajación gasta cuota | Hasta 3 intentos sin llamadas al modelo, dentro de los topes de RN-31 |
| La web vieja descarta eventos nuevos | Desplegar primero la web |
| `opensAt` mal calculado en franjas que cruzan la medianoche | Función pura con tests de borde (RN-40) |
