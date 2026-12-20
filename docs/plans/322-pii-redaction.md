# Plan #322: anonimización de reseñas, respuestas, preguntas y logs

Ticket #322 (19.2 del spec #320). Rama `feat/322-anonimizacion-resenas`. PR hacia `develop` con `Closes #322`. Plan general: `docs/plans/2026-12-20_ai-agent.md` (sección "Anonimización"). Reglas: RN-42 (nueva) y RN-30. Marco legal: Ley 25.326 de Protección de los Datos Personales (minimización y finalidad).

## Por qué

Una reseña, una respuesta del dueño o una pregunta al asistente pueden traer un teléfono, un mail, un DNI o un nombre. Hoy ese texto llega entero a la ficha pública, al listado del dueño, a las herramientas del asistente, a Groq, a los embeddings y a los logs. Algunos planes gratuitos de proveedores entrenan con lo que reciben (ver `docs/plans/321-ai-sdk-spike.md`), así que esto va antes de sumar proveedores (#324).

## Qué hay hoy (revisado en el código)

| Dato | Dónde se guarda | Quién lo lee hoy |
|---|---|---|
| Título y cuerpo de la reseña | `reviews.title`, `reviews.body` | API pública, listado privado del dueño (HU-18), herramientas del asistente, moderación, embeddings |
| `search_tsv` de la reseña | columna generada desde `title` y `body` | búsqueda por palabras |
| Comentario por plato y nombre libre del plato | `review_menu_items.comment`, `review_menu_items.custom_name` | ficha, asistente, embedding del plato reseñado |
| Respuesta del dueño | `review_replies.body` | API pública |
| **Autor de la reseña** | `users.name` completo, expuesto como `authorName` | API pública |
| Pregunta al asistente | `assistant_queries.question` | cuota, logs, Groq |
| Logs | `logger.ts` (pino, `redact` solo de campos fijos) | |

## Decisiones

**R1. El original se conserva; cada rol ve lo que le corresponde.**

| Quién | Qué ve |
|---|---|
| El autor de la reseña | Su original |
| El admin, al moderar (RN-16) | El original, para poder juzgar una denuncia |
| El público, el dueño (listado privado y respuestas), las herramientas del asistente, los proveedores de IA, los embeddings, `search_tsv` y los logs | Solo lo anonimizado |

**R2. Falla cerrado.** Una fila sin anonimizar con la versión vigente no se muestra al público ni al dueño, no llega al asistente y no entra a los embeddings. Nunca se cae al original.

**R3. Versionado para poder mejorar los detectores.** `REDACTION_VERSION` es una constante del módulo. Cada fila guarda la versión con la que se anonimizó; una fila con versión menor a la vigente se vuelve a procesar. Subir la versión después de mejorar un detector reprocesa todo sin migración.

**R4. Backfill automático al arrancar, como los embeddings.** Se reutiliza el patrón de `assistant-embeddings-reconcile.ts`: al arrancar, la API busca por tandas las filas con versión vieja, las anonimiza y pone su embedding en NULL para que el reconcile existente lo recalcule. Es idempotente, no necesita un paso manual en el despliegue ni crons (D11) y la ventana en que una reseña queda oculta (R2) dura lo que tarda una tanda. Queda además un script para correrlo a mano.

**R5. Detectar sobre una copia normalizada, reemplazar sobre el original.** La normalización (NFKC, "arroba", "punto com", dígitos separados, letras por números) sirve para encontrar; el reemplazo se hace sobre el texto original con un mapa de posiciones. Así la reseña publicada conserva su redacción, tildes y mayúsculas, y solo cambia lo tachado.

**R6. Datos estructurados siempre; nombres y direcciones de mejor esfuerzo.** Mail, teléfono, documento, tarjeta, enlace y usuario se detectan por forma y se miden. Nombres y direcciones dependen de listas y contexto: la meta se informa y queda escrita, no se promete lo que no se puede.

**R7. Los falsos positivos también cuentan.** Tachar un precio ("$15.000"), un horario ("de 9 a 18"), una cantidad ("1500 g") o un plato ("Milanesa Napolitana") empeora lo que leen las personas. El conjunto de prueba lleva frases negativas y se mide la tasa de falsos positivos. Los nombres de comercios y platos del catálogo se toman de la base como excepciones; los nombres de pila que también son palabras comunes ("Rosa", "Luz", "Paz", "Sol", "Pilar") solo se tachan con un disparador de contexto.

**R8. Una sola regla para todos los textos libres.** La respuesta del dueño también se anonimiza, aunque traiga el teléfono del comercio: el contacto público del comercio ya está en su ficha, y una regla única es más simple de verificar.

**R9. Autor público: se mantiene el nombre de pila.** Corrección hecha en la fase 2: la API ya muestra solo el nombre de pila (`toReviewAuthorName`, RN-23 y HU-04), no el nombre completo como decía este plan. Agregar la inicial del apellido ("Nombre I.") revelaría más, no menos, así que no se implementa. El helper `publicAuthorName` se borró del módulo.

**R10. Nunca se registra lo encontrado.** Los logs y las métricas guardan solo el tipo y la cantidad de hallazgos (por ejemplo `{ phone: 1 }`), nunca el valor.

**R11. Sin dependencias nuevas y sin expresiones con retroceso exponencial.** El módulo usa solo TypeScript y expresiones regulares lineales; las entradas ya tienen tope (reseña 2.000 caracteres, pregunta 500). Un test con entradas largas y repetitivas acota el tiempo.

**R12. Cambio reversible.** La migración solo agrega columnas y regenera `search_tsv`; el original no se toca. Volver atrás es desplegar la versión anterior.

## Fases (cada una se revisa antes de seguir)

1. **Módulo puro** `packages/shared/src/redaction`:
   - `normalizeForDetection` con mapa de posiciones (R5);
   - detectores en orden (email, teléfono argentino, documento con CUIT/CUIL verificado, tarjeta con Luhn, enlace, usuario, dirección con disparador, nombre);
   - `redact(text, { exceptions })` que devuelve el texto anonimizado y los hallazgos por tipo (R10);
   - `REDACTION_VERSION`.

   **Conjunto etiquetado de 200 frases o más**, con positivas y negativas (precios, horarios, cantidades, platos, fechas, números de mesa). Metas: recall de 0,98 o más y falsos positivos de 2 % o menos en datos estructurados; en nombres, precisión y recall informados. Test de tiempo con entradas maliciosas (R11). Sin base ni red. Como cambia `packages/shared`, corre `npm run lint` completo.

2. **Base y guardado.** Con tu confirmación: `npm run db:generate -- --name pii_redaction`.
   - Columnas: `title_redacted`, `body_redacted` y `redaction_version` en `reviews`; `body_redacted` y `redaction_version` en `review_replies`; `comment_redacted`, `custom_name_redacted` y `redaction_version` en `review_menu_items`.
   - `search_tsv` pasa a generarse desde las columnas anonimizadas.
   - Los repositorios de escritura calculan las columnas al crear y al editar (incluida la edición de 48 h).
   - Lectura según R1 y R2; autor según R9.
   - El seed usa la misma función, para que la base de demo nazca anonimizada.

3. **Asistente y logs.**
   - La pregunta se anonimiza al entrar: el plan, el proveedor, `assistant_queries` y los logs ven solo esa versión.
   - El embedding de la consulta sale de la pregunta anonimizada.
   - `pino` con `redact` para los campos de texto libre como red de seguridad.
   - La repregunta del modelo no necesita filtro: es cerrada (una dimensión y opciones de una lista, `usableClarification`), así que no puede llevar texto libre.

4. **Backfill, defensa en profundidad y documentación.**
   - Reconcile al arrancar (R4), con su test, y el script manual.
   - Test de integración que siembra reseñas con datos personales, serializa la salida de cada herramienta del asistente, de la API pública y del listado del dueño, y comprueba que ningún detector encuentra nada.
   - RN-42 y HU-29 en `docs/`, `docs/data_model.md`, `docs/roles.md` (quién ve el original), GLOSSARY.md, `docs/sad.md`, `docs/deployment.md` y CHANGELOG.

## Resultado de la fase 4 (reprocesamiento, defensa en profundidad y documentación)

- `backfillReviewRedaction` (`reviews-redaction-backfill.ts`, repositorio `reviews-redaction.repository.ts`) anonimiza por tandas las reseñas, los platos reseñados y las respuestas con `redaction_version` menor a la vigente. Va en `server.ts` antes del reconcile de embeddings, en segundo plano y sin demorar el health check; un fallo se registra y se reintenta en el próximo arranque. Es idempotente y no pisa lo que se editó en el medio (la escritura exige `redaction_version` menor). Pone en NULL el embedding de lo que reprocesa para que el reconcile lo recalcule desde el texto anonimizado.
- `npm run backfill:redaction -w apps/api` muestra cuántas hay pendientes; con `--apply` las procesa. No toca el original.
- Tests: unitarios del reprocesamiento (tandas, salteadas, corte por apagado, sin valores en los logs) y de integración contra PostgreSQL (reseña, plato y respuesta viejos, idempotencia, subir la versión, no pisar una edición). Defensa en profundidad: una reseña publicada por la API con mail, teléfono y DNI no los deja salir por la API pública, el listado del dueño ni `search_reviews`, y el autor sigue viendo el original.
- Documentación: RN-42, HU-29 (HU-28 queda para la memoria, #327), `roles.md`, `data_model.md`, GLOSSARY, `sad.md`, `deployment.md` (migración 0009) y CHANGELOG.

### Correcciones tras `/evaluate`

- La consulta de excepciones del catálogo pasó a `reviews-redaction.repository.ts` (el único lugar con Drizzle); `reviews-redaction.ts` quedó solo con `redactText`. La lista de preguntas al asistente (comercios activos de todo el catálogo) sigue aparte, a propósito.
- Editar una reseña recalcula título y cuerpo anonimizados a partir del texto resultante y la deja con la versión vigente; el reprocesamiento además exige que el texto no haya cambiado desde que lo leyó. Una fila que falla no corta el resto: se cuenta como `failed` y se registra el id.
- Crear y editar una respuesta devuelve al dueño la versión anonimizada.
- Tests nuevos: respuestas por la API, falla cerrado en cada camino de lectura, carrera con una edición, fila que falla, corte entre tandas, `mapped-text`, el seed anonimizado y un piso de recall fuera de muestra.
- Queda sin cambios: el eval de cobertura no se tocó; el test de tiempo de R11 mide solo entradas de 2.000 caracteres; el criterio "Nombre I." del issue se descarta por R9.

## Resultado de la fase 3 (asistente y logs)

- `anonymizeAssistantInput` anonimiza la pregunta y las preguntas anteriores de la conversación al entrar a `ask`. Desde ahí la cuota y `assistant_queries`, el plan, el proveedor y los logs ven solo la versión anonimizada; el texto que se guarda como respuesta también pasa por `redact`.
- Los nombres de comercios activos y de platos vigentes son excepciones (se leen de la base y se guardan 60 s en memoria; si la lectura falla se sigue con la lista anterior), para no tachar "Café Martín" en una pregunta.
- El embedding de la consulta sale del plan, que se arma sobre la pregunta anonimizada, así que no hizo falta tocarlo.
- `pino` y `pino-http` no registran `question`, `body`, `title`, `comment` ni `history` (`LOG_REDACT_PATHS`). Hoy el cuerpo de la petición no se registra; es una red de seguridad.
- Sin migración ni cambios en la base.

## Resultado de la fase 1 (módulo puro)

`packages/shared/src/redaction`, exportado desde `@cartio/shared`. Sin dependencias; 131 tests de `shared` pasan, y también `npm run lint`, el typecheck y el build.

| Medida | Resultado | Meta |
|---|---|---|
| Recall de datos estructurados (mail, teléfono, documento, tarjeta, enlace, usuario) | 100 % de 79 datos | 98 % o más |
| Recall de direcciones personales | 100 % de 9 | informado |
| Nombres: recall y precisión | 100 % de 26 y 100 % | informados |
| Falsos positivos en frases limpias | 0 de 110 | 2 % o menos |
| **Fuera de muestra** (conjunto aparte, sin ajustar los detectores) | 16 de 21 datos; 2 falsos positivos de 16 | informado |

**Cómo leer estos números:** el primer conjunto (`redaction.cases.test.ts`, 200 frases) se escribió mientras se ajustaban los detectores, así que el 100 % es optimista. El conjunto aparte (`redaction.holdout.test.ts`) lo escribió después, sin tocar los detectores: todos los casos que no se marcaron como difíciles pasaron, y fallan solo los 7 **límites conocidos**, que quedan escritos y probados para que, si uno se arregla, el test avise:

- ofuscación con "at" y "dot" sin paréntesis;
- mail sin dominio de primer nivel (`juan@gmail`);
- dirección con "al" entre la calle y el número ("Libertad al 1200");
- documento escrito con letras;
- nombres fuera de la lista de nombres comunes;
- un número de pedido con la palabra "número" delante, que se lee como teléfono local;
- un nombre famoso que no es una persona de la reseña ("Roberto Carlos").

Por eso la anonimización es una **reducción de riesgo, no una garantía**: lo estructurado se tacha casi siempre, lo demás es de mejor esfuerzo. La documentación (RN-42, HU-29) lo dice así y no promete anonimato total.

## Qué necesito de vos

- **Fase 2:** confirmación para generar la migración. En local se prueba con la base de Testcontainers.
- **Al desplegar:** con R4 no hay paso manual de backfill. Sí hay que aplicar la migración en el entorno de prueba y en producción como siempre, y te paso el comando con la base a la que apunta antes de que la corras.

## Aceptación

Los criterios del issue #322, más:
- detección sobre texto normalizado y reemplazo sobre el original (R5);
- tasa de falsos positivos medida y de 2 % o menos en datos estructurados;
- el dueño ve solo lo anonimizado (R1);
- reprocesamiento automático al subir `REDACTION_VERSION` (R3, R4);
- ningún log guarda un valor encontrado (R10).

## Riesgos

- **Nombres:** una lista no cubre todo. Se informa el recall real.
- **Falsos positivos que molestan al autor:** el autor ve su original, así que no se entera de lo que otros ven. Se puede sumar un aviso en la web ("tu reseña se publica sin datos personales") en otro ticket.
- **Reseñas ocultas un rato tras el despliegue** (R2), hasta que el reconcile procese su tanda. Con unas 400 reseñas de demo son segundos.
- **Costo en el arranque:** anonimizar es CPU liviana; el recálculo de embeddings lo acota la cola existente.

## Fuera de alcance

La cadena de proveedores (#324), la memoria del cliente (#327, que usará este módulo para descartar candidatos con datos personales), el aviso al autor en la web y anonimizar el contenido de los comercios (menús, descripciones), que es público a propósito.
