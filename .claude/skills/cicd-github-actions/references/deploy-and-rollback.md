# Deploy, migraciones y rollback

Todo lo de esta página es configuración de despliegue: se propone y se espera confirmación. Los paneles de Render, Vercel y Supabase cambian seguido, así que verificá cada opción en su documentación antes de darla por cierta.

## Entornos (estrategia B, ADR 0010)
Dos entornos desplegados, sin rama de staging: **prueba** despliega desde `develop` y **producción** desde `main`. Cada uno tiene su Web Service de Render, su proyecto de Supabase y sus propias variables y secretos, que nunca se comparten. Prueba quedó armado en #205: `cartio-dev.vercel.app`, `cartio-api-dev` y `cartio-dev`. Producción usa `cartio-api` y `cartio-prod`, y pasó a `main` con `cartio-ar.vercel.app` en #206 (2026-12-14). El detalle está en `docs/deployment.md`.

## Render (API)
- Integración de Git: el servicio de producción hace auto-deploy en cada push a `main`, y el de prueba en cada push a `develop`. Si se quiere desplegar solo con el CI en verde, hay dos caminos: la opción de Render que espera los checks, si está disponible, o desactivar el auto-deploy y llamar a un deploy hook desde un job de `main` (el hook es un secreto).
- Build: `npm ci --include=dev && npm run build -w apps/api` (con `ONNXRUNTIME_NODE_INSTALL=skip` en Render, #31). Start: `node apps/api/dist/server.js`.
- Health check: `GET /api/health`. Render no pasa el tráfico a la versión nueva hasta que responde, y manda `SIGTERM` a la vieja, que tiene que apagarse en orden (`node-backend-engineering`).
- Variables de entorno en el panel, nunca en el repo. `DATABASE_URL` apunta al pooler de Supabase (`postgresql-engineering`).
- Plan gratuito: la API duerme a los 15 minutos sin tráfico. El primer pedido después de un deploy o de una pausa tarda.

## Vercel (web)
- Proyecto con root directory `apps/web`; la instalación sale de la raíz del monorepo.
- Una vista previa por PR, más `cartio-dev.vercel.app` asignado a `develop`. Las vistas previas se ven sin login: Deployment Protection está desactivada porque Hobby no permite sumar miembros, y Git Fork Protection sigue activa. No se indexan (`X-Robots-Tag: noindex` en `proxy.ts` cuando `VERCEL_ENV !== 'production'`) y tienen que llamar a la **API de prueba**, nunca a la de producción, así que probar un flujo que escribe datos no toca la demo. El rewrite tiene que seguir siendo del mismo sitio: una URL de API hacia otro dominio rompe la cookie `SameSite=Strict` del refresh (`identity-sessions-authorization`). Se configura en `apps/web/vercel.json` (`routes` con `transforms` y variables `$API_ORIGIN` / `$PROXY_SECRET` por entorno, sin `vercel.ts` ni `@vercel/config`, #31).
- El rewrite de `/api/*` ya vive en `apps/web/vercel.json`; en #69 pasa al preset Next.js conservando `routes`, y ahí se suman los headers de seguridad y el de `sw.js` (ADR 0013).
- Producción se despliega con cada push a `main`.

## Migraciones a Supabase
Las migraciones las genera drizzle-kit y se revisan según `.agents/rules/migrations.md`. Crearlas o modificarlas requiere confirmación. Nunca se usa `drizzle-kit push` contra Supabase.

**Orden:** la migración se aplica **antes** de que se despliegue el código que la usa, y tiene que funcionar con el código que está corriendo. Primero en la base de prueba, antes del merge a `develop`; después en producción, antes del merge de la release a `main`. Render despliega la versión nueva mientras la vieja sigue atendiendo.

| Cambio | Cómo se parte (expand/contract) |
|---|---|
| Columna nueva obligatoria | 1) se agrega nullable o con default · 2) deploy que la escribe · 3) backfill · 4) `NOT NULL` en una migración posterior |
| Renombrar una columna | Columna nueva + escritura doble + lectura de la nueva + borrar la vieja en un release posterior |
| Borrar una columna o tabla | Primero un deploy que deja de usarla; recién después la migración que la borra |
| Índice sobre una tabla grande | `CREATE INDEX CONCURRENTLY`, en su propia migración y fuera de una transacción |

