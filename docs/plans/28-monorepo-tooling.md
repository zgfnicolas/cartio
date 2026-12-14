# Plan: herramientas del monorepo (formato, hooks, TypeScript y lint)

Fecha: 2026-12-01 · Issue: #28 (spec #14) · Ramas: `chore/28-herramientas-del-monorepo` (Fase 1, PR #125, mergeado) y `chore/28-hooks-de-git` (fases 2 a 6) · Estado: Fase 1 mergeada (#125); fases 2 a 6 en revisión

## Contexto
Estado al empezar el ticket (el 2026-12-01, antes de la Fase 1). El repo ya tenía la configuración escrita, pero no las herramientas:

| Pieza | Estado |
|---|---|
| `.editorconfig`: UTF-8, LF, 2 espacios, línea final, sin espacios al final | ✅ Existe |
| `.prettierrc.json`: comillas simples, punto y coma, ancho de 100, coma final | ✅ Existe, pero incompleto |
| `.gitattributes`: LF en Git, binarios y archivos generados | ✅ Existe |
| `.husky/` (`pre-commit`, `commit-msg`, `pre-push`) y `commitlint.config.mjs` | ✅ Existen, pero no se ejecutan |
| `scripts/hooks/format.mjs`, que formatea lo que edita un agente | ✅ Existe, pero no hace nada sin Prettier |
| Prettier, husky, lint-staged, commitlint, ESLint y `tsconfig.base.json` | ❌ **No están instalados** |
| `.prettierignore`, scripts `format`, config de lint-staged y `.vscode/settings.json` | ❌ No existen |
| `npm test` y `npm run lint` | ⚠️ Usan `--if-present`: dan verde aunque no corra nada |

Criterios del #28:
- lint, typecheck y test corren en todos los workspaces, y fallan si ninguno define el script;
- `tsconfig.base.json` estricto, con `noUncheckedIndexedAccess`;
- husky activo, con lint-staged, commitlint y el freno al push;
- los tests de `scripts/` entran en `npm test`;
- las versiones de las dependencias salen de `docs/stack.md`.

## Cómo funciona el estándar de formato
Cinco capas que aplican las mismas reglas:

```text
1. Editor     .editorconfig         Al escribir: sangría, fin de línea, UTF-8, línea final
2. Guardar    Prettier en el editor  Al guardar: formatea el archivo entero (.vscode/settings.json)
3. Agentes    scripts/hooks/format.mjs  Después de cada edición de un agente de IA
4. Commit     husky + lint-staged    Solo lo que está en el stage: prettier --write (y eslint --fix desde la Fase 4)
5. CI         prettier --check       Si algo llegó sin formato, el PR falla (ticket #105)
   Git        .gitattributes         Al guardar en Git, todo queda con LF, aunque se edite en Windows
```

**Quién manda en qué:**
- **Prettier** manda en el formato del código, y lee `.editorconfig` para la sangría y el fin de línea.
- **`.editorconfig`** cubre lo que Prettier no formatea y a los editores sin Prettier.
- **ESLint** se ocupa de errores de código, no de formato: `eslint-config-prettier` apaga sus reglas de estilo.

**Decisión:** 2 espacios, no tabs. Es lo que ya dice `.editorconfig`, el valor por defecto de Prettier y lo que usa el ecosistema (React, shadcn/ui, la documentación de TypeScript). Si alguien del equipo necesita tabs por accesibilidad, se cambia con `useTabs: true`.

## Versiones (verificadas el 2026-12-01)
Todas son las de `docs/stack.md`:
- tienen al menos un mes publicadas, salvo `concurrently`;
- ninguna tiene avisos de seguridad;
- ninguna tiene scripts de instalación, así que no se toca `allowScripts`.

| Paquete | Versión | Fase |
|---|---|---|
| prettier | 3.9.10 | 1 |
| husky | 9.1.7 | 2 |
| lint-staged | 17.6.0 | 2 |
| @commitlint/cli, @commitlint/config-conventional | 21.2.4 | 2 |
| eslint, @eslint/js | 10.14.0, 10.0.1 | 4 |
| typescript-eslint | 8.72.1 | 4 |
| eslint-config-prettier | 10.1.8 | 4 |
| concurrently | 10.0.7 (25 días el 2026-12-01: se instala desde el 2026-12-06, o la 10.0.6) | 5 |

