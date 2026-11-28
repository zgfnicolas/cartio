@AGENTS.md

## Solo para Claude Code
- Para cambios en servicios de `apps/api/src/modules/`, en `apps/api/src/db/` o en más de tres archivos, empezá en plan mode y esperá aprobación.
- Si hay un plan activo en docs/plans/, ejecutá solo la fase indicada y detenete.
- Antes de abrir un PR, corré `/evaluate`: lanza los seis agentes de evaluación y arma el informe.
- No corras el formateador después de editar: lo hace un hook.
- El guardia `scripts/agent-guard/guard.mjs` revisa cada comando y cada edición. Si bloquea o pide confirmación, no lo esquives (otro comando, `bash -c`, un script): explicale al usuario qué querés hacer y por qué.
- `.claude/rules/`, `.claude/skills/` y `.claude/agents/` se generan desde `.agents/` con `npm run agents:sync`. Si hay que cambiar una regla, un skill o un agente, editá `.agents/` y regenerá.
