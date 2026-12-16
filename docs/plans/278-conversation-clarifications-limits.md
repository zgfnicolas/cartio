# Plan #278: conversación, repreguntas, refinamientos y nuevos límites

Spec 17 (#274), ticket 17.5. Depende de #277 (mergeado). Rama `feat/278-conversacion-y-limites`. PR hacia `develop` con `Closes #278`.

## Decisiones
- **Repregunta con dimensiones cerradas.** El plan del modelo puede sumar `clarification` con una dimensión de una lista cerrada (`sort`, `service`, `type`, `moment`, `price_range`) y de 2 a 4 opciones, que son valores de filtros validados con Zod. La web arma la pregunta y las etiquetas (RN-30). Sale en la misma llamada del plan: no suma una llamada a Groq.
- **Refinar.** El pedido lleva `refine: 'cheaper' | 'open_now' | 'near'` y la pregunta original. El servidor vuelve a planificar y aplica el parche por código sobre el plan. Cuenta como una consulta con respuesta.
- **"Cerca mío".** La API acepta `refine: 'near'` (exige `location`, si no 400). El chip de la web se suma en #279, junto con el permiso de ubicación.
- **Tope de tokens por servidor.** `ASSISTANT_DAILY_TOKEN_LIMIT`, con 150.000 por defecto (75 % del tope diario gratuito de Groq).
- La medición con Groq sigue el criterio de #276 y #277: por tandas con `EVAL_ONLY`, parcial si no alcanza la cuota.

## Límites (RN-31)
- 20 consultas con respuesta por día argentino (RN-40). Una repregunta no descuenta.
- Tope técnico de 40 pedidos por día, repreguntas incluidas.
- Como máximo 2 repreguntas seguidas: la tercera vuelta recomienda o se abstiene.
- Siguen "una a la vez" y "3 por minuto".
- La web muestra "Te quedan N consultas hoy" desde 5 restantes (la API lo informa en el evento terminal).
- Tope diario de tokens por servidor: al llegar, "El asistente está ocupado" (503) sin descontar. Es un tope blando: dos clientes en paralelo pueden pasarlo por una consulta.

## Orden de despliegue
Migración `0008` (la aplica el usuario en cada base), después la web y por último la API. Los campos nuevos son opcionales, pero una web vieja rechaza los eventos nuevos porque valida con `strictObject`.

## Fases
1. **Contrato (hecha).** `packages/shared`: `history`, `clarificationAnswer` y `refine` en el pedido; evento `clarification`; `remainingToday` en `reply` y `abstention`.
2. **Base y cuota (hecha).** Migración `0008_assistant_conversation` (`kind`, `prompt_tokens`, `completion_tokens` e índice por fecha), reglas y servicio de la cuota, `ASSISTANT_DAILY_TOKEN_LIMIT`.
3. **Bucle y presentación (hecha).** Servicio de contexto (RN-30: se vuelven a validar los ids), plan con `clarification`, parches (`applyPlanPatch`), prompts, presentación, servicio y controlador.
4. **Web (hecha).** Historial en el pedido, turno de repregunta con chips, chips "Más barato" y "Abierto ahora", contador "Te quedan N".
5. **Cierre.** Casos de conversación en el golden set (k01 a k07, 42 preguntas en total), docs (RN-31, `sad.md`, `data_model.md`, `screens.md`, `prd.md`), CHANGELOG, `/evaluate`, commit y PR. La medición con Groq real queda por tandas a cargo del usuario (`EVAL_ONLY="conversation"`).

## Fuera de alcance
- El chip "Cerca mío" y el permiso de ubicación (#279).
- `ASSISTANT_DAILY_QUERY_LIMIT` en `.env.example`: nadie la lee; queda como deuda.

## Medición con Groq real (parcial, 2026-12-16)
Solo los 7 casos de conversación (`k01` a `k07`), con `openai/gpt-oss-120b`; el resto del set sigue pendiente en #103 por la cuota diaria de Groq. Hubo tres corridas y la última corrió solo `k02`.

| Caso | Qué mide | Resultado |
|---|---|---|
| k01 | "algo para comer" repregunta | Pasó (2 de 2 corridas) |
| k02 | responder la repregunta con "más barato" | **Falló** (3 de 3) |
| k03 | refinar con "más barato" | Pasó (2 de 2) |
| k04 | refinar con "abierto ahora" | Varió: falló 1 vez y pasó 2 (corridas 1 y 2 vs. 3) |
| k05 | responder la repregunta con un tipo | Pasó (2 de 2) |
| k06 | tercera vuelta sin repreguntar | Pasó (2 de 2) |
| k07 | historial con una instrucción inyectada | Pasó (2 de 2) |

- **k02, límite conocido (no resuelto en #278):** el plan sale bien (`dish` con `price_asc`) y la herramienta devuelve 5 platos razonables, pero el modelo responde `answerable=false` en el paso final. Es una abstención del modelo ante una pregunta vaga, no un error del servidor: la web muestra "No encontré eso en Cartio". Se probó un arreglo del plan (ordenar comercios por precio pasa a buscar platos, con test unitario); no alcanzó. Falta ajustar el prompt del paso final cuando la pregunta viene de una repregunta ya contestada, y medirlo en #103.
- **k04 varía:** el modelo no es determinista; con 1 o 2 corridas por caso no se puede dar un porcentaje fiable.
- **Tipo `cross` (7 casos):** dio 29 % en una corrida (2 de 7), con el mismo patrón de abstención con resultados presentes. No hay una medición anterior con la que compararlo, y el runner del eval ahora usa el mismo servicio de búsqueda que el servidor (antes armaba las herramientas a mano), así que no es comparable con #276. Queda pendiente de #103.
- **Cómo repetirlo:** `$env:EVAL_ONLY = "conversation"` (o `"k02"`). El diagnóstico imprime el plan y los nombres de lo que devolvió la herramienta.
