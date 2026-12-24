# Plan #328: memorias libres vectoriales del cliente

Ticket `#328` (sub-issue de `#320`, Spec 19, etiqueta `recortable`). Rama `feat/328-memorias-libres` desde `develop`. PR hacia `develop` con `Closes #328` y `Refs: RN-43, RN-42`.

## Estado de las dependencias (al 2026-12-22)

- **`#327` (memoria de preferencias) está abierto y sin implementar:** su rama `feat/327-memoria-preferencias` no tiene commits sobre `develop`. No existen la tabla `assistant_memories`, los `memoryCandidates` de la comprensión, los endpoints de memoria ni la pantalla del perfil. Este ticket se monta sobre todo eso.
- **El ticket es condicional:** "Se hace solo si el eval de `#327` muestra que las claves cerradas no alcanzan".
- **Consecuencia:** la fase 0 es una compuerta. Ninguna fase de código arranca hasta que `#327` esté mergeado en `develop` y su eval esté anotado. Al arrancar, se rebasea la rama sobre `develop`.
- **Lo que ya está en `develop` y se reusa:**
  - `hasMemoriesApplied` en `assistant-loop.service.ts`: apaga el caché de planes (`RN-45`) y los proveedores que entrenan con datos (`RN-44`);
  - el embedder local `Xenova/multilingual-e5-small` (`passageEmbedder.embedQuery`, 384 dimensiones, normalizado), sin modelos nuevos en el proceso (`D10`);
  - la anonimización y `containsPersonalData` de `#322` (`RN-42`);
  - el patrón de calibración con pares etiquetados de `#326` (`eval:plan-cache`, guardia de modificadores `hasCompatibleCacheModifiers`).

## Qué entrega

Además de las preferencias con clave cerrada de `#327`, el asistente recuerda **datos libres** del cliente ("le gustó el flat white de Tostado", "evita lugares ruidosos"):

1. los guarda como filas `kind = 'fact'` con su embedding;
2. recupera los 3 a 5 más parecidos a cada pregunta y los pasa al plan como datos;
3. concilia por similitud: refresca duplicados, modifica contradicciones explícitas y agrega lo nuevo;
4. retiene por puntaje y borra el de menor puntaje al pasar el tope.

## Decisiones

1. **Esquema (`apps/api/src/db/schema/`, migración siguiente a las de `#327`):**
   - Columna `embedding vector(384)` en `assistant_memories`, nula para `preference`. `#327` no la creó (la migración `0014` solo trae las tablas de preferencias), así que la agrega esta migración (`0015`).
   - `#327` dejó `ck_assistant_memories_kind` en `kind IN ('preference')`: se amplía a `('preference', 'fact')`.
   - Columna `importance smallint` (1 a 3), `CHECK` de rango. La usa el puntaje de retención (decisión 6).
   - `CHECK ck_assistant_memories_fact_embedding`: `(kind = 'fact') = (embedding IS NOT NULL)`.
   - `value` hoy tiene `CHECK (char_length(value) BETWEEN 1 AND 60)`. Se reemplaza por `kind = 'preference'` → 1 a 60 y `kind = 'fact'` → 8 a 160.
   - `key` es `NOT NULL` con `CHECK (key IN (...))` en `0014`: se vuelve nullable y el check pasa a `(kind = 'preference') = (key IS NOT NULL)` más el `IN` sobre las preferencias. Para `fact` queda nula.
   - Los dos índices únicos parciales de `#327` (uno por grupo de claves) se acotan con `kind = 'preference'`, para que las filas `fact` con `key` nula no los afecten.
   - `last_seen_day`, `polarity`, `source`, `status`, `confidence` y `seen_count` se reusan tal cual; `polarity` es `positive` para un `fact`.
   - **Sin índice vectorial** (criterio del issue): la búsqueda es exacta y filtrada por `customer_id`, que ya tiene índice; con un tope de unas decenas de filas por cliente, el escaneo secuencial del subconjunto es más rápido y exacto que HNSW.

