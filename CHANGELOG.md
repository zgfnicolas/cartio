# Changelog

Todos los cambios importantes del proyecto se registran acá. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado es [semántico](https://semver.org/lang/es/).

## [Sin publicar]
### Cambiado
- Flujo de versiones documentado igual en `CONTRIBUTING.md`, el ADR 0010, `AGENTS.md` y las skills `git-workflow-engineering` y `release`:
  - el tag va sobre el merge commit de `main`, después del merge;
  - la vuelta a `develop` es un PR de `main` a `develop` con merge commit;
  - squash solo para los tickets (#6).
- Estrategia de entornos para la Fase 6: `develop` se despliega a un entorno de prueba con su propia API en Render y su propia base en Supabase, y las vistas previas de Vercel dejan de llamar a producción (ADR 0010, nota del 2026-11-30; plan base; skill `cicd-github-actions`) (#8).

## [0.1.0] - 2026-11-29
### Agregado
- Estructura inicial del repositorio: monorepo con `apps/api`, `apps/web` y `packages/shared`.
- Documentación: PRD, roles, reglas de negocio, arquitectura, modelo de datos, sistema de diseño, ADR 0001 a 0008 y roadmap.
- Configuración para agentes de IA: `AGENTS.md`, Claude Code (`.claude/`) y Antigravity (`.agents/`).
- Base de datos de desarrollo con Docker: PostgreSQL con PostGIS y pgvector, pgAdmin y Mailpit.

- `GLOSSARY.md`: términos del dominio con su nombre canónico en inglés.
- `docs/stack.md`: librerías con versión exacta, motivo y alternativas descartadas.
- ADR 0009 (código en inglés, personas en español rioplatense), 0010 (Gitflow con `develop` por defecto) y 0011 (cliente de la web tipado con los esquemas de `packages/shared`).
- Plantillas de issue "Spec" y "Ticket".
- Guardia de agentes (`scripts/agent-guard/`) para Claude Code, Antigravity, Codex, Cursor y OpenCode, con tests en `node:test`. Bloquea el push a `main` y `develop`, `drizzle-kit push`, `down -v`, los `.env`, las migraciones y el lockfile. Pide confirmación para commit, push, PR, migraciones, dependencias y la configuración de CI, Docker o agentes. Las reglas fijas por herramienta repiten lo crítico.
- Seis agentes de evaluación de solo lectura en `.agents/agents/` y la skill `/evaluate`; el sync los genera para Claude Code, Cursor, Codex y OpenCode.
- Esquema completo de la base en Drizzle (`apps/api/src/db/schema/`, 23 tablas) con migraciones en `apps/api/drizzle/`, cliente de la base y scripts `db:generate`, `db:migrate`, `db:check` y `db:seed` (#1).
- Seed de demo idempotente, que se niega a vaciar una base remota sin `SEED_ALLOW_REMOTE=1` (#1).
- pgAdmin abre con la base local ya registrada (`docker/pgadmin/servers.json`) (#1).
- Hooks de Git en `.husky/` (`pre-commit`, `commit-msg` y `pre-push`), `commitlint.config.mjs` y `.gitattributes`; se activan al instalar husky (Fase 1 del plan base).

### Cambiado
- pgAdmin local pasa a modo escritorio: sin login ni contraseña maestra, publicado solo en `127.0.0.1` (#1).
- Convención de idiomas: identificadores, tablas, rutas y variables de entorno en inglés según el glosario (`docs/data_model.md`, `docs/sad.md`, reglas de `.agents/rules/`, `.env.example`).
- Flujo de trabajo: Gitflow con un ticket = un issue = una rama = un plan = un PR (`AGENTS.md`, `CONTRIBUTING.md`, skill `git-workflow-engineering`, template de PR, Dependabot hacia `develop`).
- Política de versiones: excepción por seguridad, `deprecated` de los ADR y avisos de GitHub además de `npm audit`.
- Archivos de documentación renombrados a inglés (ADR 0004 a 0008, `migrations.md`, el plan base).
- Imagen de la base: `postgis/postgis:17-3.7`; los tags 17-3.5 y 17-3.6 ya no reciben parches.
- Skills propias en inglés según el ADR 0009 y el glosario:
  - identificadores, tablas, rutas, herramientas del asistente y variables de entorno de los ejemplos (la prosa, los comentarios y los textos de la interfaz siguen en español);
  - archivos de `references/` renombrados a inglés, y la skill `nuevo-endpoint` pasa a `new-endpoint`.
- Tokens de diseño en inglés (`cream`, `ink`, `orange`, `line-muted`…) en `docs/design.md`, las skills y `.agents/rules/web.md`; los nombres en español quedan como alias de diseño.
- Las skills de monorepo, API, sesiones y React siguen el ADR 0011: la web tipa su cliente con los esquemas de `packages/shared`, sin `openapi-typescript` ni `openapi-fetch`.

### Eliminado
- Plantillas de issue `bug_report.md` y `feature_request.md`, copiadas de otro proyecto.
- El agente `code-reviewer`, reemplazado por los seis agentes de `/evaluate`.
- Configuración de herramientas que el equipo no usa (Gemini CLI, Grok, Hermes, Copilot y `.agent/`) y las copias duplicadas de impeccable en `.cursor/skills/`, `.opencode/skills/` y `.github/skills/`.

### Corregido
- Los hooks protectores dejaban pasar todo en Windows: dependían de `jq`, que no estaba instalado, y comparaban rutas con `/`. Los reemplaza el guardia en Node, que bloquea si no entiende la entrada.

### Seguridad
- `docker-compose.yml`: la base, pgAdmin y Mailpit se publican solo en `127.0.0.1`, y pgAdmin (9.13) y Mailpit (v1.34) quedan con versión fija.
