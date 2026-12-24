# Patrones de Git para Cartio

Referencia de [git-workflow-engineering](../SKILL.md). Monorepo npm (`apps/api`, `apps/web`, `packages/shared`), Gitflow (`develop` por defecto, `main` solo para releases y hotfixes), desarrollo en Windows y despliegue en Linux (Render, Vercel). Crear o cambiar cualquiera de estos archivos en el repo es un cambio de configuración: proponelo y esperá confirmación.

---

## 1. Commits y ramas de Cartio

| Cambio | Rama | Commit |
|---|---|---|
| Funcionalidad | `feat/42-redemption-rewards` | `feat(canjes): agrega el pedido de canje` |
| Corrección de regla | `fix/57-day-visit-nocturna` | `fix(sellos): corrige el día de la visita en horario nocturno` |
| Ticket de herramientas | `chore/12-husky-commitlint` | `chore: configura husky, lint-staged y commitlint` |
| Esquema de la base | `feat/31-table-reviews` | `feat(db): agrega la tabla reviews con su migración` |
| Documentación | `docs/61-matriz-permisos` | `docs: actualiza la matriz de permisos del empleado` |
| Skills o reglas de agentes | `chore/70-skill-git` | `chore(agents): adapta la skill de git a gitflow` |
| Dependencia | `chore/75-update-zod` | `chore(deps): actualiza zod a 4.6.7` |
| Release | `release/v0.1.0` | `chore: versión 0.1.0`; merge commit a `main` + tag `v0.1.0` sobre ese merge; PR de `main` a `develop` |
| Hotfix | `hotfix/v0.1.1` | `fix(auth): corrige el refresh tras el redeploy`; merge commit a `main` + tag `v0.1.1` sobre ese merge; PR de `main` a `develop` |

Commit detallado:

```text
fix(sellos): corrige el día de la visita en horario nocturno

La visita se fechaba con el día UTC, así que entre las 21:00 y las 23:59
de Argentina contaba como el día siguiente y permitía dos visitas en la
misma noche. Ahora el día de negocio se calcula en America/Argentina/Buenos_Aires.

- Agrega el test "rn40 usa el día de Argentina a las 23:30".
- No cambia el esquema: la restricción única de RN-02 ya usaba business_date.

Closes #31
Refs: RN-02, RN-40
```

### `.gitmessage` (`git config commit.template .gitmessage`)

```text
# <tipo>[(scope)]: <presente indicativo en español, ≤ 72 caracteres, sin punto>
# Ej.: feat(sellos): agrega el escaneo del QR del comercio
#
# Por qué cambia y qué impacto tiene (no repitas el diff).
# Si toca una regla de negocio, citá su ID abajo.
#
# Closes #
# Refs: RN-
#
# Tipos: feat fix docs refactor test chore revert
# Scopes: api web shared db agents deps ci, o el término del glosario en español (sellos canjes resenas comercios menu asistente auth admin)
```

---

## 2. `.gitattributes` (falta en el repo)

```gitattributes
* text=auto eol=lf

*.bat text eol=crlf
*.cmd text eol=crlf
*.ps1 text eol=crlf

*.png   binary
*.jpg   binary
*.webp  binary
*.woff2 binary
*.pdf   binary

package-lock.json -diff linguist-generated
.claude/rules/**  linguist-generated
.claude/skills/** linguist-generated
apps/api/drizzle/meta/** linguist-generated
```

Al agregarlo con archivos ya commiteados: `git add --renormalize .` en un commit propio (`chore: normaliza finales de línea a lf`) y su SHA en `.git-blame-ignore-revs`. `.editorconfig` ya fija LF y no necesita cambios.

---

## 3. Hooks

### Base (Fase 1 del plan): husky + lint-staged

```sh
# .husky/pre-commit  (< 5 s)
npx --no-install lint-staged
```

```json
// package.json de la raíz
"lint-staged": {
  "*.{ts,tsx,js,mjs}": ["eslint --fix", "prettier --write"],
  "*.{cjs,json,css,yml,yaml}": "prettier --write"
}
```
El Markdown no pasa por Prettier: lo cubre `.editorconfig` (CONTRIBUTING › Estándares de código, `.prettierignore`).

### commit-msg: commitlint (versión en docs/stack.md)

```sh
# .husky/commit-msg
npx --no-install commitlint --edit "$1"
```

```js
// commitlint.config.mjs
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [2, 'always', ['feat', 'fix', 'docs', 'refactor', 'test', 'chore', 'revert']],
    'header-max-length': [2, 'always', 72],
    'subject-case': [0], // permite siglas en español: QR, JWT, RN-02
  },
};
```

### Propuesta (requiere confirmación)

