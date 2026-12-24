# 347 — Alinear documentación, skills, reglas y agentes al estado actual

Issue: #347 · Rama: `docs/347-alinear-docs-estado-actual`

## Criterio
- Presente = código de `develop`. Lo que llega con el spec 19 se rotula «destino (#nnn)».
- No se tocan `docs/plans/` históricos, el comportamiento del código ni las dependencias.
- Cada dato nuevo se verifica contra el código (grep o `ls`) antes de escribirlo.

## Fases (una por vez, con revisión)
1. **Configuración y comentarios en código:** `apps/api/.env.example` (sacar `ACCESS_TOKEN_TTL_MINUTES`, `ASSISTANT_DAILY_QUERY_LIMIT`, `EMBEDDINGS_MODEL` y `EMBEDDINGS_DTYPE`, que son constantes; sumar `LOG_LEVEL`), `coverage.eval.ts`, `assistant.eval.ts`, `measure-memory.mts`.
2. **`docs/` y raíz:** `stack.md`, `CONTRIBUTING.md`, `sad.md`, `data_model.md`, `deployment.md`, `eval/assistant-baseline.md`, `screens.md`, `AGENTS.md`.
3. **Reglas y agentes:** `.agents/rules/api.md`, `security-reviewer.md`, `business-rules-auditor.md`.
4. **Skills:** errores, eventos de log, resiliencia, rutas de ejemplo, proveedores de IA, `cartio-cases.md`; luego `npm run agents:sync`.

## Verificación
`agents:sync` y `agents:check`, `node --test "scripts/**/*.test.mjs"`, `npm run lint:changed`, `npm run typecheck -w apps/api`, greps de cierre y `/evaluate`.

## Estado
- [x] Fase 1
- [x] Fase 2
- [x] Fase 3
- [x] Fase 4

## Greps de cierre
Sin resultados fuera de `docs/plans/`: `breaker.ts`, `dependencia.fallo`, `POST /visits`, `MIGRATIONS_DATABASE_URL`, `ACCESS_TOKEN_TTL_MINUTES`, `ASSISTANT_DAILY_QUERY_LIMIT`, «jerarquía ya existe». `GROQ_API_KEY` solo en el eval y su documentación.

## Lo que quedó fuera a propósito
- `docs/screens.md`: anotar la URL de las pantallas que no la tienen es contenido nuevo de diseño, no una corrección; queda para otro ticket.
- Los fragmentos de skills con `ConflictError`, `NotFoundError` o `DependencyError` no se reescribieron: cada archivo lleva un aviso de que son nombres de referencia y cuál es el error real.
- RN-42 dice que se «guarda el original»; para la pregunta al asistente se guarda solo la anonimizada. Es una precisión de la regla, no de este cambio.
