---
name: release
description: Prepara una versión nueva de Cartio en CHANGELOG.md. Solo con /release.
disable-model-invocation: true
---

# Release

Se ejecuta solo cuando el usuario escribió `/release`.

1. **Verde.** `git status` limpio, y `npm test`, `npm run lint` y `npm run typecheck` en verde desde la raíz (cubren todos los workspaces). Si algo falla, detenete y reportá la salida.
2. **Cambios.** Revisá las entradas bajo `## [Sin publish]` en `CHANGELOG.md`. Si está vacío, detenete y preguntá.
3. **Versión.** Preguntá si el incremento es `major`, `minor` o `patch` (SemVer), a partir de la última versión del CHANGELOG (la primera es `0.1.0`).
4. **CHANGELOG.** Mové las entradas de `[Sin publish]` a una sección nueva `## [X.Y.Z] - AAAA-MM-DD` con la fecha de hoy (día de Argentina), y dejá `## [Sin publish]` vacío arriba.
5. **Cierre.** Mostrá el resumen de la versión y proponé el commit (`chore: versión X.Y.Z`) y el tag `vX.Y.Z`. Hacé el commit, el tag o el push solo con la confirmación explícita del usuario.
