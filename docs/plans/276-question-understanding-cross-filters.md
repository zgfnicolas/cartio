# Plan de implementación: #276 · Comprensión de la pregunta y herramientas con filtros cruzados

Rama: `feat/276-comprension-y-filtros-cruzados` desde `origin/develop`. Spec: #274
(17). PR futuro a `develop` con `Closes #276` y `Closes #103`.

## Objetivo y alcance

Después de #275 la búsqueda encuentra lo que existe, pero el asistente todavía no entiende
qué se le pide ni puede combinar condiciones. Este ticket hace que:

1. El modelo devuelva primero un **plan validado con Zod**: intención (`dish`, `merchant`,
   `reviews`, `merchant_info`, `out_of_scope`) y filtros.
2. El servidor ejecute las herramientas de ese plan, con filtros cruzados resueltos en SQL:
   precio, tipo, categoría, horario (día y hora de Argentina, RN-40), servicios, medios de
   pago, puntaje mínimo, cercanía y orden.
3. El modelo pueda afinar hasta en dos rondas más y redacte la respuesta (RN-31 pasa de 2 a
   3 rondas y de 4 a 6 llamadas).

Lo estructurado (precio, horario, tipo, servicios, puntaje, distancia) sale siempre de SQL,
nunca del modelo (RN-30).

