# Plan: endurecer la instalación de dependencias y documentar sus excepciones

Fecha: 2026-12-01 · Issue: #113 · Rama: `chore/113-endurece-instalacion-de-dependencias` · Estado: En revisión (PR abierto)

## Contexto
El análisis del 2026-12-01 comparó cada versión de `docs/stack.md` con el registro de npm y con la base de avisos. Ninguna tiene avisos, ninguna está `deprecated` y ninguna es beta ni RC. El problema no son las versiones sino la instalación:

- **npm 11.20** (el que trae Node 26.13.1) acepta dependencias de Git y por URL (`allow-git = all`, `allow-remote = all`).
- **Los install scripts sin aprobar se ejecutan igual**, solo con un aviso:
  - `argon2@0.45.2`
  - `esbuild@0.18.20`, `esbuild@0.25.12` y `esbuild@0.28.2`
- **No hay cooldown** de versiones nuevas, ni en npm ni en Dependabot.
- **Los 4 avisos moderados de `npm audit`** son GHSA-67mh-4wv8-2f99:
  - vienen de `esbuild@0.18.20`, que trae `@esbuild-kit/core-utils` desde `drizzle-kit@0.31.11`;
  - solo afectan a `esbuild serve`, que drizzle-kit no usa;
  - `npm audit --omit=dev` da 0.
- **Faltan dos decisiones** que la arquitectura necesita: cómo leer la cookie del refresh (ADR 0004) y qué sirve `/api/docs` (ADR 0011).

**Objetivo:** cerrar la instalación (fuentes, scripts y cooldown) y dejar escritas las excepciones y las decisiones, sin agregar dependencias.

## Decisiones
| Tema | Decisión | Descartado y por qué |
|---|---|---|
| Fuentes de paquetes | `allow-git=none` y `allow-remote=none` explícitos en `.npmrc` | Confiar en el default: en npm 11.20 es `all` |
| Install scripts | `allowScripts` fijado por versión y `strict-allow-scripts=true` | `--ignore-scripts` global: rompe `argon2` |
| Cooldown en npm | `min-release-age=3` | 30 días: haría fallar las excepciones de seguridad ya documentadas (`express-rate-limit 8.7.5`, 13 días; `vite 8.3.8`, 21 días) |
| Cooldown en Dependabot | npm: 30 días, 90 para mayores. Acciones: 7 | Sin cooldown: propone versiones del mismo día |
| Aviso de esbuild | Se acepta y se documenta, con la condición de salida "drizzle-kit 1.0 estable" | `npm audit fix --force`: baja drizzle-kit a la 0.18.1. `overrides` a esbuild 0.25: rompe el rango `~0.18.20` de `@esbuild-kit/core-utils` |
| Cookie del refresh | Función propia que busca la cookie por nombre y valida el valor con Zod (formato fijo, base64url) | `cookie-parser` 1.4.7: 784 días sin releases. `cookie` 2.0.2: válida, pero suma una dependencia para leer un solo valor |
| `/api/docs` | Devuelve solo el JSON del OpenAPI 3.1 | `swagger-ui-express` 5.0.1: 914 días sin releases, y `swagger-ui-dist` trae `@scarf/scarf`, con un `postinstall` que manda telemetría. `@scalar/express-api-reference`: 0.x, publica todos los días. Además, un script de terceros servido en el mismo origen que la cookie podría llamar a `/api/v1/auth/refresh` |
| nodemailer | Excepción por seguridad: toda versión ≥ 10.4.1 tiene menos de un mes | — |
| Paquetes sin releases en más de un año | Se admiten si son librerías terminadas: sin avisos abiertos, con peers compatibles y con la justificación en `docs/stack.md` | — |

Esta tarea no implementa código de la API. La función de la cookie va en la Fase 4 del plan base y `/api/docs` en la Fase 3; acá solo queda la decisión.

## Permisos que pide cada fase
AGENTS.md › Límites pide confirmación cada vez para:
- dependencias y `package.json`: Fase 1;
- configuración de CI: Fase 2, por `dependabot.yml`;
- configuración de los agentes: Fase 4;
- `git switch`, commit, push y PR.

Las fases 1 y 2 tocan archivos de configuración: se muestra el diff y se espera el OK antes de aplicarlo. Un agente ejecuta una fase y se detiene para revisión.

## Fases

### Fase 0 — Rama · Estado: Hecha
- [x] Con permiso: `git switch develop && git pull --ff-only`, después `git switch -c chore/113-endurece-instalacion-de-dependencias`. Se creó desde `9e93662`.
- [x] `.impeccable/hook.cache.json` está modificado en `develop` y no es parte de este ticket: se deja afuera de los commits.

