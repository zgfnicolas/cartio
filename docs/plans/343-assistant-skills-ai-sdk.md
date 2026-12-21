# Plan #343: skills y documentos al día con el asistente agéntico (spec 19)

Rama `docs/343-skills-asistente-ai-sdk`. Spec: #320 (`docs/plans/2026-12-20_ai-agent.md`). Va antes del #323.

## Contexto
El #321 decidió AI SDK (ADR 0015) y el #322 dejó la anonimización (RN-42). Las skills de `.agents/` y parte de `docs/` seguían describiendo el asistente anterior: `agentic-rag` enseñaba el bucle con el SDK `openai` y decía que era la decisión del ADR 0006, `docs/stack.md` tenía `ai` entre las librerías descartadas y `docs/sad.md` solo describía el bucle viejo. Quien hiciera el #323 habría seguido una guía que lo empujaba a reescribir lo viejo.

## Criterio
- **Skills = destino:** cómo se construye el asistente del spec 19. Cada pieza lleva el ticket que la introduce.
- **Documentos = presente:** lo que existe hoy, con un párrafo "En migración (spec 19)". Las tablas, reglas y términos nuevos los agrega cada ticket en su mismo cambio.

## Fases
1. **`agentic-rag`:** `SKILL.md`; `loop-generation-and-evals.md` con el bucle de AI SDK medido en #321 (`generateText`, `stopWhen`, `maxRetries: 0`, esquema relajado, herramienta `responder`, errores de proveedor, eval de cobertura); `decision-and-tools.md` con la comprensión de la consulta, las herramientas del destino y el ranking; `providers-cache-memory.md` nueva (cadena de proveedores, anonimización, caché de planes, memoria, trazas, presupuesto de memoria).
2. **Skills vecinas:** `pgvector-retrieval`, `web-compliance-readiness`, `node-backend-engineering`, `api-engineering`, `layered-architecture`, `express-backend-engineering`, `drizzle-persistence`, `docker-containers`, `js-project-configuration` y `git-workflow-engineering`: "Groq" pasa a "proveedor de IA" donde la regla es general, y se suman la anonimización y los usos nuevos del vector.
3. **Documentos:** `docs/stack.md` (dependencias de AI SDK, `openai` "hasta #323", riesgo 2 reemplazado), `docs/sad.md` (migración en curso) y `CHANGELOG.md`.
4. **Sincronizar y verificar:** `npm run agents:sync` y `agents:check`, `node --test "scripts/**/*.test.mjs"`, búsqueda de restos del enfoque viejo y `/evaluate`.

## Fuera de alcance
Las menciones a "Groq" que quedan en skills con reglas generales de breaker, logs, timeouts, secretos y cuotas (`observability-reliability`, `system-design`, `web-performance-resilience`, `production-readiness-audit`, `postgis-spatial-engineering`, `postgresql-engineering`, `pragmatic-engineering`, `react-interface-engineering`, `web-rendering-performance`, `web-compliance-readiness/references/` y `process-and-observability.md` de `node-backend-engineering`). No contradicen la decisión vigente; se generalizan en un ticket aparte, y `web-compliance-readiness/references/` (terceros, transferencia al exterior, contexto mínimo) conviene que lo haga #324 o #327. También `system-design/references/cartio-cases.md`, que describe las cuatro herramientas actuales como diseño.

`data_model.md`, `business_rules.md`, `prd.md` y `GLOSSARY.md` (los actualiza cada ticket), los seis agentes de `/evaluate` y el código de `apps/`.

## Verificación
- `agents:check` pasa y los tests de `scripts/` pasan.
- Ninguna skill presenta el SDK `openai` ni un cliente HTTP de Groq como decisión vigente (quedan dos menciones al estado actual hasta #323; las demás menciones a Groq en reglas generales son un ticket aparte, ver "Fuera de alcance").
- Las APIs de AI SDK citadas salen del adaptador real del #321 y de `node_modules/ai` (`MockLanguageModelV4` en `ai/test`).