**Quién la aplica.** Dos opciones; elegí una en la Fase 6 y dejala escrita en `docs/deployment.md`:
1. **Manual con checklist** (lo más simple para el curso): una persona de back corre `npm run db:migrate` con la cadena del **pooler de Supabase en modo sesión** (puerto 5432) cargada en su terminal, nunca en un archivo commiteado. La conexión directa es solo IPv6 y el modo transacción no sirve para DDL (`docs/deployment.md`).
   1. `pg_dump` antes si la migración es riesgosa.
   2. Aplicar la migración.
   3. Verificar con una consulta.
   4. Recién entonces mergear el código que la usa.
2. **Job de GitHub Actions con un environment protegido** (`production`, y `staging` para la base de prueba): `workflow_dispatch` o push a `main`, con la cadena de conexión como secreto del environment y `concurrency` sin cancelación. Los revisores obligatorios de un environment dependen del plan y de la visibilidad del repo. Si no están disponibles, la opción manual es más segura que un job sin control.

Render tiene un pre-deploy command para correr migraciones antes de cada deploy, pero no está disponible en las instancias gratuitas: verificalo antes de contar con él. Las migraciones nunca corren en el arranque del proceso.

## Verificación después del deploy
- `GET /api/health` en verde en Render, y la web nueva cargando en Vercel.
- Smoke manual de un flujo crítico: login, y sumar un sello en el comercio de demo.
- Logs de Render sin errores nuevos en los primeros minutos. Buscá por `requestId`.
- El deploy se da por bueno después de esto, no cuando termina el build.

## Rollback
| Qué falló | Qué se hace |
|---|---|
| La API | En Render, volver al deploy anterior desde el panel (rollback o redeploy de ese commit). Funciona porque la migración era compatible con la versión anterior |
| La web | En Vercel, promover el deployment anterior a producción |
| Una migración | Hacia adelante: una migración nueva que corrige. No se revierte a mano una migración destructiva ni se edita una ya aplicada |
| Los datos de demo | `npm run db:seed` contra la base correspondiente, con confirmación porque borra y recarga datos |

Probá el rollback una vez antes de la demo y anotá cuánto tarda: un rollback que nunca se probó no es un plan.

## Si algún día se publica una imagen
Si la API pasa a desplegarse como imagen (Render admite Docker), se suman:
- build único en `main`, tag con el SHA y promoción por digest;
- escaneo de la imagen y attestation de procedencia;
- credenciales por OIDC en vez de secretos largos.

La imagen en sí está en `docker-containers` (`references/if-an-image-is-published.md`). Hoy no aplica.

## Antipatrones
- Workflow sin `permissions`, o acciones referenciadas por tag o rama.
- `pull_request_target` con checkout del PR, o `${{ github.event.* }}` dentro de `run:`.
- `persist-credentials` por defecto, o secretos de producción a nivel de repo, o en el CI de PRs.
- Un check requerido que puede quedar pendiente para siempre.
- Jobs sin `timeout-minutes`, o cancelar un deploy o una migración en curso.
- Migraciones en el arranque de la API, o desde el build de Render.
- Migración destructiva en el mismo paso que el código que deja de usar la columna.
- `drizzle-kit push` contra Supabase, o editar una migración aplicada.
- Rollback que nunca se probó.
- Health check que solo mira que el proceso esté vivo.
- Tests flaky reintentados en silencio.
- Un keep-alive con `setInterval` para que Render no duerma la API.
- Complejidad de empresa grande para un proyecto de 4 personas.

## Definition of Done
- El CI corre en cada PR y en `main` con `agents:check`, typecheck, lint, test y build; `ci-ok` es el check requerido.
- `permissions` mínimos, acciones por SHA, `persist-credentials: false`, `timeout-minutes` en cada job y ninguna interpolación insegura.
- Render con `/api/health`, Vercel con vista previa por PR, y variables cargadas en los paneles.
- La forma de aplicar migraciones está elegida, documentada y probada una vez, con expand/contract.
- Rollback de la API y de la web probados y cronometrados.
- `docs/deployment.md` con entornos, variables, migraciones y rollback (Fase 6).