### Fase 1 — `.npmrc` y `allowScripts` (cambios 1 y 2) · Estado: Hecha (en revisión)
**Archivos:** `.npmrc` y `package.json` de la raíz. `package-lock.json` solo si npm lo cambia; en ese caso, el diff se revisa.

1. [x] `.npmrc`:
   ```ini
   engine-strict=true
   save-exact=true
   # Supply chain: npm 11.20 trae estos permisos abiertos por defecto
   allow-git=none
   allow-remote=none
   strict-allow-scripts=true
   min-release-age=3
   fund=false
   ```
2. [x] `npm install-scripts approve argon2 esbuild --dry-run`, para ver qué escribiría. **En npm 11.20, este `--dry-run` escribe `package.json` igual:** no confiar en él; revisar con `git diff`.
3. [x] `npm install-scripts approve argon2 esbuild`. Ya lo había escrito el `--dry-run`; npm respondió "Nothing to approve". Resultado esperado en el `package.json` de la raíz (lo genera npm, no se escribe a mano):
   ```json
   "allowScripts": {
     "argon2@0.45.2": true,
     "esbuild@0.18.20": true,
     "esbuild@0.25.12": true,
     "esbuild@0.28.2": true
   }
   ```
   Si npm escribe las entradas sin versión, se repite con `--allow-scripts-pin`.

**Verificación (2026-12-01, Node 26.13.1, npm 11.20.0):**
- [x] `npm install-scripts ls`: "No packages with unreviewed install scripts".
- [x] Con permiso: `npm ci` terminó sin avisos de install scripts. Quedan solo los dos `deprecated` de `@esbuild-kit/*`, la excepción del ADR 0003. `package-lock.json` no cambió.
- [x] `npm install github:sindresorhus/is -w apps/api --dry-run` falla con `EALLOWGIT`.
- [x] `npm config get` da `min-release-age=3`, `allow-git=none`, `allow-remote=none` y `strict-allow-scripts=true`.
- [x] `argon2` hashea y verifica.
- [x] `npm test` (19 tests), `npm run typecheck` y `npm run lint` en verde. Ningún workspace tiene todavía script de lint.
- [x] `npm run db:check` (drizzle-kit, con esbuild): "Everything's fine".
- [x] `npm audit --omit=dev`: 0 vulnerabilidades.

**Riesgo:**
- Si Render o el CI corren un npm sin soporte de `allowScripts`, las claves nuevas se ignoran sin romper nada.
- En el primer PR de Dependabot que suba `argon2` o `drizzle-kit`, la instalación va a fallar hasta aprobar la versión nueva. Es intencional, y se anota en `docs/stack.md`.

**Cómo se revierte:** se sacan las líneas de `.npmrc` y el bloque `allowScripts`.

### Fase 2 — Cooldown de Dependabot (cambio 3) · Estado: Hecha (en revisión)
**Archivo:** `.github/dependabot.yml`.

- [x] En el bloque `npm`, después de `open-pull-requests-limit`:
  ```yaml
      cooldown:
        default-days: 30        # CONTRIBUTING: "publicada hace al menos un mes"
        semver-major-days: 90   # CONTRIBUTING: una mayor nueva, "después de unos meses"
  ```
- [x] En el bloque `github-actions`:
  ```yaml
      cooldown:
        default-days: 7
  ```
- [ ] El cooldown no frena las actualizaciones de seguridad. Confirmar con el dueño del repo que *Settings › Code security › Dependabot security updates* está activado. Es configuración de GitHub y la cambia una persona.
  - **Relevado el 2026-12-01 con `gh api`: las dos opciones están apagadas.** `automated-security-fixes` da `enabled: false` y `vulnerability-alerts` responde 404, o sea que las alertas también están apagadas. Sin las alertas, Dependabot no avisa de vulnerabilidades y el cooldown deja pasar 30 días sin ninguna red. Hay que activar primero *Dependabot alerts* y después *Dependabot security updates*.

**Verificación:** el archivo es YAML válido, y la pestaña *Insights › Dependency graph › Dependabot* no muestra errores de configuración después del merge.

**Riesgo:** ninguno para el código. Cambia el ritmo de los PRs de Dependabot.

### Fase 3 — Documentación (cambios 4, 5 y 6) · Estado: Hecha (en revisión)
**Archivos:** `docs/stack.md`, `CONTRIBUTING.md` y `CHANGELOG.md`.