Todas van en `devDependencies` de la raíz, con `--save-exact` (ya lo fija `.npmrc`). **Cada instalación se hace con OK.** Se revisa el diff de `package-lock.json` y se corre `npm install-scripts ls`, que tiene que quedar vacío.

## Fases
Un agente ejecuta una fase y se detiene para revisión.

### Fase 0 — Rama · Estado: Hecha
- [x] `chore/28-herramientas-del-monorepo` desde `develop` (`3aa238b`).

### Fase 1 — Formato: Prettier, EditorConfig y editor · Estado: Hecha (en revisión)
1. [x] Con OK: `npm install -D prettier@3.9.10`.
   - El lock suma solo `prettier`, del registro y sin dependencias propias;
   - `npm install-scripts ls` queda vacío y `npm audit --omit=dev` da 0.
2. [x] `.prettierrc.json` explícito: ancho 100, 2 espacios, sin tabs, punto y coma, comillas simples, coma final y LF.
3. [x] `.prettierignore` con lo generado o ajeno:
   - `package-lock.json`, `apps/api/drizzle/`, builds y reportes;
   - las copias generadas de `agents:sync`;
   - **las 28 skills de terceros** de `skills-lock.json`, más `impeccable`: se instalan con un hash, y formatearlas las haría ver modificadas;
   - **la configuración de los agentes** (`.claude/settings*.json`, `.codex/`, `.cursor/`, `.opencode/`, `opencode.json`, `.agents/hooks.json`), que AGENTS.md pide no tocar sin permiso;
   - `.impeccable/` y `skills-lock.json`.
   - **Decisión: Markdown (`*.md`) no se formatea con Prettier.** Prettier alinea las tablas con espacios, sin opción para desactivarlo. Los 154 `.md` crecían un 24 % (`docs/stack.md`, un 219 %), los agentes los cargan en cada sesión y editar una celda realineaba toda la columna en el diff. Los `.md` quedan con `.editorconfig`.
4. [x] `.editorconfig`: `[*.{bat,cmd,ps1}] end_of_line = crlf`, como en `.gitattributes`.
5. [x] Scripts `format` y `format:check` en la raíz.
6. [x] `.vscode/extensions.json` (Prettier, ESLint y EditorConfig) y `.vscode/settings.json`, solo con lo de formato. `.gitignore` deja pasar `settings.json`.
7. [x] `npm run format`: 28 archivos (`apps/api`, `scripts/` y `dependabot.yml`). Ninguno es de `.agents/`, así que no hace falta `agents:sync`.
   - [x] Commits separados: la configuración y el formateo solo (`20cb887`).
   - [ ] **`.git-blame-ignore-revs` después del merge.**
     - **El problema:** los PRs a `develop` se mergean con squash, que crea un commit nuevo con otro hash. Además, un squash del #28 entero mezclaría el formateo con ESLint, TypeScript y los hooks.
     - **La decisión (2026-12-01):** la Fase 1 va en **su propio PR** (`Refs #28`). Cuando se mergee, el hash de ese squash, que contiene solo la configuración de Prettier y el formateo, se agrega a `.git-blame-ignore-revs` en el primer commit de la Fase 2.
     - **La excepción:** el #28 queda con dos PRs, una excepción a "un ticket, un PR". El segundo PR lleva `Closes #28`.

**Verificación:**
- `npm run format:check` en verde;
- 76 tests de `scripts/` y 19 de `npm test` en verde;
- typecheck, `agents:check` y `db:check` en verde;
- el hook `scripts/hooks/format.mjs` ya formatea lo que se edita (lo hizo con `.vscode/extensions.json`).

**Incidente:**
- **Qué pasó:** un comando de shell para editar este plan tenía backticks dentro de comillas dobles, y bash ejecutó los fragmentos como comandos. Uno corrió `npm install -D 3.9.10`, que dejó `prettier` como un enlace a una carpeta local inexistente (`file:3.9.10`). No se descargó ni ejecutó código de terceros.
- **Cómo se corrigió:** reinstalando `prettier@3.9.10` desde el registro. El lock volvió a apuntar al registro, con su `integrity`, y `format:check` volvió a verde. Los demás fragmentos fallaron sin efecto.
- **Lección:** el texto con backticks se escribe con las herramientas de edición, no con `node -e "…"` en bash.

