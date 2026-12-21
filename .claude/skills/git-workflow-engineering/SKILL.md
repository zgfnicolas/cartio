---
name: git-workflow-engineering
description: >-
  Flujo Git de Cartio (Gitflow, ADR 0010: develop como rama por defecto, main solo para
  release/* y hotfix/*, ambas protegidas) — un ticket = un issue = una rama = un plan = un PR;
  ramas <tipo>/<n°-issue>-<descripción-en-español>, plan en docs/plans/<n°>-<slug-en-inglés>.md,
  Conventional Commits con tipo en inglés y scope y descripción en español según GLOSSARY.md,
  footers Closes #N y Refs: RN-xx, squash a develop y merge commit a main con tag, husky con
  pre-commit, commit-msg y pre-push, finales de línea Windows↔Linux, secretos y recuperación
  (revert, reflog, bisect, worktree). Usala siempre que crees una rama, escribas un commit o
  el título de un PR, cortes un release o un hotfix, configures hooks, o haya que deshacer
  algo en Git, aunque el pedido solo diga "commiteá", "subilo", "mergeá" o "la cagué con git".
---

# Flujo Git de Cartio

Mandan `AGENTS.md`, `CONTRIBUTING.md` (secciones "Specs, tickets y planes" y "Flujo de trabajo"), el ADR 0010 y el plan activo en `docs/plans/`. Si esta skill y esos documentos se contradicen, ganan ellos: detenete y avisá.

**Principio:** cada línea de `main` se puede rastrear hasta su motivo: el issue, el plan o la regla RN-xx. Una regla de Git que no reduce riesgo ni mejora esa trazabilidad, sobra.

> [!CAUTION]
> `git commit`, `git push`, abrir o mergear un PR, `git reset`, `git rebase`, `git checkout`/`switch`, borrar ramas y todo lo que reescriba historia se hace **solo con confirmación humana explícita**, en cada ocasión. Antes de cualquiera, mirá `git status`. Nunca hagas push directo a `main` ni a `develop`.

## 1. Ramas (Gitflow)

| Rama | Sale de | Entra a | Merge |
|---|---|---|---|
| `main` | — | — | Producción; solo recibe releases y hotfixes |
| `develop` | `main` | — | Integración; rama por defecto en GitHub |
| `<type>/<n°>-<descripción>` | `develop` | `develop` | Squash |
| `release/vX.Y.Z` | `develop` | `main`; después, PR de `main` a `develop` | Merge commit en los dos + tag `vX.Y.Z` sobre el merge de `main` |
| `hotfix/vX.Y.Z` | `main` | `main`; después, PR de `main` a `develop` | Merge commit en los dos + tag `vX.Y.Z` sobre el merge de `main` |

- **Rama de ticket:** `<type>/<n°-issue>-<descripción>`, con la descripción en español, minúsculas, kebab-case, sin tildes ni `ñ` y de 60 caracteres como máximo. Ejemplos: `feat/42-escaneo-qr-local`, `fix/57-day-visit-medianoche`, `chore/63-husky-commitlint`.
- **Un ticket = un issue = una rama = un plan = un PR.** El plan va en `docs/plans/<n°>-<slug-en-inglés>.md` (por ejemplo `docs/plans/42-scan-merchant-qr.md`) y se commitea en la misma rama.
- Ramas cortas, de 1 a 3 días. Si un ticket crece, se parte en otro sub-issue del spec.

## 2. Commits

```text
<tipo>(<scope>): <descripción>

<cuerpo opcional: el porqué y el impacto, no el diff>

Closes #42
Refs: RN-02, RN-40
```

- **Tipo**, en inglés: `feat`, `fix`, `docs`, `refactor`, `test`, `chore` y `revert`. CI, dependencias y configuración van como `chore` (`chore(ci): ...`, `chore(deps): ...`).
- **Scope**, en español y opcional: el término del dominio según `GLOSSARY.md` (`stamps`, `redemptions`, `reviews`, `merchants`, `menu`, `assistant`, `auth`, `admin`), o `api`, `web`, `shared`, `db`, `ci`, `deps` o `agents`. El scope es el término en español aunque la carpeta sea `stamps/`: el glosario los une.
- **Descripción**, en español, en presente indicativo y en tercera persona (agrega, corrige, elimina), de 72 caracteres como máximo y sin punto final.
- **Footer** con las palabras que entiende GitHub, en inglés: `Closes #N` cierra el issue al mergear en `develop`, porque es la rama por defecto. Si toca una regla, `Refs: RN-xx`, igual que en los tests.
- **Cuerpo** en todo cambio no trivial.
- **Commits de Claude Code**: terminan con la línea `Co-Authored-By:` que indique el sistema.

Lo que cambia junto, va en el mismo commit:

| Si el cambio toca… | Incluí en el mismo commit/PR |
|---|---|
| `apps/api/src/db/schema/` | la migración generada en `apps/api/drizzle/` (creada con confirmación) y `docs/data_model.md` |
| una regla, un rol o la arquitectura | el documento de `docs/` correspondiente (y un ADR si es una decisión nueva) |
| un término del dominio nuevo | `GLOSSARY.md` |
| `.agents/rules/` o `.agents/skills/` | las copias regeneradas con `npm run agents:sync` (el CI corre `agents:check`) |
| una dependencia (con confirmación) | `package.json` del workspace, `package-lock.json` y `docs/stack.md` |
| algo visible para usuarios o del equipo | la entrada en `CHANGELOG.md`, sección `[Sin publicar]` |

Una migración ya aplicada nunca se edita ni se reescribe en la historia: se corrige con una migración nueva.

## 3. Pull requests e integración

1. **Antes de abrir el PR:** `npm test`, `npm run lint` y `npm run typecheck` en verde, y `/evaluate` corrido.
2. **PR de un ticket** hacia `develop`. Completá `.github/pull_request_template.md` entero; el cuerpo lo arma la skill [pr](../pr/SKILL.md). Lleva `Closes #<n°>` y el link al plan.
3. **El título del PR** sigue el formato de un commit: con squash se convierte en el commit de `develop`.
4. **Mantené la rama al día** con `git fetch && git rebase origin/develop`. `git push --force-with-lease` **solo si la rama es tuya**; si la comparte otra persona, `git merge origin/develop`.
5. **PR ideal:** 400 líneas como máximo, sin contar lo generado (`package-lock.json`, `.claude/`, migraciones).
6. **Release:**
   1. `release/vX.Y.Z` desde `develop`;
   2. cortar el `CHANGELOG.md` con la skill [release](../release/SKILL.md);
   3. PR a `main` con merge commit (sin squash);
   4. tag `vX.Y.Z` sobre el merge commit de `main`, recién después del merge (`git tag -a vX.Y.Z -m "Versión X.Y.Z"` y `git push origin vX.Y.Z`);
   5. PR **de `main` a `develop`** con merge commit, nunca desde la rama de release, y borrar la rama.

   Volver desde la rama de release deja a cada rama con un merge commit vacío que la otra no tiene: `develop` queda "1 ahead, 1 behind" de `main`, como pasó en `v0.1.0`.
7. **Hotfix:**
   1. `hotfix/vX.Y.Z` desde `main`, con el arreglo y el CHANGELOG cortado a mano como `X.Y.Z` (como el paso 5 de la skill [release](../release/SKILL.md));
   2. PR a `main` con merge commit;
   3. tag `vX.Y.Z` sobre ese merge;
   4. PR **de `main` a `develop`** con merge commit.
8. **Tipo de merge:** squash solo para ticket → `develop`; merge commit para `release/*` → `main`, `hotfix/*` → `main` y `main` → `develop`.
9. **Confirmación:** cada commit, push, PR, tag y borrado de rama se hace con la confirmación del usuario, pedida cada vez (AGENTS.md › Límites). Las ramas se borran con el botón de GitHub al mergear.

## 4. Hooks, multiplataforma y secretos

- **Hooks con husky:**
  - `pre-commit`: lint-staged con Prettier y ESLint (el Markdown no pasa por Prettier);
  - `commit-msg`: commitlint con Conventional Commits;
  - `pre-push`: rechaza el push a `main` y `develop` y solo mira el nombre de la rama, sin correr tests.

  `--no-verify` los saltea, así que el CI repite lint, typecheck, tests y `agents:check`, y GitHub protege `main` y `develop`.
- **Windows↔Linux:** el equipo desarrolla en Windows, y Render y Vercel corren Linux.
  - `.editorconfig` ya fija LF; falta `.gitattributes` (`* text=auto eol=lf`).
  - `core.autocrlf=false` y `core.longpaths=true`.
  - Nunca dos archivos que difieran solo en mayúsculas: `agents.md` y `AGENTS.md` chocan en Windows.
- **Secretos:** `.gitignore` bloquea `.env` y `.env.*` salvo `.env.example`. Un secreto commiteado se **rota primero** (Supabase, las claves de IA como Groq u OpenRouter, JWT) y después se limpia: borrarlo en un commit nuevo no alcanza.
- **Historia pública:** en `main`, `develop` o una rama compartida, se deshace con `git revert <sha>`.

## 5. Delegación

| Necesidad | Skill |
|---|---|
| Workflows de CI, protección de ramas, CODEOWNERS, deploy y rollback | [cicd-github-actions](../cicd-github-actions/SKILL.md) |
| `package.json`, `.npmrc`, husky/lint-staged, Dependabot | [js-project-configuration](../js-project-configuration/SKILL.md) |
| Cuerpo del PR | [pr](../pr/SKILL.md) |
| Revisar una rama contra estándares y spec | [code-review](../code-review/SKILL.md) |
| Cortar una versión en `CHANGELOG.md` | [release](../release/SKILL.md) (solo con `/release`) |

Archivos listos (`.gitattributes`, `.gitmessage`, hooks, `commitlint.config.mjs`, script de nombre de rama, `~/.gitconfig`), ejemplos de commits de Cartio, chuleta de recuperación y Definition of Done: [references/git-patterns.md](./references/git-patterns.md).