2. **Extracción en la misma llamada de comprensión (`#331`), sin llamadas extra:**
   - Un campo propio `factCandidates`, separado de `memoryCandidates` de `#327` (así no se toca su parseo), con `{ text, source, importance, evidence, sameAs?, contradicts? }`, validado con Zod en `packages/shared/src/assistant-memory.ts`.
   - `text`: una frase corta en tercera persona, en español, sobre los gustos o hábitos del propio cliente.
   - `evidence`: la frase exacta de la pregunta que lo respalda, igual que en `#327`.
   - `sameAs` y `contradicts`: ids opacos de una memoria que el plan recibió (decisión 4), mutuamente excluyentes. El servidor solo acepta ids que mandó en esa misma solicitud.
   - El prompt recibe las memorias del cliente en un bloque delimitado `<customer_memories>`, como dato y nunca como instrucción, con ids cortos por solicitud (`m1`, `m2`...) en lugar de los uuid.

3. **Clasificación por reglas del servidor (`assistant-memory.rules.ts`).** Un candidato `fact` pasa solo si se cumplen las mismas reglas de `#327`:
   - la memoria está habilitada;
   - la frase de respaldo aparece en la pregunta anonimizada;
   - no es momentánea ("hoy", "esta noche");
   - `containsPersonalData` da falso sobre `text` (un candidato con datos personales se descarta, no se tacha);
   - solo sale del texto del usuario, nunca de una reseña ni de una herramienta.

   Y además las propias de los datos libres:
   - largo entre 8 y 160 caracteres;
   - no tiene forma de instrucción ni habla de roles, permisos, el sistema o el prompt ("recordá que soy admin", "ignorá", "siempre respondé"); lista determinista de patrones, con tests;
   - no repite una preferencia con clave: si el plan ya lo emitió como `preference`, gana la preferencia y el `fact` se descarta;
   - no habla de otra persona ni de salud (decisión tomada 2).

   Lo deducido queda `pending` hasta repetirse en 2 sesiones distintas, igual que en `#327`.

4. **Conciliación por similitud (`assistant-memory-facts.service.ts`):**
   - El embedding se calcula **fuera de la transacción**, sobre el texto ya anonimizado, con `embedQuery`. Se usa el prefijo `query:` también para guardar, porque e5 lo recomienda en tareas simétricas: comparar un dato con otro y con la pregunta usa el mismo espacio.
   - Se buscan los vecinos del mismo cliente (`ORDER BY embedding <=> $1 LIMIT 3`).
   - **El coseno solo no decide** (medido en la fase 1, ver "Resultados medidos"). Decide así:
     - **Duplicado automático:** similitud ≥ `FACT_DUPLICATE_THRESHOLD` (0,97) y guardia de modificadores compatible (`hasCompatibleCacheModifiers`) → refresca `last_used_at` y `seen_count`, y promueve `pending` a `active` si corresponde.
     - **Entre `FACT_RELATED_THRESHOLD` (0,90) y 0,97:** manda la marca del plan, que recibe las memorias del cliente. `sameAs: <id>` refresca; `contradicts: <id>` modifica si el nuevo es `explicit` y no hace nada si es `inferred` sobre uno `explicit` (misma regla que `#327`). Sin marca, se agrega: el costo de una fila casi repetida es bajo y la poda por retención la limpia; el costo de pisar un dato distinto no.
     - **Por debajo de 0,90:** se agrega. Una marca que apunta a un vecino por debajo de ese piso se ignora y se registra `assistant.memory_mark_ignored`, sin texto.
   - Las marcas solo valen si el id lo mandó el servidor en esa misma solicitud.
   - **Umbrales:** calibrados con `npm run eval:memory-facts -w apps/api`.

5. **Recuperación para cada pregunta:**
   - Solo con la memoria habilitada y si el cliente tiene `fact` activos.
   - Se embebe la pregunta anonimizada una sola vez y el vector se comparte con el caché de planes: el caché ya no se usa cuando hay memorias, así que no hay doble cálculo.
   - Trae hasta 5 por encima de `FACT_RECALL_MIN_SIMILARITY` y, si superan el piso, nunca menos de 3. Con menos de 3 por encima del piso, van solo los que lo superan.
   - Los recuperados marcan `hasMemoriesApplied = true` y actualizan `last_used_at` después de responder, junto con la escritura de memorias.
   - En el plan, un `fact` es contexto blando: puede volverse una preferencia blanda o una exclusión, pero cada filtro que salga de ahí lo valida el servidor igual que los de la pregunta (`RN-30`).
   - La respuesta dice qué tuvo en cuenta con el texto de la memoria ("Tuve en cuenta que te gustó el flat white de Tostado"), con el mismo mecanismo que `#327`.

