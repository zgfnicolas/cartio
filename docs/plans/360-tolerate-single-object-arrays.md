# Plan #360 · Tolerar `sort` y `soft` como objeto en las herramientas de búsqueda

Corrección del spec 19 (`#320`). Rama `fix/360-sort-objeto-herramientas` desde `develop`. Regla: RN-30.

## Problema
En el `smoke` del eval de cobertura (2026-12-23), 22 de 37 preguntas fallaron porque el modelo (`gpt-oss-120b` en Groq) mandó `sort` como objeto (`{"by": "score", ...}`) en vez de arreglo. Groq valida los tipos del esquema de la herramienta en su servidor y rechaza toda la llamada con un 400 `tool_use_failed`. `relaxJsonSchema` ya saca rangos y formatos por esa razón, pero no los tipos. En producción, `assistant-loop.errors.ts` lo trata como `transient` y la cadena reintenta con el modelo de respaldo: una llamada más, más tokens y más latencia.

## Decisiones
1. **Se tolera en el borde con el modelo, no en el contrato.** Zod sigue siendo la única fuente y no cambia: `sort` es arreglo de hasta 3 y `soft` de hasta 8.
2. **Esquema del modelo:** las propiedades de primer nivel que son arreglo de objetos se detectan desde el esquema generado (hoy `sort` y `soft` de `search_dishes` y `search_merchants`, sin lista a mano) y pasan a `anyOf: [arreglo, objeto]`.
3. **Normalización:** `normalizeModelArguments(name, args)` descarta los `null` (lo que hacía `dropNullProperties`) y envuelve el objeto suelto en un arreglo de uno. Cualquier otra forma inválida llega tal cual al ejecutor y termina en `invalid_arguments`.
4. **El runner prototipo del eval** (`ai-sdk-runner.ts`) reutiliza `ASSISTANT_MODEL_TOOL_SCHEMAS` y `normalizeModelArguments`, para no divergir de producción.
5. **Docs:** el runner por defecto del eval es el asistente de producción; `EVAL_RUNNER=ai-sdk` es la prueba técnica de #321, que no mide el producto. Se anota el costo por pregunta del agente.

## Fases
1. **Código y tests (hecha).** `assistant-tools.schema.ts`, `assistant-loop.tools.ts`, `ai-sdk-runner.ts`; tests en `assistant-tools.schema.test.ts` y `assistant-loop.tools.test.ts`.
2. **Docs (hecha).** `docs/sad.md`, `docs/eval/assistant-baseline.md`, encabezado de `coverage.eval.ts`, CHANGELOG.
3. **Respuesta del servidor si el modelo se abstiene (hecha).** Agregada en este mismo PR a pedido del usuario, sin ticket nuevo. En la sonda del eval con el runner de producción, 4 de 5 preguntas terminaron en abstención con resultados válidos de la búsqueda del servidor. `buildAssistantPresentation` arma hasta 3 tarjetas con la última búsqueda de recomendación, con una guarda de palabras clave para las búsquedas con texto. Guardas: plan con al menos un criterio, y coincidencia al comienzo de palabra con las palabras clave y las entidades nombradas. Log `assistant.answered_by_server`. Archivos: `assistant-response.service.ts` y su test, `assistant.service.ts` (log), `test/eval/assistant-coverage/harness.ts` (diagnóstico). RN-30 actualizada en `docs/business_rules.md`.
4. **Fallas del `smoke` (hecha, en un PR aparte de #361 y #362, sin ticket nuevo).** De 14 preguntas, 7 fallaron. Correcciones: búsqueda solo por filtros si el plan no trae palabras clave ni entidades (pa01, ho01); sinónimos en plural y `restaurante`/`restaurant`/`cafe` como tipo, con el catálogo base unido a la tabla (ca01, sc01, lo01); la respuesta del servidor cuenta las exclusiones y acepta raíces de 5 letras dentro de la palabra (ng01, cb04); el eval reintenta un 429 hasta 5 veces (antes 3) y espera 60 s desde el segundo reintento. Archivos: `assistant-query-understanding.rules.ts` y `.service.ts`, `assistant-search-synonyms.catalog.ts`, `assistant-response.service.ts`, `test/eval/assistant-coverage/harness.ts`, con sus tests.
5. **Vocabulario completo para validar (hecha, PR aparte, sin ticket nuevo).** La reprueba dio 6/7: ca01 seguía repreguntando porque la comprensión validaba con el vocabulario recortado al tope del prompt (6 KB), que dejaba afuera "Postres" y todos los lugares. `loadResources` carga dos vocabularios: el recortado para el prompt y el completo para validar, ofrecer lugares y revisar zonas de la memoria. Archivos: `assistant-query-understanding.service.ts` y su test.

## Verificación
`npm run lint:changed`, `npm run typecheck -w @cartio/api`, unitarios de `src/modules/assistant` y `test/eval/assistant-coverage`, e integración de `assistant-tools.test.ts`. Sin migraciones ni cambios en `packages/shared`.

## Fuera de alcance
El modelo, el prompt, la expectativa de `mi01` y el formato de respuesta del runner prototipo.