- `gitleaks` en `pre-commit` (`gitleaks git --pre-commit --staged --redact`) y en el CI. Es un binario, no un paquete npm: en Windows se instala con `winget install gitleaks`.

### Nombre de rama: `scripts/check-branch-name.mjs`

En Node y no en `sh`, para que corra igual en PowerShell, Git Bash y el runner de Linux.

```js
import { execFileSync } from 'node:child_process';

const rama =
  process.env.GITHUB_HEAD_REF ||
  execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim();
const pattern =
  /^(main|develop|(release|hotfix)\/v\d+\.\d+\.\d+|(feat|fix|docs|refactor|test|chore)\/\d+-[a-z0-9]+(-[a-z0-9]+)*)$/;

if (!pattern.test(rama) || rama.length > 60) {
  console.error(`Nombre de rama inválido: ${rama}. Ej.: feat/42-escaneo-qr-local`);
  process.exit(1);
}
```

### pre-push: nunca a `main` ni a `develop`

```sh
# .husky/pre-push — solo mira el destino; no corre tests
while read -r _local _sha remote_ref _rsha; do
  case "$remote_ref" in
    refs/heads/main|refs/heads/develop)
      echo "No se pushea directo a ${remote_ref#refs/heads/}: abrí un PR." >&2
      exit 1 ;;
  esac
done
exit 0
```

Todo hook local se repite en el CI (`--no-verify` los saltea). El workflow lo arma [cicd-github-actions](../../cicd-github-actions/SKILL.md); el título del PR se valida ahí con el mismo patrón que los commits, pasándolo por `env:` y nunca con `${{ }}` dentro de `run:`.

---

## 4. `~/.gitconfig` recomendado (personal, no va al repo)

```ini
[init]
    defaultBranch = develop
[core]
    autocrlf = false
    longpaths = true        # Windows: rutas largas de node_modules
[pull]
    ff = only
[fetch]
    prune = true
[push]
    autoSetupRemote = true
[rebase]
    autoSquash = true
    autoStash = true
[merge]
    conflictStyle = zdiff3
[rerere]
    enabled = true
[diff]
    algorithm = histogram
[safe]
    bareRepository = explicit
```

Firma de commits opcional con SSH: `gpg.format = ssh`, `user.signingkey` con la clave pública y `commit.gpgsign = true`.

---

## 5. Chuleta de recuperación

| Situación | Comando |
|---|---|
| Descartar cambios de un archivo | `git restore <route>` |
| Sacar del stage sin perder ediciones | `git restore --staged <route>` |
| Corregir el último commit (sin pushear) | `git commit --amend` |
| Deshacer el último commit conservando cambios | `git reset --soft HEAD~1` |
| Deshacer un commit ya en `develop` o `main` | `git revert <sha>` → PR |
| Recuperar un commit perdido tras reset o rebase | `git reflog` → `git switch -c rescate <sha>` |
| Encontrar qué commit rompió un test | `git bisect start` → `git bisect bad` → `git bisect good <ref>` → `git bisect run npm test -w apps/api` |
| Arreglo urgente sin tocar el árbol actual | `git worktree add ../cartio-hotfix -b hotfix/vX.Y.Z origin/main` |
| Commiteé un `.env` o una clave | 1. Rotar ya (Supabase, claves de IA como Groq u OpenRouter, secreto JWT) · 2. Avisar al equipo · 3. Limpiar la historia con `git filter-repo`, coordinado |
| Choque de mayúsculas en Windows | `git mv agents.md tmp.md && git mv tmp.md AGENTS.md` |

- **Arreglo urgente en producción:** `hotfix/vX.Y.Z` desde `main` → PR a `main` → CI en verde → merge commit y tag → Render y Vercel despliegan solos → PR **de `main` a `develop`** con merge commit. Si no da el tiempo, rollback por redeploy (ver [cicd-github-actions](../../cicd-github-actions/SKILL.md)).
- **Migración rota ya aplicada en Supabase:** nunca `revert` del archivo de migración; nueva migración que corrige.

---

## 6. Definition of Done del flujo Git

- `.gitattributes` en el repo y finales de línea normalizados.
- husky + lint-staged corriendo en cada commit; lo mismo en el CI.
- `develop` como rama por defecto; `main` y `develop` protegidas: PR obligatorio, 1 aprobación, check del CI requerido, sin push directo ni force push.
- Squash para los PR a `develop`, merge commit para los de `main`, y borrado automático de ramas activados en GitHub.
- husky con `pre-commit`, `commit-msg` y `pre-push` (bloqueo de `main` y `develop`).
- Todo PR con el template completo, `CHANGELOG.md` al día y `Refs: RN-xx` cuando toca una regla.
