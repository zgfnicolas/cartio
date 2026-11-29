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
- **Releases y hotfixes:** `release/vX.Y.Z` y `hotfix/vX.Y.Z` entran a `main` con merge commit. El tag `vX.Y.Z` va sobre ese merge commit, después del merge. Después vuelven a `develop` con un PR **de `main` a `develop`**, también con merge commit, para que `develop` reciba los commits de la rama y el merge de `main`. Aclaración del 2026-11-29, tras la release `v0.1.0`; la decisión no cambia.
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
