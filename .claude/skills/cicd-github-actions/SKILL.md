---
name: cicd-github-actions
description: CI/CD de Cartio con GitHub Actions, Render, Vercel y Supabase — CI de cada PR (npm ci, agents:check, typecheck, lint, tests con Testcontainers, build), un check requerido agregador, seguridad de los workflows (permissions mínimos, acciones fijadas por SHA con Dependabot, persist-credentials, inyección por ${{ }} en run, pull_request_target, PRs de forks sin secretos), deploy por las integraciones de Git de Render y Vercel con vistas previas, migraciones de drizzle-kit a Supabase en un paso controlado y compatibles hacia atrás (expand/contract), health check, rollback por redeploy, protección de main y CODEOWNERS. Usala siempre que crees o revises un workflow de .github/workflows, armes la Fase 6 del plan base, configures un deploy, apliques migraciones en producción, algo falle en el CI o haya que volver atrás un despliegue, aunque el pedido solo diga "CI", "pipeline", "Actions", "deploy", "se rompió main" o "rollback".
---

# CI/CD de Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `CONTRIBUTING.md`, el ADR 0005 y el plan activo en `docs/plans/` (Fase 6 del plan base).

**Prioridades:** integridad de lo que llega a producción → mínimo privilegio → poder volver atrás → feedback rápido. Todo con servicios gratuitos.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| CI | GitHub Actions, un workflow por PR (a `develop` y a `main`) y por push a `develop` y a `main`. Hoy no existe `.github/workflows/`: lo crea la Fase 6 |
| Ramas y entornos | Gitflow (ADR 0010): los tickets entran a `develop` y solo `release/*` y `hotfix/*` llegan a `main`. Estrategia B (Spec 16, #204): `develop` despliega al entorno de prueba y `main` a producción, cada uno con su API en Render y su proyecto de Supabase; sin rama de staging |
| API | Render: dos Web Services, `cartio-api-dev` desde `develop` y `cartio-api` desde `main` (`develop` hasta #206), con su integración de Git y `GET /api/health` como health check |
| Web | Vercel, un solo proyecto (`cartio-web`): producción desde `main` (`cartio-arg.vercel.app` desde #206), `cartio-dev.vercel.app` para `develop` y una vista previa por PR. Las vistas previas se ven **sin login** (Hobby no permite miembros) y llevan `X-Robots-Tag: noindex` desde `proxy.ts`. El rewrite de `/api/*` va a la API de producción en Production y a la de prueba en Preview, siempre del mismo sitio (cookie `SameSite=Strict`) |
| Base | Supabase, `cartio-dev` (prueba) y `cartio-prod` (producción). Migraciones con drizzle-kit desde `apps/api/drizzle/` |
| Artefactos | No se publican imágenes ni paquetes: Render y Vercel construyen desde el commit |
| Dependencias de CI | `.github/dependabot.yml` ya actualiza npm y github-actions |

## 1. Reglas duras
- **Crear o cambiar un workflow, la configuración de Render o Vercel, o los secretos requiere confirmación** (AGENTS.md › Límites). Se propone el YAML completo y se espera el visto bueno.
- `permissions` mínimos: `contents: read` en el workflow y algo más solo en el job que lo use.
- Acciones de terceros fijadas por SHA completo con un comentario de versión; Dependabot las actualiza.
- `actions/checkout` con `persist-credentials: false`.
- Nunca `${{ github.event.* }}` ni otro dato controlable por un usuario dentro de `run:`: se pasa por `env:`.
- Los PRs de forks corren sin secretos. Nada de `pull_request_target` con checkout del PR.
- El CI no tiene credenciales de producción. Si un job aplica migraciones a Supabase, vive aparte y protegido (ver la referencia de deploy).
- **Las migraciones se aplican antes de que llegue el código que las necesita y son compatibles con la versión anterior.** El rollback de la app es un redeploy; la base se corrige hacia adelante.
- `timeout-minutes` en cada job y `concurrency` para que los PRs cancelen la ejecución anterior, sin cancelar nunca un deploy o una migración.

## 2. Flujo
```
PR del ticket ──► CI (agents:check, typecheck, lint, test, build) ──► vista previa de Vercel contra la API de prueba ──► revisión ──► squash a develop
develop ──► CI ──► Render despliega la API de prueba (health check) ──► prueba desde un celular
release/* o hotfix/* ──► PR a main ──► CI ──► Render despliega la API de producción ──► Vercel despliega la web ──► tag ──► PR de main a develop
migración nueva ──► base de prueba antes del merge a develop ──► base de producción antes del merge de la release (paso controlado)
problema ──► redeploy del deploy anterior en Render o Vercel
```

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/ci-and-security.md](references/ci-and-security.md) | Workflow de PR completo, check agregador, Testcontainers en el runner, seguridad de los workflows, tests flaky, protección de `main` y CODEOWNERS |
| [references/deploy-and-rollback.md](references/deploy-and-rollback.md) | Render, Vercel y sus vistas previas, migraciones a Supabase (job protegido o checklist manual), expand/contract, verificación después del deploy, rollback, antipatrones y Definition of Done |
