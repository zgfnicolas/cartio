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
- (−) No hay entorno de staging para `develop`: el plan gratuito de Render tiene una sola instancia, y las vistas previas de Vercel cubren la web. Reemplazada por la nota del 2026-11-30.
- Dependabot apunta a `develop`.

## Nota (2026-11-29)
Tras la release `v0.1.0` se precisó cómo se vuelve a `develop`. El texto original decía solo "vuelven a `develop`", y en `v0.1.0` se volvió desde la rama de release: `develop` quedó "1 ahead, 1 behind" de `main`, porque cada rama terminó con un merge commit vacío que la otra no tenía.

Desde entonces:
- el tag va sobre el merge commit de `main`, después del merge;
- la vuelta es un PR **de `main` a `develop`** con merge commit, que trae también ese merge.

La decisión (Gitflow con `develop` por defecto) no cambia; cambia el mecanismo de vuelta. Los pasos están en `CONTRIBUTING.md`.

## Nota (2026-11-30)
Se reemplaza la consecuencia "No hay entorno de staging para `develop`" (#8). Cuando se arme el despliegue (Fase 6 del plan base), los entornos van a ser estos:

| Entorno | Rama | API | Base | Web |
|---|---|---|---|---|
| Local | la del ticket | `npm run dev` | Docker | `npm run dev` |
| Prueba | `develop` (cada merge) | segundo Web Service de Render | segundo proyecto de Supabase | vistas previas de Vercel |
| Producción | `main` (cada release o hotfix) | Web Service de Render | proyecto de Supabase de producción | producción de Vercel |

- No se suma una rama de staging: el flujo de Git no cambia. `develop` se despliega sola al entorno de prueba.
- Las vistas previas de Vercel dejan de llamar a la API de producción: probar un PR ya no escribe en los datos de la demo.
- Antes de cada release, lo acumulado en `develop` se prueba desde un celular con HTTPS: la cámara (QR) y el GPS (geocerca, RN-04).
- Las migraciones se aplican primero en la base de prueba, al mergear en `develop`, y en producción recién con la release.

Queda para resolver en la Fase 6:
- **Cupo gratuito de Render.** Lo de "una sola instancia" no está verificado. Hay que confirmar en la página de precios que dos Web Services gratuitos entran en las horas mensuales de la cuenta.
- **Mismo sitio en las vistas previas.** La sesión depende de que la web y la API compartan sitio: la cookie del refresh es `SameSite=Strict` y se llega a la API por el rewrite de `/api/*` (ADR 0004, `docs/sad.md`). Un `VITE_API_URL` hacia otro dominio rompe la cookie, así que el rewrite de las vistas previas tiene que apuntar a la API de prueba sin dejar de ser del mismo sitio.
- **Proyecto de prueba en pausa.** Supabase pausa un proyecto gratuito con poca actividad. Hay que despertarlo antes de probar una release.

## Nota (2026-12-05)
Desde el ADR 0013 la web es Next.js: no existe `VITE_API_URL` ni ninguna URL de API configurable (`/api/v1` es una constante), y las variables públicas llevan el prefijo `NEXT_PUBLIC_`. La regla del mismo sitio en las vistas previas no cambia: el rewrite de `apps/web/vercel.json` apunta a la API de prueba con las variables del entorno *Preview* (#31, #106).

## Nota (2026-12-12)
El entorno de prueba de la nota del 2026-11-30 quedó armado (#205, Spec 16 #204):
- **Recursos:** web en `cartio-dev.vercel.app` (rama `develop`) y en las vistas previas de los PR, API en Render `cartio-api-dev` y base en Supabase `cartio-dev`.
- **Cupo:** dos Web Services gratuitos entran en el cupo de Render, porque comparten 750 horas por mes y se duermen.
- **Sin login:** las vistas previas se ven sin login. Vercel Hobby no permite sumar miembros, así que se desactivó la protección y se compensa con `noindex` y con secretos distintos de producción.

Producción pasó a `main`, con el dominio `cartio-ar.vercel.app`, en #206 (2026-12-14).