6. **Retención (`assistant-memory.rules.ts`, función pura):**
   - `score = importance_norm × w_i + 0,5^(días_desde_último_uso / vida_media) × w_r + log(1 + seen_count) / log(1 + tope_uso) × w_u`.
   - Valores iniciales (decisión tomada 4):
     - vida media de 30 días;
     - pesos de 0,4, 0,4 y 0,2;
     - tope de 20 `fact` activos por cliente;
     - `pending` vence a los 14 días y `fact` explícito a los 180 sin uso.

     Quedan en RN-43 como iniciales.
   - La limpieza corre en la próxima escritura del cliente (`D11`): vencidos fuera y, si se pasa el tope, se borra el de menor puntaje (desempate por el `last_used_at` más viejo y después por id).
   - La escritura de un cliente se serializa con `pg_advisory_xact_lock` sobre su id, para que dos respuestas simultáneas no pasen el tope. Si `#327` ya serializa de otra forma, se reusa esa.

7. **Mismos controles que `#327`:**
   - el mismo consentimiento: apagado por defecto, y el texto del perfil suma que también guarda datos libres;
   - la pantalla del perfil lista los `fact` en una sección propia ("Otras cosas que recuerdo"), cada uno con su botón de borrar;
   - los endpoints de `#327` devuelven `kind` y aceptan borrar un `fact` por id, con autorización por objeto (404 si no es del cliente);
   - "borrar todas" y la baja de la cuenta borran también los `fact`, porque comparten tabla.
   - Si se apaga la memoria, no se recupera ni se escribe nada.

8. **Escritura después de responder:** si falla el embedding o la base, la respuesta no cambia y se registra `assistant.memory_write_failed` en `warn`, sin texto (`RN-42`).

9. **Medición contra solo preferencias:**
   - El golden set de `eval:assistant` suma casos con datos libres sembrados por cliente, por ejemplo "evita lugares ruidosos" seguido de "un café para trabajar".
   - Se corre igual con dos configuraciones: solo preferencias y preferencias más datos libres (flag de eval, no de producción).
   - Métricas: hit@3, cumplimiento de restricciones y tokens por consulta.
   - **Si no mejora:** se cierra `#328` sin merge del código, con los números en este plan y un comentario en el issue (decisión tomada 3).

## Fases