Fuera de alcance: motivos explicados y validación parcial (#277), conversación y límites
de cuota (#278), pedir la ubicación con permiso (#279) y embeddings con categoría.

## Decisiones (2026-12-15)

- El set de preguntas de #103 se arma como **fase 1 de este ticket**; el PR cierra #103 y #276.
- "hamburgesa" se resuelve buscando también por el **nombre de la categoría**, por palabras y
  trigramas, sin tocar los embeddings (la palabra está en la categoría "Hamburguesas", no en
  el nombre del plato "Smash clásica").
- La medición del asistente completo usa Groq real y es no determinista: no hay pisos de
  regresión, se anota la línea de base y el después.

## Fases

Al terminar cada fase me detengo para que se revise.

1. **Set de preguntas y línea de base (#103).** `apps/api/test/eval/assistant-questions.ts`
   (35 preguntas sobre el seed: simples, con faltas, vagas, cruzadas, sobre un comercio,
   fuera de tema e inyección) y `assistant.eval.ts`, con `npm run eval:assistant -w apps/api`.
   Levanta PostgreSQL con Testcontainers, carga el seed y los embeddings locales, y hace cada
   pregunta contra Groq real con el mismo bucle, herramientas y presentación que la API (sin
   HTTP ni cuota). Mide exactitud, abstenciones correctas, tiempo al primer estado, tiempo
   total, llamadas a Groq y tokens, por tipo de pregunta. Corrida contra el código actual:
   resultado en "Línea de base".
2. **Categoría (hecha).** Migración de `menu_categories` (columna generada `search_tsv` e índice de
   trigramas), búsqueda de platos por categoría, tests y `eval:search`.
3. **Filtros cruzados (hecha).** Esquemas de las herramientas, servicios, composición en el módulo
   `assistant`, regla de día y hora, tests por filtro.
4. **Plan y bucle (hecha).** Esquema y reglas del plan, la llamada de plan, 3 rondas y 6 llamadas,
   prompt y orden por `sort`. Tests por intención y del bucle.
5. **Cierre.** (código y docs hechos; la medición completa queda pendiente por la cuota de Groq) Corrida del set después y comparación, docs (RN-31, `sad.md`,
   `data_model.md`, ADR 0006, CHANGELOG) y `/evaluate`.

## Cómo correr la evaluación del asistente

La clave de Groq nunca va en un archivo del repo ni en el chat. En PowerShell, desde la raíz:

```powershell
$env:LLM_API_KEY = Read-Host "Clave de Groq"
npm run eval:assistant -w apps/api
Remove-Item Env:LLM_API_KEY
```

- Necesita Docker y el modelo de embeddings local (`apps/api/.cache`).
- Una corrida completa son 120 a 150 llamadas a Groq (unos 100 mil tokens) y tarda unos 20 a 25
  minutos. La capa gratuita limita los tokens por minuto (8000 para `gpt-oss-120b`): después de
  cada pregunta el script espera lo que haga falta para no pasarlo (`EVAL_TPM`, 6000 por
  defecto, y `EVAL_PAUSE_MS`, 8 s como mínimo) y, si Groq igual responde 429, espera el
  `retry-after` y reintenta hasta 3 veces. Los tiempos que informa son los del último intento.
- Revisá también tu cuota diaria de tokens en la consola de Groq antes de correrla dos veces.
- Para gastar menos: `EVAL_ONLY=c01,typo` corre solo esas preguntas (ids o tipos).
- "Abierto ahora" se evalúa el domingo 13/12/2026 a las 15:00 de Argentina, no con el reloj real.
- Sin `LLM_API_KEY` el script se saltea.

## Línea de base

_Parcial: 6 de 35 preguntas._ La capa gratuita de Groq agota la cuota diaria de tokens después de unas 6
preguntas, y una segunda tanda el mismo día cortó en la primera (`provider_rate_limited`). La corrida
completa queda **pendiente** (ticket #103) y se hace sobre el commit de la fase 1 (`6fb7e39`) cuando se
renueve la cuota, por tandas con `EVAL_ONLY`; el script corta solo e imprime qué falta.

Corrida del 2026-12-15 sobre `6fb7e39` (código previo a #276), modelo `openai/gpt-oss-120b`:

| Pregunta | Resultado |
|---|---|
| `s01` "¿Dónde hay milanesas?", `s02` "¿Dónde puedo comer un buen asado?", `s05` "Busco empanadas" | OK |
| `s03` "Quiero una pizza" | NO: se abstuvo; la herramienta devolvió 3 comercios y el modelo igual no recomendó |
| `s04` "¿Hay heladerías?" | NO: `invalid_response` (el modelo no devolvió un JSON válido) |
| `t01` "donde hay milaneza" | NO: el modelo citó ids que las herramientas no devolvieron; el servidor descartó la respuesta |

3 de 6 correctas (50 %), 3,3 llamadas a Groq y unos 3000 tokens por pregunta, primer estado p50 de 1,0 s y
total p50 de 4,0 s. Son fallos de comprensión del modelo y no de búsqueda, que es lo que ataca el plan de la
pregunta. Con 6 preguntas no es una medición válida, y una sola pasada es ruidosa. Nota: se mide el primer
estado SSE y no el primer fragmento de texto de #103.

Corrida "después" (rama con las fases 1 a 4): **pendiente**, por la misma cuota.

Primera corrida (2026-12-15), **no válida**: 31 de 35 preguntas terminaron en
`provider_rate_limited` porque la pausa fija de 8 s no alcanzaba para los tokens por minuto de
la capa gratuita de Groq (cada pregunta gasta unos 3000 tokens). Se arregló el ritmo del script
(ver arriba). Las 4 que sí se respondieron adelantan un hallazgo para la línea de base:

- "¿Dónde hay milanesas?", "¿Dónde puedo comer un buen asado?" y "¿Hay heladerías?": bien.
- **"Quiero una pizza": se abstuvo**, aunque hay pizzerías en el seed. El modelo llamó a
  `search_merchants` y `search_menu_items` y no devolvió ninguna recomendación. Hay que ver en
  la corrida completa si se repite y por qué (resultado vacío de la búsqueda o respuesta del
  modelo).

## Resultado de la fase 2 (categoría)

Migración `0007_category_search` (solo `ADD COLUMN` de la columna generada `menu_categories.search_tsv` y
dos `CREATE INDEX`; sin `DROP` ni `CASCADE`). La búsqueda de platos ahora también acepta un plato por su
categoría (palabras y trigramas); el nombre del plato pesa más (0,3 en palabras y 0,9 en trigramas para
la categoría). Los embeddings no cambian.

`eval:search` (seed de demo), antes de #276 → ahora:

| Herramienta | Recall@5 | MRR |
|---|---|---|
| Platos | 83 % → 91 % | 0,91 → 0,97 |
| Comercios | 87 % → 87 % | 1,00 → 1,00 |
| Reseñas | 92 % → 92 % | 1,00 → 1,00 |
| **Total** | **85 % → 90 %** | **0,95 → 0,98** |

Faltas de ortografía: 68 % → 82 %. "hamburgesa": 0 → 4 aciertos de 5.

Sin aplicar todavía en `cartio-dev` ni `cartio-prod` (lo hace una persona, con el pooler en modo sesión, antes
de desplegar la API).

## Resultado de la fase 3 (filtros cruzados)

- `search_merchants` y `search_menu_items` aceptan `priceRanges`, `services`, `paymentMethods`, `minScore`,
  `type`, `openNow` y `at` (día y hora). Los platos suman `minPriceCents`, `category` y `sort`
  (`relevance`, `price_asc`, `price_desc`, `score`, `distance`). Todo se resuelve en SQL.
- `at` se convierte con la zona de negocio (`resolveOpenAtWeekMinute`, RN-40/RN-41); el modelo no calcula fechas.
- `assistant-search.service.ts` compone los servicios de menú y de comercios: primero los comercios elegibles,
  después los platos solo en ellos, y cada plato trae los datos de su comercio (tipo, rango, abierto, puntaje).
  Las tarjetas de plato usan esos datos.
- `sort` reordena todos los platos relevantes antes de cortar la lista.
- Sin migración nueva. `eval:search` sigue cumpliendo sus pisos. Todavía no se usa desde el plan (fase 4).

## Resultado de la fase 4 (plan y bucle)

- La primera llamada a Groq devuelve un plan validado con Zod (`assistant-plan.schema.ts`): intención, consulta,
  nombre del comercio, filtros, orden y cercanía. Un plan inválido no es un error: el modelo elige las
  herramientas como antes.
- `planToToolCall` (`assistant-plan.rules.ts`) traduce el plan a la herramienta que ejecuta el servidor, que
  cuenta como la primera ronda. `out_of_scope` se abstiene con una sola llamada y sin herramientas.
- Con resultados, se responde sin otra ronda del modelo (una llamada menos). Solo se afina con las rondas que
  quedan si la búsqueda no trajo nada, falló, o la pregunta es sobre un comercio puntual.
- RN-31: 3 rondas y 6 llamadas a herramientas (antes 2 y 4). Llamadas a Groq por pregunta: 2 en el caso común
  (plan + respuesta), 1 fuera de tema, hasta 5 en el peor caso.
- El prompt explica comercio frente a plato y las franjas horarias. Las tarjetas se ordenan según `plan.sort`;
  la expresión sobre la pregunta queda solo como respaldo sin plan.
- Sin Groq real: tests del bucle con cliente falso, de las reglas del plan y de la presentación.
  Falta la corrida del set de preguntas (fase 5).
