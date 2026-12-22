# Plan #332 — Herramientas del agente sobre el catálogo y ranking multicriterio (19.8)

**Ticket:** [#332](https://github.com/zgfnicolas/cartio/issues/332) (sub-issue de `#320`, `docs/plans/2026-12-20_ai-agent.md`)
**Base:** `origin/develop` (`6fd5882`) · **Rama:** `feat/332-herramientas-ranking-agente`
**Reglas de negocio:** `RN-15`, `RN-24`, `RN-26`, `RN-30`, `RN-31`, `RN-40`, `RN-42`

## Decisiones clave

1. **Sin migraciones de base de datos:** reutiliza `places`, `merchant_insights_for_redaction` y `menu_item_insights_for_redaction` (`#325`), más `search_synonyms` (`#331`).
2. **Arquitectura por capas (ADR 0008):** `assistant` consulta a `menu`, `merchants`, `reviews` y un nuevo `redemptions-assistant.service.ts` de solo lectura exclusivamente por su interfaz de servicio, además de `assistant-catalog.service.ts`.
3. **Compatibilidad SSE y despliegue:** `assistantToolNameSchema` pasa a 9 herramientas y `ASSISTANT_HIGHLIGHTS` a 17 motivos verificables. Desplegar primero `apps/web` (Vercel) y luego `apps/api` (Render).
4. **Topes del bucle (`RN-31`):** `stopWhen` compuesto por pasos (`MAX_TOOL_ROUNDS = 5`) y presupuesto de tokens (`MAX_LOOP_TOKENS = 12_000`), más `MAX_TOOL_CALLS = 8` en el ejecutor (`assistant-loop.tools.ts`), para cuidar el tope diario por cliente (`25.000`). Topes sujetos a confirmación con costo medido en `eval:coverage` (`LLM_API_KEY`).
5. **Verificación acotada (`AGENTS.md`):** cada fase valida únicamente archivos cambiados (`lint:changed`), `typecheck -w <workspace>` y tests afectados; las corridas globales del monorepo se reservan para `release/*` y CI.

## Fases

1. **Contratos compartidos (`packages/shared`) (hecha).**
   - Ampliar `assistantToolNameSchema` (9 herramientas), `ASSISTANT_HIGHLIGHTS` (17 motivos), `assistantRecommendationSignalsSchema`, `menuItem.tags` y `assistantSearchCriteriaSchema` en `packages/shared/src/assistant.ts` + `index.ts`.
   - Actualizar `packages/shared/src/assistant.test.ts` y verificar `@cartio/shared`.

2. **Búsqueda híbrida 3 canales y filtros duros/exclusiones en SQL (`apps/api`) (hecha).**
   - Ampliar `menu-assistant.{repository,service}.ts`, `merchants-assistant.{repository,service}.ts`, `reviews-assistant.{repository,service}.ts` y crear `redemptions-assistant.{repository,service}.ts`.
   - Test de integración puntual con Testcontainers verificando visibilidad y filtros SQL.

3. **9 herramientas del agente y ranking multicriterio determinista (`apps/api/src/modules/assistant/`) (hecha).**
   - Crear `assistant-ranking.rules.ts` (función pura con 7 rasgos normalizados y tests).
   - Implementar los 9 esquemas Zod y ejecutores con tope de bytes en `assistant-tools.ts` y `assistant-search.service.ts`.
   - Actualizar `querySpecToToolCall` en `assistant-query-understanding.rules.ts`.

4. **Bucle con `stopWhen`, evidencia, motivos ampliados y cableado (`apps/api`) (hecha).**
   - Actualizar `assistant-loop.{rules,tools,service}.ts`, `assistant-explanation.rules.ts`, `assistant-response.service.ts`, `assistant-prompt.ts`, `assistant.service.ts`, `server.ts`, `harness.ts` y `assistant.eval.ts`.
   - Actualizar unitarios del módulo `assistant`.

5. **Interfaz web para nuevos motivos y progreso de herramientas (`apps/web`) (hecha).**
   - Actualizar `apps/web/src/lib/assistant/assistant-explanation.ts` (17 motivos + criterios ampliados) y `apps/web/src/components/assistant/assistant-turns.ts` (progreso/fuentes de las 9 herramientas).
   - Verificar con `test:web:changed`, `typecheck -w apps/web` y `lint:changed`.

6. **Documentación, verificación acotada y `/evaluate` (hecha).**
   - Actualizar `docs/business_rules.md` (`RN-30`, `RN-31`), `docs/screens.md`, `docs/sad.md` y `CHANGELOG.md`.
   - Verificación acotada por workspace tocado y corrida de los 6 agentes de `/evaluate` (dejando asentado `eval:coverage` manual con `LLM_API_KEY` si no hay clave en entorno).