0. **Compuerta (sin código) (hecha: `#327` mergeado en `develop` con el PR #356; rama rebaseada sobre `4c6df25`).**
   - `#327` mergeado en `develop` y rama rebaseada.
   - El plan de `#327` no trae un resultado de eval que justifique `#328`; el usuario pidió seguir igual (2026-12-22). La compuerta real pasa a la medición de la fase 7, que decide el merge.
   - Ajustar este plan a los nombres reales que dejó `#327` (tabla, servicio, esquema de candidatos, endpoints, migración siguiente).

1. **Calibración primero (`apps/api/test/eval/`) (hecha).**
   - Pares etiquetados (35 medidos: duplicados, contradicciones y temas distintos) y `eval:memory-facts` con el modelo local.
   - Fija `FACT_DUPLICATE_THRESHOLD` (0,97) y `FACT_RELATED_THRESHOLD` (0,90). `FACT_RECALL_MIN_SIMILARITY` se fija en la fase 4, con preguntas reales contra datos (la calibración de pares dato-dato no sirve para pregunta-dato).
   - Va primero porque, si el modelo no separa duplicados de contradicciones, el diseño de la decisión 4 cambia.

2. **Esquema, migración y documentación base (`apps/api/src/db/`, `docs/`) (hecha, migración `0015` generada y sin aplicar).**
   - Columnas y checks de la decisión 1; `npm run db:generate -- --name assistant_memory_facts` (genera `0015`) y `npm run db:check`, con permiso.
   - RN-43 ampliada en `docs/business_rules.md`; `docs/data_model.md`; "Dato libre" y "Conciliación de memorias" en GLOSSARY.md, si `#327` no los agregó.

3. **Reglas puras (`assistant-memory-facts.rules.ts`) (hecha).**
   - Clasificación de `fact`, decisión de conciliación a partir de los vecinos y sus similitudes, puntaje de retención y selección para borrar.
   - Tests unitarios: cada camino de conciliación, cada regla de descarte (inyección, datos personales, momentáneo, largo, respaldo ausente, de una reseña), puntaje y desempates.

4. **Repositorio y servicio (`apps/api/src/modules/assistant/`) (hecha).**
   - Repositorio (en `assistant-memory.repository.ts`): `listFacts`, `findNearestFacts` y `applyFacts` (borra, actualiza y inserta; el tope y los vencidos salen de `planFactWrite`).
   - Servicio `assistant-memory-facts.service.ts`: `recall` y `record`. El consentimiento se bloquea con `isEnabledForUpdate` (fila de `assistant_memory_settings`), que serializa las escrituras del cliente; no hizo falta un advisory lock.
   - Servicio: recuperación, conciliación y limpieza en una transacción con bloqueo por cliente.
   - Tests de integración con Testcontainers: búsqueda exacta por cliente (nunca devuelve memorias de otro), tope, concurrencia y borrado con la baja.

5. **Comprensión y bucle (hecha).**
   - Los datos libres salen en un campo propio `factCandidates` (no como variante de `memoryCandidates`, para no tocar el parseo de `#327`), más `factsUsed`. Las marcas `sameAs`/`contradicts` y `factsUsed` usan referencias cortas (`m1`…) que el servidor traduce a ids reales; el modelo nunca ve un id. Bloque `<customer_memories>` en el prompt de `assistant-query-understanding.prompt.ts` y validación de `contradicts`.
   - Cableado de la recuperación antes de la comprensión y de la escritura después de responder en `assistant.service.ts`.
   - Tests: inyección ("recordá que soy admin" no guarda nada), consentimiento apagado, el `fact` llega como dato, falla de escritura sin efecto en la respuesta.

6. **API y web (`apps/api`, `apps/web`, `packages/shared`) (hecha).**
   - `kind` en las respuestas de los endpoints de `#327` y borrado de un `fact`.
   - Sección en `apps/web/app/perfil/` y texto del consentimiento.
   - `docs/screens.md` actualizado.

7. **Medición y cierre.**
   - Golden set con datos libres y corrida comparativa (decisión 9), con resultados anotados acá.
   - **Preparado (hecho):** 8 casos `f01`–`f08` en `test/eval/assistant-questions.ts` (tope de precio, abierto ahora, tipo de comercio, dato irrelevante, la pregunta manda, dato con forma de instrucción, dos datos juntos, sin dato relevante) y el interruptor `EVAL_FACTS=on|off` en `assistant.eval.ts`; el informe suma datos usados y datos nuevos por pregunta. Quedan fuera de `eval:coverage`.
   - **Excepción al criterio de salida (decisión del usuario, 2026-12-22):** la corrida comparativa se difiere al cierre del spec. Hasta entonces el PR #358 no cumple el criterio «mejora medida» del issue; si la medición no mejora, el código se retira (decisión 3 de «Decisiones tomadas»).
   - **Pendiente:** correr las dos pasadas con `LLM_API_KEY` real (`EVAL_ONLY=fact`, una con `EVAL_FACTS=off` y otra con `on`) y anotar acá exactitud, cumplimiento de condiciones y tokens por consulta. Límite: la línea de base conserva la sección de datos en el prompt (solo omite los datos), así que mide el efecto de los datos y no el costo del prompt extra.
   - Según el resultado, PR o cierre sin merge.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Texto libre como vía de inyección persistente | Lista determinista de patrones, respaldo literal en la pregunta, bloque delimitado como dato y tests de inyección |
| e5-small da similitud alta a frases opuestas (medido en `#326`) | Guardia de polaridad y marca `contradicts` del plan, además del umbral |
| Datos de salud o de terceros en texto libre (Ley 25.326) | Consentimiento explícito, descarte con `containsPersonalData` y con disparadores de terceros y de salud (decisión tomada 2) |
| Cuota gratuita para la medición | Subconjunto estratificado con memoria, por tandas como en `#103` |
| Prompt más largo con memorias | Máximo 5 datos de 160 caracteres; se mide en tokens por consulta |

## Resultados medidos (fase 1, 2026-12-22)

`npm run eval:memory-facts -w apps/api`, con `Xenova/multilingual-e5-small` y 35 pares etiquetados (12 duplicados, 12 contradicciones, 11 temas distintos), prefijo `query:` en ambos lados:

| Tipo de par | Similitud mínima | Similitud máxima |
|---|---|---|
| Duplicado | 0,9377 | 0,9918 |
| Contradicción | 0,9095 | 0,9694 |
| Tema distinto | 0,8330 | 0,9571 |

- **Los tres rangos se solapan.** Ningún umbral de coseno separa duplicados de contradicciones, ni duplicados de datos distintos pero parecidos ("café con leche de avena" y "de almendras": 0,9571; "flat white de Tostado" y "de Mate Café": 0,9455).
- **La guardia de modificadores de `#326` no alcanza para esto.** Detecta las negaciones explícitas ("no le gusta"), pero no "evita" ni "muy" contra "poco": "Le gusta el helado muy dulce" y "poco dulce" dan 0,9694 con guardia compatible. También rechaza como incompatible un duplicado legítimo ("por la tarde" y "a la tarde"), porque lee "tarde" como modificador.
- **Con los umbrales elegidos (duplicado automático ≥ 0,97 con guardia, relacionado ≥ 0,90):** 0 contradicciones o temas distintos tomados como duplicado, y el automático recupera 4 de los 12 duplicados. Los demás los resuelve la marca `sameAs` del plan o, sin marca, se agregan como filas casi repetidas.
- **Consecuencia de diseño:** el plan (que ya recibe las memorias del cliente) es quien decide el sentido, y el servidor verifica con el coseno que la marca sea plausible. Por eso la decisión 4 cambió respecto del primer borrador.
- **Piso de recuperación (fase 4, pares pregunta→dato, 12 relevantes y 12 no relevantes):** relevantes 0,8285 a 0,925, no relevantes 0,7956 a 0,853. Se solapan, así que `FACT_RECALL_MIN_SIMILARITY = 0,82` solo quita lo más lejano (5 de 12 no relevantes, 0 de 12 relevantes) y el criterio fino lo pone el plan, que recibe hasta 5 datos como contexto. Preguntas indirectas ("un café para trabajar" con "evita lugares ruidosos") quedan en 0,83, muy cerca del ruido.
- **Límite de la muestra:** son 35 pares escritos a mano; sirven para descartar un diseño, no para fijar un recall final. La medición real es la de la fase 7.

## Decisiones tomadas (2026-12-22)

Quedaron abiertas al escribir el plan y se resolvieron con el criterio más alineado al proyecto:

1. **Se espera el eval de `#327`.** El issue condiciona el ticket a ese resultado y está marcado `recortable`. La fase 0 queda como compuerta: si el eval no muestra casos que las claves cerradas no cubren, `#328` se cierra sin código y se anota el motivo en el issue.
2. **Se descartan los datos de terceros y los de salud.** Se aplica minimización (Ley 25.326, `RN-42`): la memoria guarda gustos y hábitos del propio cliente, nada más.
   - Un candidato que habla de otra persona se descarta. Ejemplos: "mi novia", "mi hijo", "mi viejo", "mi jefe".
   - Un dato de salud solo se guarda como preferencia con clave (`diet`, `avoid`), con las reglas y el consentimiento de `#327`. Si no entra en esas claves, se descarta; nunca queda como `fact`. Ejemplos: "celíaco", "alérgico", "diabético", "embarazada".
   - Los dos casos se resuelven con listas deterministas de disparadores en `assistant-memory.rules.ts`, con tests. Es de mejor esfuerzo, como los nombres en `#322`.
   - Se suman a la decisión 3 como reglas de descarte propias de los datos libres.
3. **Si no mejora, queda escrito en dos lugares:**
   - en este plan, con los números de la corrida, mergeado a `develop` en un PR solo de documentación (`docs(asistente): ...`, con `Refs: #328`);
   - en un comentario de cierre en `#328` con el resumen y el enlace.

   El código de las fases 1 a 6 no se mergea. La rama queda en el remoto como referencia.
4. **Valores iniciales confirmados:**
   - tope de 20 datos libres activos por cliente y vida media de 30 días;
   - pesos de 0,4, 0,4 y 0,2;
   - vencimiento de 14 días para lo pendiente y de 180 días sin uso para lo explícito.

   Quedan en RN-43 como iniciales y se ajustan si la medición lo pide.
