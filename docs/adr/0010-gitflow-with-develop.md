# 10. Gitflow con develop como rama por defecto

Fecha: 2026-11-28
Estado: Aceptada

## Contexto
`CONTRIBUTING.md` describía GitHub Flow: ramas cortas desde `main` y PR directo a `main`. El equipo quiere separar lo que está integrado de lo que está en producción, trabajar por specs divididos en tickets y cortar versiones para las entregas del curso.

## Opciones consideradas
1. GitHub Flow: solo `main` y ramas por ticket.
2. Gitflow: `main` para producción, `develop` para integración, ramas por ticket hacia `develop`, y `release/*` y `hotfix/*` hacia `main`.
3. Trunk-based con feature flags.

## Decisión
Gitflow, con `develop` como rama por defecto en GitHub. Las reglas:
- **Tickets:** cada uno es una rama `<tipo>/<n°-issue>-<descripción>` que entra a `develop` por PR con squash.
- **Releases y hotfixes:** `release/vX.Y.Z` y `hotfix/vX.Y.Z` entran a `main` con merge commit y tag `vX.Y.Z`, y vuelven a `develop` con un PR de `main` a `develop`.
- **Despliegue:** Render y Vercel despliegan producción solo desde `main`.
- **Protección:** `main` y `develop` no aceptan push directo.

## Motivos
- Producción solo cambia en un release deliberado, coordinado con las entregas.
- `develop` como rama por defecto hace que los PR apunten ahí solos y que `Closes #N` cierre el issue al mergear: GitHub solo lo hace en la rama por defecto.
- El número del issue en la rama une el ticket, la rama, el plan y el PR.

## Consecuencias
- (+) `main` siempre refleja lo que está en producción, con un tag por versión.
- (+) Los arreglos urgentes no esperan a lo que está a medio integrar en `develop`.
- (−) Más ramas y más pasos que con GitHub Flow: cada release y cada hotfix se mergean dos veces.
- (−) No hay entorno de staging para `develop`: el plan gratuito de Render tiene una sola instancia, y las vistas previas de Vercel cubren la web.
- Dependabot apunta a `develop`.

## Nota (2026-11-29)
Tras la release `v0.1.0` se precisó cómo se vuelve a `develop`. El texto original decía solo "vuelven a `develop`", y en `v0.1.0` se volvió desde la rama de release: `develop` quedó "1 ahead, 1 behind" de `main`, porque cada rama terminó con un merge commit vacío que la otra no tenía.

Desde entonces:
- el tag va sobre el merge commit de `main`, después del merge;
- la vuelta es un PR **de `main` a `develop`** con merge commit, que trae también ese merge.

La decisión (Gitflow con `develop` por defecto) no cambia; cambia el mecanismo de vuelta. Los pasos están en `CONTRIBUTING.md`.