- [x] `docs/stack.md`, fila de `drizzle-kit`:
  > Trae `@esbuild-kit/*` (`deprecated`) y `esbuild@0.18.20` con el aviso moderado GHSA-67mh-4wv8-2f99, que solo afecta a `esbuild serve`; drizzle-kit no lo usa y no llega a producción. Excepción del ADR 0003. Condición de salida: drizzle-kit 1.0 estable, con unos meses publicada.
- [x] `docs/stack.md`, fila de `nodemailer`:
  > Excepción por seguridad: toda versión ≥ 10.4.1 tiene menos de un mes. Se fija la última de 10.x el día de la instalación. Se carga con `import()` dinámico solo si el transporte es SMTP, así producción nunca la ejecuta.
- [x] `docs/stack.md`, notas de librerías terminadas:
  - `leaflet 1.9.4`: la línea 1.x es la final y la 2.0 sigue en beta;
  - `react-leaflet 5.0.0`: peers `react ^19` y `leaflet ^1.9`;
  - `qrcode.react 4.2.0`: sin dependencias y con peer `react ^19`.
- [x] `docs/stack.md`, sección API: decisión de la cookie del refresh (función propia con Zod, sin dependencia) y de `/api/docs` (solo el JSON).
- [x] `docs/stack.md`, "Descartados": `cookie-parser`, `swagger-ui-express` y `@scalar/express-api-reference`, con los motivos de la tabla de decisiones.
- [x] `docs/stack.md`, nueva sección "Instalación", que diga:
  - `.npmrc` cierra las fuentes y exige la allowlist de install scripts;
  - un paquete nuevo con install scripts se aprueba con `npm install-scripts approve <paquete>` en el mismo PR;
  - el piso de npm es de 3 días y el de Dependabot, de 30.
- [x] `CONTRIBUTING.md` › Dependencias, la regla de paquetes abandonados queda así:
  > **Paquetes abandonados** (sin releases ni actividad en más de un año) no se agregan, salvo una librería terminada: sin avisos abiertos, con peers compatibles con las versiones del proyecto y con la justificación en `docs/stack.md`. Se revisan en cada release.
- [x] `CONTRIBUTING.md` › Dependencias: una viñeta sobre `allowScripts` y `min-release-age`, con la excepción `--min-release-age=0` para un parche de seguridad urgente, anotada en el PR.
- [x] `docs/plans/2026-11-30_project-foundation.md`, Fase 1: una nota para revisar ese día los parches que salieron después del relevamiento:
  - `jose 6.2.19`, `vitest 5.1.2`, `react-router 8.5.3`, `msw 3.0.8`;
  - `testcontainers 12.2.2`, `@testing-library/user-event 14.6.13`, `typescript-eslint 8.72.2`;
  - `lint-staged 17.6.3`, `@types/node 26.6.11`, `@playwright/test 1.65.1`, `barcode-detector 3.2.5`.
- [x] `CHANGELOG.md` › `[Sin publicar]` › Agregado, tres viñetas:
  - la instalación cerrada (fuentes, `allowScripts`, cooldown de npm y de Dependabot);
  - lo que documenta `docs/stack.md`;
  - las decisiones sin dependencias nuevas (cookie del refresh y `/api/docs`).

  Quedaron separadas después de la evaluación.

**Verificación:** `npm run lint` en verde (Prettier sobre Markdown) y los links internos apuntan a archivos que existen.

### Fase 4 — Skill `js-project-configuration` (cambio 7) · Estado: Hecha (en revisión)
**Archivo fuente:** `.agents/skills/js-project-configuration/references/npm-and-supply-chain.md`. Las copias de `.claude/` y de las otras herramientas se regeneran, no se editan.

- [x] Reemplazar "allow-git=none y allow-remote=none ya son el default en npm 12: no los habilites" por: se declaran explícitos en `.npmrc` porque npm 11 los trae en `all`. También en la regla dura de `SKILL.md`.
- [x] Actualizar el bloque `.npmrc` de la referencia al de la Fase 1. Los comentarios van en su propia línea, con una tabla que explica cada clave.
- [x] Actualizar los comandos `npm approve-scripts` a los de npm 11.20: `npm install-scripts approve|deny|ls|prune`, con la advertencia del `--dry-run` y la nota de workspaces de la documentación de npm.
- [x] Cooldown de Dependabot de la referencia: de 3/14 a 30/90, como el del repo, con la condición de tener activadas las alertas de seguridad.
- [x] En `SKILL.md`, tabla "Lo que ya está fijado": la fila "Supply chain", que remite a la sección Instalación de `docs/stack.md`, y el cooldown en "Actualizaciones".
- [x] Con permiso: `npm run agents:sync` regeneró las dos copias de `.claude/skills/js-project-configuration/`; `npm run agents:check` da "Todo estaba al día".

