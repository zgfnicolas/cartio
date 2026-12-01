# Plan: tablero, etiquetas, milestones y relleno de los issues

Fecha: 2026-12-01 · Issue: #120 (spec #119) · Rama: `chore/120-tablero-etiquetas-y-milestones` · Estado: En revisión (faltan los pasos de la web de la Fase 4)

## Contexto
Hay 14 specs (#14–#27) y 81 tickets cargados como sub-issues, con sus dependencias, pero:
- todos tienen solo `ready-for-agent`, y los specs además `spec`;
- no hay milestones;
- el proyecto "Desarrollo de MVP" (#2) está vacío y no está vinculado al repo.

Decisiones del spec #119:
- reutilizar el proyecto #2;
- milestones por versión, con las semanas como campo de iteración;
- rellenar la prioridad, pero no el tamaño;
- el tipo va como etiqueta, porque los *Issue Types* solo existen en organizaciones.

**Casi todo este ticket cambia GitHub, no el repo.** En el repo quedan el script que aplica el relleno (para poder repetirlo), este plan y el CHANGELOG. Cada fase que cambia GitHub corre primero en simulación y se aplica con OK.

## Diseño

### Etiquetas
| Etiqueta | Color | Descripción |
|---|---|---|
| `tipo:feat` | `1D76DB` | Funcionalidad nueva |
| `tipo:fix` | `D73A4A` | Corrección de un error |
| `tipo:docs` | `0075CA` | Documentación |
| `tipo:chore` | `BFD4F2` | Herramientas, configuración, CI o dependencias |
| `tipo:refactor` | `C5DEF5` | Cambio interno sin cambiar el comportamiento |
| `tipo:test` | `BFDADC` | Tests |
| `spec` | `5319E7` | Ya existe: issue padre con sus tickets como sub-issues |
| `ticket` | `D4C5F9` | Una porción entregable de un spec: una rama, un plan y un PR |
| `area:api` | `0E8A16` | `apps/api` |
| `area:web` | `2EA44F` | `apps/web` |
| `area:shared` | `7FD99A` | `packages/shared` |
| `area:db` | `006B75` | Esquema, migraciones y seed |
| `area:infra` | `5A6B7A` | CI, despliegue, Docker y herramientas del monorepo |
| `area:docs` | `C2E0C6` | `docs/`, ADR y guías |
| `needs-triage` | `FBCA04` | Hay que clasificarlo |
| `needs-info` | `F9D0C4` | Falta información de quien lo abrió |
| `ready-for-agent` | `0E8A16` | Ya existe: listo para que lo tome un agente |
| `ready-for-human` | `C2E0C6` | Lo tiene que hacer una persona |
| `wontfix` | `FFFFFF` | Ya existe: no se va a hacer |
| `recortable` | `FF9F1C` | Sale primero si no llega el tiempo (roadmap) |
| `dependencias` | `EDEDED` | PRs de Dependabot |

**Etiquetas por defecto de GitHub:**
| Etiqueta | Qué se hace |
|---|---|
| `bug` | Se pasa a `tipo:fix` y se borra |
| `documentation` | Se pasa a `tipo:docs` y se borra |
| `enhancement` | Se pasa a `tipo:feat` y se borra |
| `duplicate`, `good first issue`, `help wanted`, `invalid`, `question` | Se borran: no tienen issues |
| `accessibility` | **Se mantiene:** sirve para RNF-05 (accesibilidad) |

### Milestones
- `v0.2.0 · MVP`, que vence el 2026-12-20: todo lo de las tres semanas del roadmap. Es la versión que libera el #108.
- `v1.0`, sin fecha: lo que está en "Próximo" del roadmap, más lo que se recorte.

### Proyecto #2 → "Cartio"
- **Título:** "Cartio". Se vincula a `zgfnicolas/cartio`.
- **Status:** Backlog, Listo, En curso, En revisión, Hecho. Se reemplazan las opciones en inglés; el proyecto está vacío, así que no se pierde nada.
- **Prioridad:** P0, P1, P2, con descripción. Reemplaza al campo `Priority`.
- **Tamaño:** se mantiene (XS–XL), vacío.
- **Semana:** campo de iteración nuevo, de 7 días.
  - Semana 1: 2026-11-30 al 2026-12-06.
  - Semana 2: 2026-12-07 al 2026-12-13.
  - Semana 3: 2026-12-14 al 2026-12-20.
- **Vistas:** la API de GitHub no permite crearlas, así que se arman en la web con los pasos de la Fase 4.

## Tabla de relleno (revisar antes de aplicar)

**Reglas:**
- Todo issue abierto lleva su nivel (`spec` o `ticket`), su tipo, su área, `ready-for-agent` (ya lo tiene) y el milestone `v0.2.0 · MVP`.
- **Semana** según el roadmap: semana 1 base, semana 2 producto, semana 3 cierre.
- **Prioridad:**
  - P0: lo de la semana 1, porque es el camino crítico;
  - P2: lo recortable;
  - P1: el resto.
- **Status:** Backlog.

### Specs
| # | Spec | Tipo | Área | Semana | Prioridad |
|---|---|---|---|---|---|
| 14 | Base del proyecto | chore | api, infra | 1 | P0 |
| 15 | Cuentas y autenticación (API) | feat | api | 1 | P0 |
| 16 | Comercios y menú (API) | feat | api | 2 | P1 |
| 17 | Sellos y Modo caja (API) | feat | api | 2 | P1 |
| 18 | Recompensas y canjes (API) | feat | api | 2 | P1 |
| 19 | Reseñas y moderación (API) | feat | api | 2 | P1 |
| 20 | Favoritos y métricas (API) | feat | api | 2 | P2 |
| 21 | Web base y cuenta | feat | web | 1 | P0 |
| 22 | Web de descubrimiento y ficha | feat | web | 2 | P1 |
| 23 | Web del cliente | feat | web | 2 | P1 |
| 24 | Web del comercio y administración | feat | web | 2 | P1 |
| 25 | Mapa y cercanía | feat | api, web | 2 | P1 |
| 26 | Asistente de IA | feat | api, web | 3 | P1 |
| 27 | Cierre de la demo | chore | infra | 3 | P1 |
| 119 | Tablero, etiquetas y milestones | chore | infra | 1 | P1 |

### Tickets
Valores por defecto de cada spec: **tipo `feat`**, el área del spec, la semana del spec y la prioridad P1 (P0 si es de la semana 1). Abajo van solo las **excepciones**:

| # | Ticket | Cambia | Motivo |
|---|---|---|---|
| 28 | Herramientas del monorepo | tipo `chore`, área `infra` | |
| 29 | Prueba del ADR 0012 | tipo `chore`, área `shared` | |
| 30 | Esqueleto de la API | área `api` | |
| 31 | Esqueleto desplegado | tipo `chore`, área `infra` | |
| 32 | Base transversal de la API | área `api` | |
| 33 | Infraestructura de tests de integración | tipo `test`, área `api` | |
| 2 | Tests de las restricciones de la base | tipo `test`, área `db`, **nivel `ticket`** | Sub-issue de #14, sin etiquetas hoy |
| 34 | Adaptador de mails | área `api` | |
| 40 | Perfil con foto | semana 2, P1 | No es camino crítico |
| 41 | Baja del usuario | semana 3, P2, `recortable` | Roadmap: semana 3 y recorte n.º 5 |
| 48 | Administración de comercios | semana 3 | Roadmap: semana 3 |
| 62 | Fotos de reseñas | P2, `recortable` | Recorte n.º 4 |
| 64 | Respuestas del dueño | P2, `recortable` | Recorte n.º 2 |
| 65 | Denuncias y moderación | semana 3 | Roadmap: moderación en la semana 3 |
| 66 | Denuncia automática al anular | semana 3 | Ídem |
| 67 | Favoritos | P2, `recortable` | Recorte n.º 3 |
| 68 | Métricas del dueño | semana 3, P2, `recortable` | Roadmap: semana 3 y recorte n.º 1 |
| 74 | Perfil y baja (web) | semana 3 | Mezcla: perfil más baja (recortable). Queda P1 y sin `recortable` |
| 78 | Favoritos en la web | P2, `recortable` | Recorte n.º 3 |
| 83 | Reseña con fotos, edición y borrado | — | Mezcla: las fotos son recortables, el resto no. Queda P1 |
| 84 | Denunciar una reseña | semana 3 | Moderación |
| 91 | Panel: reseñas, respuestas y métricas | semana 3 | Mayormente recortable, pero incluye las reseñas. Queda P1 |
| 92 | Administración de comercios en la web | semana 3 | Roadmap |
| 93 | Moderación en la web | semana 3 | Roadmap |
| 94 | API de cercanía | área `api` | |
| 95 | "Cerca tuyo" en la web | área `web` | |
| 96 | API del viewport del mapa | área `api` | |
| 97 | Mapa y "Cómo llegar" | área `web` | |
| 98 | Selector de ubicación en el mapa | área `web` | |
| 99–101 | Embeddings, herramientas y bucle del asistente | área `api` | |
| 102 | Pantalla del asistente | área `web` | |
| 103 | Lista fija de 20 preguntas | tipo `test`, área `api` | Es el set de evaluación |
| 104 | Seed de demo | tipo `chore`, área `db` | |
| 105 | CI en GitHub Actions | tipo `chore` | |
| 106 | Entorno de prueba | tipo `chore` | |
| 107 | E2E del guion | tipo `test` | |
| 108 | Ensayo y release v0.2.0 | tipo `chore` | |
| 120 | Tablero, etiquetas y relleno | tipo `chore`, área `infra` | Este ticket |
| 121 | Issues y PRs que se completan solos | tipo `chore`, área `infra` | |
| 122 | Documentación del tablero | tipo `docs`, área `docs` | |

### Issues cerrados
Entran al proyecto con Status "Hecho" y sus etiquetas de tipo y área. **No se les pone milestone ni Semana:** son trabajo previo al seguimiento.

| # | Tipo | Área |
|---|---|---|
| 1 | chore | db |
| 6 | docs | docs |
| 8 | docs | docs |
| 10 | docs | docs |
| 12 | feat | db |
| 109 | fix | db |
| 111 | docs | db |
| 113 | chore | infra |
| 117 | chore | infra |

Los PRs no se cargan a mano. Desde el #121, los PRs nuevos entran solos.

## Fases

### Fase 0 — Rama · Estado: Hecha
- [x] `chore/120-tablero-etiquetas-y-milestones` desde `develop` (`67a0f5e`).

### Fase 1 — Script de relleno · Estado: Hecha (en revisión)
- [x] `scripts/github/board-data.mjs`: los datos de este plan (etiquetas, milestones, campos y la tabla de relleno), como un módulo sin lógica.
- [x] `scripts/github/sync-board.mjs`:
  - calcula el estado deseado y lo compara con GitHub (`gh api` y GraphQL);
  - **por defecto solo muestra lo que cambiaría** (simulación);
  - con `--apply` lo aplica;
  - con `--step labels|milestones|project|items|views` corre un paso solo (`views` se sumó en la Fase 4);
  - es idempotente y **solo completa lo vacío**: no pisa un Status, una Semana, una Prioridad ni un milestone cambiados a mano, y nunca saca etiquetas.
- [x] `scripts/github/sync-board.test.mjs` (`node:test`, 9 tests): la función que arma el estado deseado cubre todos los issues, sin ninguno sin semana o prioridad. También verifica los recortables, las excepciones y los duplicados.
- [x] Verificación: `node --test "scripts/**/*.test.mjs"`, 55 tests en verde. La simulación contra GitHub muestra 109 issues con cambios y ningún issue abierto fuera de los datos.
- **Correcciones que salieron de la simulación:**
  - el tipo de un ticket es `feat` por defecto, no el de su spec (#30, #32 y #34 salían `chore`);
  - #120, #121 y #122 van en P1, porque no son camino crítico.

### Fase 2 — Etiquetas y milestones · Estado: Hecha (2026-12-01)
- [x] Simulación, revisión y `--apply` con OK:
  - 18 etiquetas creadas y `wontfix` actualizada;
  - `bug` pasó a `tipo:fix` (#109), `documentation` a `tipo:docs` (#8, #10, #111) y `enhancement` a `tipo:feat` (#12); las tres se borraron;
  - se borraron `duplicate`, `good first issue`, `help wanted`, `invalid` y `question`;
  - se crearon los milestones `v0.2.0 · MVP` (vence el 2026-12-20) y `v1.0`.

  Una segunda simulación sale vacía.
- **Hallazgo:** Dependabot creó solo las etiquetas `dependencies` y `javascript` con #115 y #116. Pasan al #121: configurar `labels` en `dependabot.yml` (`dependencias`, `tipo:chore`) y después borrar esas dos.

### Fase 3 — Proyecto y relleno · Estado: Hecha (2026-12-01)
- [x] Con OK:
  - el proyecto #2 se llama "Cartio" y está vinculado al repo;
  - Status en español;
  - `Priority` pasó a Prioridad (P0–P2) y `Size` a Tamaño;
  - se creó el campo Semana, con 3 iteraciones.
- [x] Con OK: los 109 issues tienen etiquetas, milestone y están cargados en el proyecto.
  - **Status:** 100 abiertos en Backlog y 9 cerrados en Hecho.
  - **Prioridad:** 21 en P0, 72 en P1 y 7 en P2 (los 6 recortables más el spec #20).
  - **Semana:** 25 en la 1, 53 en la 2 y 22 en la 3.

  Una segunda simulación da 0 cambios. El relleno tardó unos 12 minutos: cada llamada abre un proceso de `gh`.

### Fase 4 — Vistas y cierre · Estado: Hecha, salvo los pasos de la web
La API REST de Projects (`POST /users/{user}/projectsV2/{n}/views`) **crea** vistas con filtro, campos visibles y columna del tablero (`vertical_group_by`). No las edita ni las borra, y no configura las fechas del roadmap. Por eso se sumó el paso `views` al script: lista las vistas por GraphQL y crea solo las que faltan.

- [x] Con OK, `--step views --apply` creó:
  - **"Tablero":** board, columnas por Status, filtro `label:ticket is:open`;
  - **"Specs":** table, filtro `label:spec`, con Sub-issues progress, Status, Semana, Prioridad y Milestone;
  - **"Por semana":** board, columnas por Semana, filtro `label:ticket`;
  - **"Roadmap por semana":** roadmap, filtro `is:open`.

  Verificado por GraphQL.
- [ ] **En la web, con la persona dueña del proyecto** (https://github.com/users/zgfnicolas/projects/2):
  1. En "Roadmap por semana", elegir *Date fields* → **Semana** y guardar.
  2. Borrar las vistas de la plantilla: "Backlog", "Priority board", "Team items", "Roadmap" y "My items".
  3. Arrastrar "Tablero" al primer lugar.

  Quedan para la persona dueña del proyecto: la API no lo permite. El PR se abre igual, y este punto se cierra a mano.

Después:
- [x] `CHANGELOG.md` con la entrada.
- [x] `npm test` (19 tests), `npm run lint` y `npm run typecheck` en verde. `node --test "scripts/**/*.test.mjs"`, 65 tests en verde.
- [x] Evaluación con los seis agentes: no hubo hallazgos altos.
  - **Medios, resueltos:**
    - **Seguridad:** reemplazar las opciones de Status o Prioridad borra el valor de cada item. Ahora se reemplazan solo si nadie usa el campo; si no, el script avisa y no las toca.
    - **Arquitectura:** el script tenía `any` en los JSDoc. Ahora tiene tipos propios de lo que devuelve GitHub y `unknown` con cast en el borde.
    - **Tests:** faltaban tests de consistencia de los datos. Ahora verifican que cada excepción apunte a un ticket, que las semanas, prioridades y Status existan como opciones, que exista el milestone del MVP, que los nombres sean únicos, el formato de los colores y que las vistas usen campos que el proyecto tiene.
    - **Tests:** la regla "solo completa lo vacío" no tenía test. Ahora es la función pura `diffIssue`, con 5 tests.
  - **Medios, fuera de este ticket:**
    - **Documentación:** `/triage` usa `bug` y `enhancement`, que se borraron. El mapeo a `tipo:fix` y `tipo:feat` se sumó como criterio al #122, que arma `docs/agents/triage-labels.md`.
    - **Spec:** faltan los pasos de la web. Se justifica arriba.
  - **Bajos, resueltos:**
    - la cabecera aclara qué se sobrescribe (color y descripción de las etiquetas, descripción y vencimiento de los milestones);
    - la simulación muestra el valor anterior;
    - las etiquetas se agregan con `POST`, sin `PATCH` del arreglo completo;
    - un milestone o un campo que falta corta con un error claro;
    - los nombres de las mutaciones van explícitos;
    - se unieron los dos bloques JSDoc seguidos;
    - hay tests de herencia y de los issues cerrados.
  - **Bajos, sin cambios:**
    - **Prettier:** todavía no está instalado. Lo suma la Fase 1 del plan base, y desde ahí el hook formatea cada archivo que se edita.
    - **Idioma de los prefijos:** los prefijos de etiqueta son `tipo:` en español y `area:` (que se escribe igual en los dos idiomas, sin tilde, para que no haya problemas con filtros y URLs).
    - **Velocidad:** una llamada a `gh` por operación es lento (12 minutos), pero el script se usa pocas veces.
- [ ] Commit, push y PR.

## Fuera de alcance
- Lo que hace el #121: la automatización de PRs, los formularios de issue, las etiquetas de Dependabot y los workflows del proyecto.
- Lo que hace el #122: la documentación en CONTRIBUTING y en `docs/agents/`.
- Asignar personas y estimar el Tamaño.
