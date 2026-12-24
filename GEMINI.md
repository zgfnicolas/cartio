# Solo para Antigravity

- Para cambios en servicios de `apps/api/src/modules/`, en `apps/api/src/db/` o en más de tres archivos, generá primero un plan con /plan y esperá aprobación.
- Si hay un plan activo en docs/plans/, ejecutá solo la fase indicada y detenete.
- Verificación acotada por ticket: durante cada fase y antes del PR corré únicamente checks sobre los archivos y workspaces modificados (nunca `lint`, `format:check`, `typecheck`, `build` ni `test` globales del proyecto); la corrida completa del monorepo se reserva para `release/*` y CI.
- Antes del PR, corré `/evaluate`: lanza los seis agentes de evaluación de `.agents/agents/` y arma el informe.
- El hook de `.agents/hooks.json` (guardia de Cartio) revisa cada comando y cada edición. Si bloquea o pide confirmación, no lo esquives: explicale al usuario qué querés hacer y por qué.
- Para investigar algo en fuentes externas, usá la skill research.
- Los permisos son personales: la plantilla recomendada está en docs/antigravity-settings.example.json.