**Verificación:** `npm run agents:check` en verde; `node --test "scripts/**/*.test.mjs"`, 46 tests en verde.

### Fase 5 — Cierre · Estado: Hecha (PR abierto)
- [x] `npm test`, `npm run lint`, `npm run typecheck` y `npm audit --omit=dev` en verde, después de la Fase 4 y otra vez después de las correcciones de la evaluación.
- [x] Evaluación: `/evaluate` solo lo puede lanzar una persona, así que se corrieron a mano sus seis agentes. Veredicto: "Faltan 4 cosas", sin hallazgos altos.
  - **Medios, resueltos:**
    - la skill `express-backend-engineering` usaba `cookie-parser`: se quitó del ejemplo de `app.ts` y del orden de middlewares;
    - `dependabot.yml` y CONTRIBUTING prometían que las actualizaciones de seguridad no esperan: ahora lo condicionan a que las alertas estén activas;
    - la decisión de la cookie del refresh no tenía reglas: ahora fija cookie duplicada, tamaño máximo de 4 KB, el valor fuera de los logs y `Path=/api/v1/auth`;
    - esta fase.
  - **Bajos, resueltos:**
    - la frase de "sin avisos" de `stack.md`;
    - los 7 días de GitHub Actions en `stack.md` y CONTRIBUTING;
    - la entrada del CHANGELOG, separada en tres viñetas;
    - la frase de la CSP en la skill de Express;
    - "solo JSON" en `/api/docs`, en `sad.md`, el ADR 0011 y la skill `api-engineering`.
  - **Bajos, para después** (ver "Pendientes que deja la evaluación").
- [x] Commits, con permiso cada uno (ver la tabla).
- [x] Con permiso: push de la rama y PR hacia `develop`.
  - Título: `chore(deps): endurece la instalación de dependencias`.
  - Cuerpo armado con la skill `pr`, con `Closes #113` y el link a este plan.
  - Se mergea con squash.
- [x] Este plan, con el estado de cada fase actualizado, va en la misma rama.

## Commits propuestos
| Fase | Mensaje |
|---|---|
| 1 | `chore(deps): exige aprobar los install scripts y cierra las fuentes de npm` |
| 2 | `chore(ci): agrega el cooldown de Dependabot` |
| 3 | `docs(deps): documenta las excepciones y decisiones de dependencias` |
| 4 | `chore(agents): corrige la skill de configuración para npm 11` |
| 5 | `docs(deps): resuelve las observaciones de la evaluación` |

Cada uno con el footer `Refs: #113` y la línea `Co-Authored-By` que corresponda. El squash final lleva `Closes #113`.

## Fuera de alcance
- Instalar las dependencias de las fases 1, 3 y 5 del plan base.
- El código de la cookie del refresh (Fase 4 del plan base) y de `/api/docs` (Fase 3).
- `lockfile-lint` y `npm audit signatures` en el CI: van en la Fase 6b, con el workflow.
- Congelar Dependabot (`open-pull-requests-limit: 0`) desde la semana 2 del MVP.

## Pendientes que deja la evaluación
| Pendiente | Dónde va |
|---|---|
| Activar *Dependabot alerts* y *Dependabot security updates* | Configuración de GitHub. La activa una persona, antes del merge o justo después |
| `"npm": ">=11.20"` en `engines`: un npm más viejo ignora sin avisar las claves nuevas de `.npmrc` | Fase 6b, después de confirmar qué npm usan Render y Vercel; con `engine-strict` el deploy podría fallar |
| En el CI: verificar `npm config get strict-allow-scripts`, `lockfile-lint` y `npm audit signatures`; fijar las acciones por SHA | Fase 6b |
| `/api/docs` con `Content-Type: application/json` y `nosniff`, y su fila en `docs/roles.md` | Fase 3 del plan base |
| Tests de las cuatro reglas de la cookie del refresh | Fase 4 del plan base |
| Test con `node:test` que verifique `.npmrc` y que `allowScripts` coincida con los paquetes del lock que tienen install scripts | Ticket aparte |
| La skill `express-backend-engineering` usa `cors` en su ejemplo, y `docs/sad.md` dice que no se habilita CORS en ningún entorno | Ticket aparte: la contradicción ya estaba antes de este cambio |