### Fase 2 — Hooks de Git: husky, lint-staged y commitlint · Estado: Hecha (en revisión)
**Rama:** `chore/28-hooks-de-git` empezó apilada sobre la rama de la Fase 1, mientras el PR #125 seguía abierto. Después del merge se pasó a `develop` (paso 0).

0. Primer commit de la fase:
   - [x] `.git-blame-ignore-revs` con el hash del squash del PR #125 (`0ee90db`).
     - **El rebase:** con OK, la rama se pasó a `develop` con `git rebase --autostash --onto develop chore/28-herramientas-del-monorepo`. El `--autostash` guarda aparte `.impeccable/hook.cache.json`, que no se commitea, y lo devuelve intacto.
     - **La verificación:** la línea 49 de `apps/api/src/db/database-url.ts` aparece como `0ee90db` con `git blame --ignore-revs-file ""`, y como `b83bc04`, su autor real, ignorando el formateo.
   - [x] Con OK, se corrigió la skill `git-workflow-engineering` (`references/git-patterns.md` y `SKILL.md`): el ejemplo de lint-staged ya no formatea `md`. Se corrió `npm run agents:sync`, y `agents:check` da al día.
1. [x] Con OK: `npm install -D husky@9.1.7 lint-staged@17.6.0 @commitlint/cli@21.2.4 @commitlint/config-conventional@21.2.4`.
   - Suma 76 paquetes, casi todos de commitlint, todos del registro;
   - ninguno tiene scripts de instalación ni está `deprecated` (77 revisados en el registro);
   - `npm audit --omit=dev` da 0.
2. [x] Script `"prepare": "husky"`: `core.hooksPath` queda en `.husky/_`. No se corrió `husky init`.
3. [x] lint-staged en `package.json`, por ahora solo con Prettier. **Lo reemplazó la Fase 4**, que suma ESLint:
   ```json
   "lint-staged": { "*.{ts,tsx,js,mjs,cjs,json,css,yml,yaml}": "prettier --write" }
   ```

**Verificación (2026-12-01), sin commits de prueba:**
- [x] **lint-staged:** con un archivo de prueba en el stage, `{b:1,c:"dos"}` quedó `{ b: 1, c: 'dos' }`. El archivo se sacó del stage y se borró.
- [x] **commitlint:** rechaza `arreglo cosas` (`subject-empty`, `type-empty`) y acepta `chore(infra): activa husky, lint-staged y commitlint`.
- [x] **pre-push:** con un destino `refs/heads/develop` sale con "No se pushea directo a develop: abrí un PR." (código 1); con una rama de ticket sale con 0.
- **Ojo:** commitlint exige un encabezado de 72 caracteres como máximo. Desde ahora, un commit con un título más largo se rechaza en local.

