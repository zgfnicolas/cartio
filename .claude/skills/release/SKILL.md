---
name: release
description: "Prepara una versión nueva de Cartio: rama release/vX.Y.Z, corte del CHANGELOG.md, PR a main, tag y vuelta a develop. Solo con /release."
disable-model-invocation: true
---

# Release

Se ejecuta solo cuando el usuario escribió `/release`. El flujo completo está en `CONTRIBUTING.md` › Flujo de trabajo, y en la skill `git-workflow-engineering`.

1. **Verde.** `git status` limpio, y `npm test`, `npm run lint` y `npm run typecheck` en verde desde la raíz (cubren todos los workspaces). Si algo falla, detenete y reportá la salida. Si un script todavía no existe en ningún workspace (el proyecto está en armado), decilo y seguí: no cuenta como fallo.
2. **Cambios.** Revisá las entradas bajo `## [Sin publicar]` en `CHANGELOG.md`. Si está vacío, detenete y preguntá.
3. **Versión.** Preguntá si el incremento es `major`, `minor` o `patch` (SemVer), a partir de la última versión del CHANGELOG (la primera es `0.1.0`).
4. **Rama.** `git switch develop && git pull --ff-only` y después `git switch -c release/vX.Y.Z`.
5. **CHANGELOG.** Mové las entradas de `[Sin publicar]` a una sección nueva `## [X.Y.Z] - AAAA-MM-DD` con la fecha de hoy (día de Argentina), y dejá `## [Sin publicar]` vacío arriba.
6. **Commit y PR a `main`.** Commit `chore: versión X.Y.Z`, push de la rama y PR **a `main`**. En el cuerpo del PR, recordá que se mergea con **Create a merge commit**, no con squash.
7. **Después del merge a `main`:**
   1. **Tag** sobre el merge commit de `main`: `git switch main && git pull --ff-only` (solo para etiquetar; en `main` no se commitea), luego `git tag -a vX.Y.Z -m "Versión X.Y.Z"` y `git push origin vX.Y.Z`. Nunca antes del merge ni en la rama de release.
   2. **Vuelta a `develop`:** PR **de `main` a `develop`**, para mergear con merge commit. Nunca desde la rama de release: dejaría a `develop` "behind" de `main`.
   3. Borrar la rama `release/vX.Y.Z`, con el botón de GitHub al mergear o con confirmación.

Hacé el commit, el push, cada PR, el tag y el borrado de la rama solo con la confirmación explícita del usuario, pedida cada vez.
