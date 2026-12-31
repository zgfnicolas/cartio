# Cómo contribuir

## Entorno de desarrollo

Requisitos: Node 26 (LTS, con [nvm](https://github.com/nvm-sh/nvm): `nvm use` lee `.nvmrc`) y Docker.

1. Copiar `apps/api/.env.example` a `apps/api/.env` y `apps/web/.env.example` a `apps/web/.env`, y completar los valores. Los secretos reales nunca se suben. En local, `DATABASE_URL` es opcional: sin ella, la API se conecta a la base de Docker.
2. `docker compose up -d` levanta PostgreSQL con PostGIS y pgvector (puerto 5432, o `DB_PORT`), pgAdmin (http://localhost:5050) y Mailpit (http://localhost:8025).
3. `npm ci` (también activa los hooks de Git). En Windows, una vez por clon: `git config core.autocrlf false` y `git config blame.ignoreRevsFile .git-blame-ignore-revs` (ver Estándares de código › Formato y editor).
4. `npm run db:migrate && npm run db:seed`
5. `npm run dev`

Si `docker compose up -d` falla con `ports are not available` o `bind: An attempt was made to access a socket in a way forbidden by its access permissions`, el puerto 5432 está ocupado o Windows lo reservó (`netsh interface ipv4 show excludedportrange protocol=tcp` lo muestra). Primero probá liberarlo con `net stop winnat` y `net start winnat` en una PowerShell como administrador. Si sigue fallando, usá otro puerto. Se cambia en un solo lugar:

1. Copiá `.env.example` de la raíz del repo a `.env`, en la misma carpeta (no se sube), y poné `DB_PORT=5433`. Lo toman Docker Compose, drizzle-kit, el seed y la API.
2. `docker compose up -d` y `npm run db:migrate`. drizzle-kit muestra a qué base se conecta (`localhost:5433/cartio`).

Si definiste `DATABASE_URL` en `apps/api/.env`, esa cadena gana sobre `DB_PORT`: borrala o ajustá su puerto.

Para cambiar la base: se edita el esquema en `apps/api/src/db/schema/`, se genera la migración con `npm run db:generate -- --name <cambio>`, se revisa el SQL (`.agents/rules/migrations.md`) y se aplica con `npm run db:migrate`. `npm run db:check` confirma que el esquema y las migraciones coinciden. Nunca `drizzle-kit push`.

Para probar la cámara y el GPS desde un celular hace falta HTTPS: ver la sección "La cámara y el GPS" en docs/sad.md.

## Idiomas y nombres

Lo que ejecuta la máquina va en inglés; lo que lee una persona, en español rioplatense con voseo (ADR 0009). La tabla completa está en `AGENTS.md`. El nombre en inglés de cada término del dominio sale de [GLOSSARY.md](GLOSSARY.md); si falta un término, se agrega ahí antes de usarlo en el código.

## Specs, tickets y planes

- **Spec:** un issue con la plantilla "Spec" (etiqueta `spec`). Describe un objetivo completo: historias, reglas de negocio, fuera de alcance.
- **Ticket:** un sub-issue del spec, con la plantilla "Ticket". Es una porción que se puede entregar y revisar sola, con criterios de aceptación y sus dependencias ("bloqueado por #N").
- **Bloquear solo por código.** Un ticket queda bloqueado por otro solo si usa código que el otro escribe, para que el equipo trabaje en paralelo (spec #119):
  - **Datos para probar:** salen de los fixtures de los tests de integración (#33), que insertan directo en la base usuarios, comercios, membresías, productos, visitas y sellos. Nunca se espera al endpoint que los crea.
  - **Forma de una respuesta:** sale del esquema Zod en `packages/shared` (ADR 0011). Lo escribe **el primero que lo necesita**, back o front, y el otro lo reutiliza. La web trabaja con MSW sobre ese esquema, así que no espera a la API.
  - **Integración:** la API valida cada respuesta contra el esquema compartido en sus tests. Si el esquema cambia, el PR actualiza también su handler de MSW. El E2E del guion de la demo prueba todo junto.
  - **Dos tickets en el mismo módulo** avanzan en paralelo: se mergean de a uno y el segundo actualiza su rama. Es un conflicto de merge, no un bloqueo.
- **Un ticket = un issue = una rama = un plan = un PR.** El plan del ticket vive en `docs/plans/<n°-issue>-<slug-en-inglés>.md` (por ejemplo `docs/plans/42-scan-merchant-qr.md`), se commitea en la misma rama y el PR muestra el plan y el código juntos.
- Los planes grandes se dividen en fases; un agente ejecuta una fase por vez y se detiene para revisión.

## Flujo de trabajo (Gitflow)

| Rama | Sale de | Entra a | Para qué |
|---|---|---|---|
| `main` | — | — | Producción. Render y Vercel despliegan desde acá. Protegida |
| `develop` | `main` | — | Integración. Es la rama por defecto en GitHub. Protegida. Desde la Fase 6 se despliega al entorno de prueba (ADR 0010, `docs/deployment.md`) |
| `<tipo>/<n°>-<descripción>` | `develop` | `develop` (squash) | Un ticket |
| `release/vX.Y.Z` | `develop` | `main` (merge commit); después, PR de `main` a `develop` (merge commit) | Cortar una versión: CHANGELOG y arreglos de último momento |
| `hotfix/vX.Y.Z` | `main` | `main` (merge commit); después, PR de `main` a `develop` (merge commit) | Un arreglo urgente en producción |

1. **Rama del ticket:** `<tipo>/<n°-issue>-<descripción>`, con la descripción en español, en minúsculas, kebab-case, sin tildes ni `ñ` y de 60 caracteres como máximo. Ejemplos: `feat/42-escaneo-qr-local`, `fix/57-dia-visita-medianoche`, `docs/61-roles-empleado`.
2. **Commits** con [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/):
   ```text
   <tipo>(<scope>): <descripción>

   <cuerpo opcional: el porqué y el impacto>

   Closes #42
   Refs: RN-02, RN-40
   ```
   - **Tipo**, en inglés: `feat`, `fix`, `docs`, `refactor`, `test`, `chore` y `revert`.
   - **Scope**, en español y opcional: el término del dominio según el glosario (`sellos`, `canjes`, `resenas`, `comercios`, `asistente`), o `api`, `web`, `shared`, `db`, `ci`, `deps` o `agents`.
   - **Descripción**, en español, en presente y en tercera persona (`agrega`, `corrige`), sin punto final y de 72 caracteres como máximo. Ejemplo: `feat(sellos): agrega el escaneo del QR del comercio`.
   - **Footer**, con las palabras que reconoce GitHub, que son en inglés: `Closes #N` cierra el issue al mergear en `develop`. Si el cambio toca una regla, `Refs: RN-xx`.
   - commitlint valida el formato en el hook `commit-msg`.
3. **PR** hacia `develop` con el template completo. Antes de abrirlo, corré `/evaluate` (agentes de evaluación) y resolvé lo que reporte.
4. **Para mergear** hacen falta 1 aprobación y el CI en verde. El squash usa el título del PR como commit, así que el título sigue el mismo formato. La rama se borra al mergear.
5. **Release**, cuando se publica lo acumulado en `develop`:
   1. Rama desde `develop`: `git switch develop && git pull --ff-only` y después `git switch -c release/vX.Y.Z`.
   2. Cortar el CHANGELOG (skill `release`): "Sin publicar" pasa a `## [X.Y.Z] - AAAA-MM-DD`. Commit `chore: versión X.Y.Z`.
   3. `git push -u origin release/vX.Y.Z` y PR **a `main`**.
   4. Merge a `main` con **Create a merge commit**.
   5. Tag sobre el merge commit de `main`, recién después del merge: `git switch main && git pull --ff-only` (solo para etiquetar; en `main` no se commitea), luego `git tag -a vX.Y.Z -m "Versión X.Y.Z"` y `git push origin vX.Y.Z`.
   6. PR **de `main` a `develop`**.
   7. Merge a `develop` con **Create a merge commit**, y borrar la rama de release con el botón de GitHub.
6. **Hotfix**, para un arreglo urgente en producción:
   1. Rama **desde `main`**: `git switch main && git pull --ff-only` y después `git switch -c hotfix/vX.Y.Z`.
   2. Arreglo (`fix(scope): …`) y CHANGELOG cortado a mano como `X.Y.Z`, igual que el paso 5 de la skill `release` (que solo cubre `release/*`).
   3. PR **a `main`** y merge con **Create a merge commit**.
   4. Tag `vX.Y.Z` sobre el merge commit de `main`.
   5. PR **de `main` a `develop`**, con merge commit, y borrar la rama.

**Tipo de merge por PR:**

| PR | Merge |
|---|---|
| ticket → `develop` | Squash |
| `release/*` → `main` | Merge commit |
| `hotfix/*` → `main` | Merge commit |
| `main` → `develop` | Merge commit |

**Por qué la vuelta sale de `main` y no de la rama de release:**
- La release o el hotfix tienen commits propios (el corte del CHANGELOG, algún arreglo) que `develop` no tiene hasta que vuelven.
- Volviendo desde `main`, `develop` también recibe el merge commit de `main`, y GitHub no la muestra "behind".
- Si se vuelve desde la rama de release, cada rama queda con un merge commit vacío que la otra no tiene. Es lo que pasó en `v0.1.0`.

El tag no va en la rama de release: marca el commit exacto que llegó a producción, que es el merge commit de `main`. Los tags no viven en las ramas, así que no hay que llevarlos a `develop`.

Nadie hace push directo a `main` ni a `develop`. GitHub lo impide con la protección de ramas, y el hook `pre-push` lo frena antes en la máquina de cada uno.

## Dependencias (política de versiones)

La lista de lo que usamos, con su versión y motivo, está en [docs/stack.md](docs/stack.md). Esta sección dice cómo se elige.

- Node 26.x (LTS activa); `engine-strict` en `.npmrc` impide instalar con otra versión.
- **Versiones conocidas:** la última versión estable de una línea mayor madura, publicada hace al menos un mes y con mantenimiento activo. Nunca `beta`, `rc`, `alpha` ni `next`. Una mayor nueva se adopta después de que pasaron unos meses y de leer su guía de migración.
- **Excepción por seguridad:** un aviso de seguridad manda sobre la antigüedad. Si la única versión sin el aviso es más nueva, se usa esa y se anota en `docs/stack.md`.
- **Avisos:** se miran en `npm audit` **y** en los security advisories de GitHub del paquete. El endpoint de avisos de npm no siempre está al día.
- **`deprecated`:** un paquete marcado `deprecated` se reemplaza. Hay una sola excepción: una dependencia transitiva de una decisión de un ADR (como la de drizzle-kit 0.31), que se anota en `docs/stack.md`.
- **Paquetes abandonados** (sin releases ni actividad en más de un año) no se agregan, salvo una **librería terminada**: sin avisos abiertos, con peers compatibles con las versiones del proyecto y con la justificación en `docs/stack.md`. Los que ya estén se revisan en cada release.
- `save-exact=true`: versiones exactas, sin `^` ni `~`. El `package-lock.json` va siempre en el repo; el CI y Render instalan con `npm ci`.
- **Instalación cerrada** (`.npmrc`, detalle en [docs/stack.md](docs/stack.md) › Instalación):
  - solo paquetes del registro de npm: sin dependencias de Git ni por URL;
  - los install scripts se aprueban por versión en `allowScripts`, con `npm install-scripts approve <paquete>`, después de leer qué ejecutan;
  - npm no instala versiones con menos de 3 días. Para un parche de seguridad urgente, `--min-release-age=0`, anotado en el PR.
- Cada paquete se instala en el workspace que lo usa: `npm i jose -w apps/api`. Las herramientas comunes van en la raíz.
- Antes de agregar un paquete, ver si la plataforma ya lo resuelve (`fetch`, `crypto.randomUUID`, `Intl`).
- Dependabot propone actualizaciones una vez por semana contra `develop`, con versiones publicadas hace al menos 30 días (90 para una mayor; 7 días para las GitHub Actions). Las actualizaciones de seguridad no esperan, siempre que el repo tenga activas *Dependabot alerts* y *Dependabot security updates*. Una mayor que el proyecto todavía no puede usar se ignora con una regla `ignore` en `.github/dependabot.yml`, con su motivo y su condición de salida en `docs/stack.md` (hoy, TypeScript 7). Desde la semana 2 del MVP se congelan las versiones: solo se aceptan parches de seguridad.

## Estándares de código

### Formato y editor
Las mismas reglas se aplican en cinco momentos:

| Cuándo | Qué | Configuración |
|---|---|---|
| Al escribir | Sangría, fin de línea, UTF-8, línea final | `.editorconfig` |
| Al guardar | Prettier formatea el archivo | `.vscode/settings.json` |
| Cuando un agente edita | Prettier formatea el archivo editado | `scripts/hooks/format.mjs` |
| Al hacer commit | lint-staged corre `eslint --fix` y Prettier sobre lo que está en el stage; commitlint valida el mensaje | `.husky/`, `package.json` › `lint-staged`, `commitlint.config.mjs` |
| En el PR | `npm run lint` (ESLint y `format:check`) | CI (#105) |

- **Formato:** 100 columnas, 2 espacios, comillas simples, punto y coma, coma final y LF (`.prettierrc.json`). `.prettierignore` deja afuera lo generado, las skills de terceros y la configuración de los agentes.
- **Markdown no pasa por Prettier:** Prettier alinea las tablas con espacios y agranda los documentos que cargan los agentes. Lo cubre `.editorconfig`.
- **Editor:** abrí el repo con las extensiones recomendadas de `.vscode/extensions.json` (Prettier, ESLint y EditorConfig). Sirve para VS Code, Cursor y Antigravity.
- **Hooks de Git:** se activan solos con `npm ci` o `npm install` (script `prepare`).
  - Un commit con errores de lint o con un mensaje fuera de Conventional Commits se rechaza en local. Eso incluye un encabezado de más de 72 caracteres.
  - El push directo a `main` o `develop` también se rechaza.
- **Git en Windows, una vez por clon:**
  ```bash
  git config core.autocrlf false                            # .gitattributes ya normaliza a LF
  git config blame.ignoreRevsFile .git-blame-ignore-revs    # git blame saltea los commits de solo formato
  ```
- **Comandos:**
  - `npm run format` formatea todo (`format:changed` solo lo modificado respecto a `origin/develop`);
  - `npm run lint` corre ESLint y `format:check` sobre todo el monorepo (`lint:changed` solo sobre lo modificado);
  - `npm run test:web:changed` corre los tests de `apps/web` afectados respecto a `origin/develop` y `npm run test:api:unit` corre los unitarios de `apps/api` sin Docker;
  - `npm run build`, `npm run typecheck` y `npm test` corren en los workspaces que definen el script, y **fallan si ninguno lo define** (`scripts/run-workspaces.mjs`).
  - Verificación en dos niveles: comandos acotados durante cada fase del ticket y verificación del workspace afectado antes de abrir el PR (la corrida completa del monorepo va en CI y antes de cada release).

### Código
- TypeScript estricto (`tsconfig.base.json`, que extiende cada workspace), sin `any`: ESLint lo rechaza, igual que las promesas sin `await` ni `catch`. Nombres: camelCase para variables y funciones, PascalCase para componentes y tipos, kebab-case para archivos.
- La API sigue la arquitectura en capas por módulo descrita en `AGENTS.md` y `docs/sad.md`.

## Base de datos

- El esquema vive en `apps/api/src/db/schema/`, con tablas y columnas en inglés. Los cambios se hacen con `drizzle-kit generate`, que crea la migración en `apps/api/drizzle/`.
- Nunca se edita una migración aplicada y nunca se usa `drizzle-kit push` contra Supabase.
- Todo cambio de esquema actualiza `docs/data_model.md` en el mismo PR.

## Tests

- `npm test` corre los tests de `scripts/` (el guardia, el sync de los agentes, `run-changed` y los scripts del tablero) y los de cada workspace: unitarios e integración. Los de integración usan un PostgreSQL real con Testcontainers. Para iterar rápido sin Docker: `npm run test:api:unit` y `npm run test:web:changed`. Para ver los mails sin enviarlos: `npm run mail:preview -w apps/api`.
- Todo PR con lógica nueva incluye tests **en el mismo ticket**: unitarios y de servicio siempre, y de integración con Testcontainers cuando la regla la garantiza la base. El título de cada test va en español, y los de reglas de negocio citan el ID: `rn02 rechaza la segunda visita del día`.
- `npm run test:e2e -w apps/web` corre los tests de Playwright: verifican, de 320 a 1440 px, que las pantallas públicas no se desborden a lo ancho, y que las públicas y con sesión sean accesibles (axe, un `h1`, 44 px). Compila la web, usa el Chrome instalado y simula la API, sin Docker. Correlo si el ticket toca el layout o el marcado de alguna pantalla; todavía no corre en CI (#105).
- Pendiente (#107): un único E2E que recorra el guion de `docs/demo-script.md`.

## Documentación

Si el cambio modifica una regla de negocio, un rol, el modelo de datos o la arquitectura, se actualiza el documento de `docs/` en el mismo PR. Cada decisión técnica importante lleva un ADR nuevo en `docs/adr/` (copiar `0000-template.md`), con el nombre de archivo en inglés.

## Trabajo con agentes de IA

- El equipo usa Claude Code, Antigravity, Codex, Cursor y OpenCode.
- Instrucciones comunes: `AGENTS.md`. Claude Code las importa desde `CLAUDE.md`; Antigravity las lee directamente y suma `GEMINI.md`.
- Las reglas, los skills y los agentes se escriben una sola vez en `.agents/rules/`, `.agents/skills/` y `.agents/agents/`. `npm run agents:sync` genera:
  - `.claude/rules/`, `.claude/skills/` y `.claude/agents/` (Claude Code; Cursor también lee esos agentes);
  - `.codex/agents/` (Codex) y `.opencode/agents/` (OpenCode).

  Los generados no se editan a mano. Las cinco herramientas leen `.agents/skills/` directamente: no hace falta copiar los skills a sus carpetas.
- **Guardia de agentes** (`scripts/agent-guard/`): un hook revisa cada comando y cada edición antes de ejecutarla.
  - **Bloquea siempre:** el push a `main` o `develop`, `drizzle-kit push`, `docker compose down -v`, los `.env`, las migraciones y el lockfile.
  - **Pide confirmación:** commit, push, PR, migraciones, dependencias y la configuración de CI, Docker o de los agentes.
  - **En Codex y Cursor**, commit, push y PR los hace una persona.

  Para no depender de que el hook corra, lo crítico se repite como reglas fijas en `.claude/settings.json`, `.codex/rules/cartio.rules`, `.cursor/cli.json` y `opencode.json`. Los tests se corren con `node --test "scripts/**/*.test.mjs"`.
- **Permisos de cada herramienta:** Claude Code, Codex, Cursor y OpenCode los toman del repo. En Antigravity son personales: copiá las reglas de `docs/antigravity-settings.example.json` a `~/.gemini/antigravity-cli/settings.json`; el hook de `.agents/hooks.json` sí viene con el repo. En Codex, aprobá los hooks una vez con `/hooks`.
- **Antes de abrir un PR**, `/evaluate` corre en paralelo los seis agentes de evaluación de solo lectura (reglas de negocio, arquitectura, tests, seguridad, spec y documentación) y arma un informe con veredicto.
- **Una vez por persona:** `/setup-matt-pocock-skills` configura GitHub Issues para `/to-spec`, `/to-tickets` y `/triage`.
- Si el agente se equivoca por falta de contexto, además de arreglar el código se corrige la causa: `AGENTS.md`, una regla, un skill, un agente o el guardia.