### Fase 3 — TypeScript base · Estado: Hecha (en revisión)
1. [x] `tsconfig.base.json` en la raíz con lo común a todo el monorepo:
   - `target` ES2024, `module`/`moduleResolution` `nodenext`;
   - estricto: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns` y `noFallthroughCasesInSwitch`;
   - módulos: `verbatimModuleSyntax` e `isolatedModules`;
   - `forceConsistentCasingInFileNames`: el equipo usa Windows y se despliega en Linux;
   - `skipLibCheck`.
2. [x] `apps/api/tsconfig.json` extiende la base y deja solo lo propio de la API: `types: ["node"]`, el type stripping de Node 26 (`allowImportingTsExtensions`, `rewriteRelativeImportExtensions` y `erasableSyntaxOnly`) y `noEmit`. La configuración de build sale del ADR 0012 (#29). La web va a sumar el DOM y `moduleResolution: bundler` cuando se arme (#69).
3. [x] `package.json` mínimos en `apps/web` (`@cartio/web`) y `packages/shared` (`@cartio/shared`), con `private`, `"type": "module"` y `engines`. `npm install` los registra como workspaces: el lock suma solo los dos enlaces, sin dependencias.
4. [x] Después de la evaluación: `apps/web/tsconfig.json` y `packages/shared/tsconfig.json` mínimos, que extienden la base, para cumplir el criterio "extendido por cada workspace".
   - Mientras no tengan `src/`, `tsc` da TS18003 ("No inputs were found") en esas carpetas.
   - No afecta a `npm run typecheck`, porque ninguno de los dos define ese script.
   - Lo propio de cada uno lo suman #69 y #29.

**Verificación (2026-12-01):**
- [x] `npm run typecheck` en verde. `tsc --showConfig` muestra que la API hereda todas las reglas de la base.
- [x] **El typecheck detecta errores de verdad:** con un archivo de prueba, marcó `list[0]` como `number | undefined` (`noUncheckedIndexedAccess`) y una función sin `return` final (`noImplicitReturns`). El archivo se borró.
- [x] Pasan los 19 tests de `npm test` y los 76 de `scripts/`, además de `db:check` y `format:check`.

### Fase 4 — ESLint · Estado: Hecha (en revisión)
1. [x] Con OK: `npm install -D eslint@10.14.0 @eslint/js@10.0.1 typescript-eslint@8.72.1 eslint-config-prettier@10.1.8`.
   - Suma 89 paquetes, todos del registro;
   - ninguno tiene scripts de instalación ni está `deprecated` (96 revisados en el registro);
   - `npm audit --omit=dev` da 0.
2. [x] `eslint.config.mjs` plano, con `defineConfig` y `globalIgnores`:
   - **`@eslint/js` recomendado** para todo;
   - **TypeScript:** `recommendedTypeChecked` con `projectService`, más `no-explicit-any`, `no-floating-promises`, `no-misused-promises` y `consistent-type-imports` como error;
   - **`.mjs` de la raíz:** reglas de JavaScript, sin tipos, con las globales de Node declaradas a mano para no sumar el paquete `globals`;
   - **`eslint-config-prettier`** al final;
   - **ignora** lo generado, lo de terceros y la configuración de los agentes (`.agents/`, `.claude/`, `.codex/`, `.cursor/`, `.opencode/`, `.impeccable/`, `apps/api/drizzle/`).
   - **`node:test`:** `describe` e `it` devuelven promesas que el runner espera. En vez de apagar `no-floating-promises`, se declaran como llamadas seguras con `allowForKnownSafeCalls`.
3. [x] Scripts:
   - **raíz:** `"lint": "eslint . && npm run format:check"`, una sola pasada sobre todo el monorepo, incluido `scripts/`, que no es un workspace. Así, `npm run lint` corre ESLint y Prettier, como dice AGENTS.md;
   - **`apps/api`:** `"lint": "eslint ."`, para lintear solo la API.

   El ítem 3 de la Fase 5 ("`npm run lint` corre también `format:check`") queda hecho acá.
4. [x] lint-staged: `*.{ts,tsx,js,mjs}` pasa por `eslint --fix --no-warn-ignored` y Prettier; `*.{cjs,json,css,yml,yaml}`, solo por Prettier.
5. [x] **El código existente tenía 16 errores, todos corregidos sin cambiar comportamiento:**
   - **14 de `no-floating-promises`** en `database-url.test.ts` (`describe` e `it` de `node:test`): se resolvieron con `allowForKnownSafeCalls`;
   - **2 de `no-useless-assignment`** en `scripts/agent-guard/guard.mjs` y `scripts/github/sync-dependencies.mjs`: un `let x = ''` que el `try` y el `catch` reasignan siempre. Ahora es `let x;`, con su tipo en JSDoc. Los tests del guardia pasan.

**Verificación (2026-12-01):**
- [x] `npm run lint` en verde, con ESLint y `format:check`.
- [x] **ESLint detecta errores de verdad:** con un archivo de prueba, marcó `any` (`no-explicit-any`), un `return` de `any` (`no-unsafe-return`) y una promesa sin esperar (`no-floating-promises`). El archivo se borró.
- [x] **lint-staged frena un commit con errores:** con un `.mjs` de prueba que tenía una variable sin usar, `eslint --fix` falló y lint-staged dejó todo como estaba. El archivo se borró, y las demás modificaciones quedaron intactas.
- [x] Pasan los 76 tests de `scripts/` y los 19 de `npm test`.

### Fase 5 — Scripts de la raíz · Estado: Hecha (en revisión)
1. [x] `test` y `typecheck` ya no usan `--if-present`.
   - **El problema:** sacar `--if-present` no alcanzaba. `npm run <x> --workspaces` sin esa opción falla si **cualquier** workspace no define el script, y `apps/web` y `packages/shared` todavía no definen ninguno.
   - **La solución:** `scripts/run-workspaces.mjs`:
     - corre el script en los workspaces que lo definen y **falla si ninguno lo define**;
     - lee los workspaces de los patrones del `package.json` de la raíz;
     - llama al CLI de npm con Node (`npm_execpath`), sin shell, así funciona igual en Windows;
     - tiene 3 tests en `run-workspaces.test.mjs`.
   - **`lint`** ya no delega en los workspaces: corre `eslint .` sobre todo el repo (Fase 4).
   - **`build`** sigue con `--if-present`: ningún workspace compila todavía, y lo ajusta el ticket que arme el build.
2. [x] `"test:scripts": "node --test \"scripts/**/*.test.mjs\""`, y `npm test` lo corre primero: `npm run test:scripts && node scripts/run-workspaces.mjs test`.
3. [x] `npm run lint` corre también `format:check`: hecho en la Fase 4.
4. [x] Con OK: `concurrently@10.0.6`, no la 10.0.7.
   - **Por qué:** la 10.0.7 tenía 25 días, y la política pide un mes. La 10.0.6 tiene 54 días y las mismas dependencias.
   - **Revisión:** suma 9 paquetes del registro, ninguno `deprecated`, sin avisos ni scripts de instalación.
   - **`docs/stack.md`** quedó actualizado.

**Verificación (2026-12-01):**
- [x] `npm test` corre 79 tests de `scripts/` y los 19 de `apps/api`.
- [x] `npm run typecheck` corre en `apps/api`.
- [x] `npm run lint` pasa.
- [x] Un script que no define ningún workspace falla: "Ningún workspace define el script "build" (workspaces: @cartio/api, @cartio/web, @cartio/shared)", con código 1.

### Fase 6 — Documentación y cierre · Estado: Hecha (en revisión)
- [x] `CONTRIBUTING.md` › Estándares de código › **Formato y editor**:
  - la tabla de las cinco capas;
  - las extensiones recomendadas y los hooks de Git (con el tope de 72 caracteres de commitlint);
  - `git config core.autocrlf false` y `git config blame.ignoreRevsFile .git-blame-ignore-revs`, una vez por clon (también en "Entorno de desarrollo");
  - qué hacen `format`, `lint`, `typecheck` y `test`.

  La sección "Tests" aclara que `npm test` corre también los de `scripts/`.
- [x] `docs/stack.md`: las 11 `devDependencies` de la raíz coinciden con lo instalado (verificado con un script). `concurrently` quedó en 10.0.6, con su nota.
- [x] `CHANGELOG.md`: una entrada por fase.
- [x] `npm test`, `npm run lint` y `npm run typecheck` en verde; evaluación con los seis agentes (sin hallazgos altos; los medios, resueltos: tests de `run()`, `tsconfig.json` en web y shared, el plan, el plan base y dos skills que seguían con `--if-present`); push y PR con `Closes #28`.

## Fuera de alcance
- `prettier-plugin-tailwindcss`, que ordena las clases de Tailwind: se decide al armar la web (#70).
- El CI que corre `format:check`, lint y tests: ticket #105.
- El ADR 0012 (cómo se compilan la API y `packages/shared`): ticket #29. Ahí se suman los `exports` de `packages/shared` y su configuración de build; hoy su `package.json` es mínimo y no tiene código.
- La configuración de TypeScript propia de la web (DOM, `moduleResolution: bundler`): ticket #69. Su `tsconfig.json` de este ticket solo extiende la base.

## Riesgos
- **El formateo inicial toca muchos archivos.** Va en un commit solo, ignorado por `git blame`. Conviene mergearlo rápido para que las ramas abiertas no choquen.
- **Hooks más estrictos:** un commit que no pasa el formato o commitlint se rechaza en local. `--no-verify` lo saltea, pero el CI (#105) lo vuelve a revisar.
