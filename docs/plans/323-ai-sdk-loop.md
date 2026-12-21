# 323 — Migrar el bucle del asistente a AI SDK

Issue: #323 (19.4, spec #320) · Rama: `refactor/323-bucle-ai-sdk` · Depende de #321 (ADR 0015)

## Objetivo
El cliente de Groq, el bucle de herramientas, el plazo y el mapeo de errores pasan de un bucle propio sobre el SDK `openai` a AI SDK (`generateText`, `tool()`, `stopWhen`). El comportamiento no cambia: plan, RN-30, RN-31, RN-42, tarjetas, SSE, prompts y variables `LLM_*` quedan iguales.

## Decisiones
1. **Dos fases, como hoy:** bucle de herramientas y después una llamada final aparte, sin herramientas, con un solo mensaje `<tool_results>` (el arreglo del 400 de `gpt-oss`, #256). La herramienta `responder` queda para #324 y #332.
2. **Plan y respuesta con `Output.json()`**, no `Output.object`: este manda un `json_schema` estricto que exige los campos opcionales y falló en GLM (ADR 0015). Se mantiene la validación con el mismo Zod y una reparación.
3. **Fallback de modelo y tope de 8 s por llamada en un middleware** (`wrapLanguageModel`): dentro de un `generateText` de varias rondas no se puede reintentar un paso.
4. **Herramientas de a una** (el tope de 6 llamadas y de 2 por ronda se aplica dentro de la herramienta, no en `stopWhen`, y el esquema que recibe el modelo es el de Zod relajado con `jsonSchema`, como en #321) (`toolCallConcurrency: 1`), como hoy.

## Límite que no cambia
`AssistantLoopService.run`, `AssistantLoopResult`, `AssistantProgressHandler`, `AssistantLoopError`, `AssistantProviderError` y los exports del plazo. No cambian `assistant.service.ts`, `controller`, `routes`, `assistant-tools.ts`, `assistant-plan.*`, `assistant-prompt.ts` ni sus tests.

## Fases (una por vez, con revisión)
- [x] 0. Preparación: este plan, RN-42 (la pregunta al asistente se guarda solo anonimizada) y `npm ci`.
- [x] 1. `assistant-model.ts`, errores, plazo y middleware, con tests y medición de memoria local.
- [x] 2. Herramientas (`assistant-loop.tools.ts`) y promoción de `relaxJsonSchema` a `src/`.
- [x] 3. Bucle (`assistant-loop.service.ts`: plan, rondas, respuesta final, tokens) y reescritura de sus tests.
- [x] 4. Cableado (`server.ts`), evals, baja de `openai` y documentación.
- [x] 5. Verificación, `/evaluate` y PR.

## Verificación
`typecheck`, `lint:changed` y `test:api:unit` en cada fase; `npm test -w apps/api` antes del PR. Memoria local con `measure-memory.mts --ai-sdk --server-libs` (referencia: 469 MB contra 470 MB). Eval de cobertura `smoke` contra `docs/eval/assistant-baseline.md`, con los dos resultados en el PR. Memoria en Render después del deploy.
