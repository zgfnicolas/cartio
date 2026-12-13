# Plan del #230 · Acelerar verificaciones locales (Vitest, lint y tests afectados)

Rama: `chore/230-acelerar-verificaciones-locales`. Base: `develop` (`dacd5c4`).
Issue: #230 · Tipo: `chore` (`area:infra`, `area:web`).

## Contexto y tiempos base medidos

Durante el cierre de `#86` medimos en Windows:
- `npm test -w apps/web`: **~156–162 s** (112 archivos, 1057 tests; Vitest reporta `Environment jsdom was created 112 times · ~190 s total, 43–44% of tracked time`). 22 de los 33 archivos `*.test.ts` corren sin navegador (`node`), mientras 10 usan APIs del navegador (`jsdom`) y `proxy.test.ts` usa `@vitest-environment node` bajo `forks` por compatibilidad de `next/server`.
- `npm run lint` (`eslint . && npm run format:check`): **~90 s** (recorre todo el monorepo con `projectService: true` aunque el ticket solo toque unos pocos archivos).
- `npm test` global intenta levantar Testcontainers en `apps/api` aunque el ticket sea 100 % `area:web`.

## Fases

### Fase 1 — Optimizar `apps/web/vitest.config.ts`
- Separar `apps/web/vitest.config.ts` en dos proyectos con aislamiento completo por archivo:
  - `node` (`pool: 'vmThreads'`): corre los 22 archivos `*.test.ts` puros en **~1,5 s**.
  - `jsdom` (`pool: 'forks'`): corre `*.test.tsx`, los 10 `browserUnitTests` y `proxy.test.ts`.
  - Ambos comparten `setupFiles: ['./test/setup.ts']` (MSW y cleanup).
- Medición real en Windows: `isolate: false` bajó a 94 s pero rompió 14 tests por fugas de `vi.mock`/`localStorage` entre archivos, y `threads` en `jsdom` subió a 299 s; manteniendo aislamiento total (`forks` + `vmThreads`), el salto grande de velocidad diaria viene de correr solo lo afectado en Fase 2 (ej. `cashier-screen.test.tsx` en **9,0 s**, `test:api:unit` en **36,3 s**).

### Fase 2 — Scripts rápidos sobre archivos cambiados (`scripts/run-changed.mjs` + `package.json`)
- Crear `scripts/run-changed.mjs` (y sus tests unitarios en `scripts/run-changed.test.mjs`) para recolectar archivos modificados, en stage o sin seguimiento respecto a `origin/develop` (con fallback automático a `develop`, error si se pasa otra ref inexistente, y `-c core.quotepath=false`), filtrarlos por extensión y ejecutar `eslint` o `prettier` solo sobre ellos (saliendo con `0` si no hay archivos coincidentes).
- Agregar en `package.json`:
  - `lint:changed` y `format:changed` (vía `scripts/run-changed.mjs`);
  - `test:web:changed` (`npm test -w apps/web -- --changed origin/develop --passWithNoTests`);
  - `test:api:unit` (`npm test -w apps/api -- --project unit`, sin Docker).
- Verificar `npm run test:scripts`, `format:changed`, `lint:changed`, `test:web:changed` y `test:api:unit`.

### Fase 3 — Documentar el flujo en dos niveles, evaluar y cerrar
- Actualizar `AGENTS.md`, `CONTRIBUTING.md`, `apps/web/README.md` y `.github/pull_request_template.md` con la verificación en dos niveles.
- Actualizar `CHANGELOG.md`.
- Correr `/evaluate` (los 6 agentes de revisión) y resolver o justificar hallazgos.
- Verificación final con los comandos rápidos (`test:scripts`, `format:changed`, `lint:changed`, `typecheck -w apps/web`, `agents:check`).

## Fuera de alcance
- Modificar los workflows de GitHub Actions (`#105`).
- Desactivar reglas de ESLint, TypeScript o tests existentes.
- Editar `.agents/skills/` o `.claude/settings.json` (se deja como seguimiento opcional si el usuario quiere sincronizar los agentes).
