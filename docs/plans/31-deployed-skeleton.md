# Plan: esqueleto desplegado (Fase 6a)

Fecha: 2026-12-03 · Cierre: 2026-12-04 · Issue: #31 (spec #14) · Ramas: `chore/31-esqueleto-desplegado` (PR #130), `chore/31-diagnosticos-render` (PR #131) y `chore/31-cierre-esqueleto-desplegado` · Estado: Hecho (`/evaluate` resuelto)

## Contexto

Fase 6a del plan base (`docs/plans/2026-11-30_project-foundation.md`): desplegar el esqueleto de la API (#30) en Render, detrás del rewrite de Vercel y contra Supabase, para descubrir en la semana 1 los bloqueos de los planes gratuitos. Se despliega desde una rama de ticket y, al mergear, desde `develop` al entorno de **producción**: es la excepción única del ADR 0010, antes de que haya contenido real. Con la primera release, producción pasa a `main`.

**Quién hace qué.** El repo es de `zgfnicolas`. Conectar Render y Vercel al repo exige instalar sus apps de GitHub, y eso lo hace el dueño. Los paneles de Render, Vercel, Supabase y Mailjet los maneja el dueño (sección [Pasos del dueño](#pasos-del-dueño)); el resto (código, mediciones y documentación) va en este ticket. Ningún secreto se escribe en el repo, en un issue ni en el chat del equipo.

## Criterios de aceptación (#31)

- [x] `/api/health/ready` responde 200 por la URL de Vercel (`https://cartio-web-six.vercel.app/api/health/ready`)
- [x] Node 26 confirmado en Render (`26.14.0` vía `NODE_VERSION=26`)
- [x] Un mail de prueba sale por Mailjet desde Render (`202 Accepted`, `messageStatus: "success"`; llega a spam con remitente Gmail)
- [x] SSE probado a través del rewrite de Vercel (streaming en vivo, 1 evento/s)
- [x] Memoria con el modelo de embeddings int8 (RSS pico 436,2 MB, estable 422,6 MB en 512 MB) y saltos de proxy (`TRUST_PROXY_HOPS=4`) medidos
- [x] Versiones de PostGIS (`3.3.7`) y pgvector (`0.8.2`) de Supabase anotadas en `docs/stack.md`; resultados en `docs/deployment.md`

## Decisiones (acordadas el 2026-12-03)

1. **Rewrite con `vercel.json`, sin dependencias.** `routes` acepta `transforms` y una lista `env`: Vercel reemplaza `$API_ORIGIN` y `$PROXY_SECRET` con las variables del proyecto en cada pedido (documentación de `vercel.json` › routes › *Using environment variables in routes*). No hace falta `@vercel/config` ni `vercel.ts`. Como las variables de Vercel se cargan por entorno (Production y Preview), el mismo archivo le sirve al #106 para apuntar las vistas previas a la API de prueba; acá solo se anota el hallazgo.
2. **Mediciones en una rama descartable**, `chore/31-diagnosticos-render`, que sale de esta y originalmente no se iba a mergear. *(Nota de cierre: terminó mergeándose en PR #131, por lo que los endpoints temporales `/api/_diag` se eliminaron en `chore/31-cierre-esqueleto-desplegado`, conservando `@huggingface/transformers@4.3.2` para `#99`).*
3. **Página mínima en `apps/web/skeleton/`**, que Vercel publica como salida. Sin carpeta de salida, Vercel publicaría como estáticos los archivos de `apps/web` (`package.json`, `tsconfig.json`). **Para el #69:** al armar Vite, `vercel.json` pasa a `outputDirectory: "dist"` con su `installCommand` y `buildCommand`, y se borra `skeleton/`.
4. **Render y Vercel configurados desde el panel**, sin `render.yaml`, y documentados en `docs/deployment.md`.
5. **Memoria medida en Render** con el modelo cargado. Plan B, si el build o el proceso no aguantan: un contenedor de Docker local con `--memory=512m`.
6. **Segundo control en los endpoints de medición:** el header `X-Diag-Token`, contra `DIAG_TOKEN` de Render. Sin él responden 404, igual que sin `DIAG_ENABLED=1`. Hace falta porque por la URL pública de Vercel los pedidos ya llegan con el secreto del proxy.

## Hallazgos previos

- **Render gratuito no tiene shell ni SSH** (render.com/docs/ssh): el mail, la memoria y los saltos de proxy se miden con endpoints, no con comandos en el servidor.
- **Versión de Node en Render:** mira `NODE_VERSION`, `.node-version`, `.nvmrc` y `engines`, en ese orden. El repo tiene `.nvmrc` con `26`; igual se fija `NODE_VERSION=26`.
- **Build:** con `NODE_ENV=production`, `npm ci` omite las devDependencies y falta `typescript`. El build es `npm ci --include=dev && npm run build -w apps/api`.
- **Región:** Render no tiene región en Sudamérica. La API y la base van juntas en el este de EE. UU. (Render *Virginia (US East)* y Supabase *East US (North Virginia)*): cada consulta cruza menos distancia, y la latencia del usuario a la API es la misma.
- **Variable faltante en Vercel:** si `API_ORIGIN` o `PROXY_SECRET` no están cargadas, Vercel deja el texto literal (`$PROXY_SECRET`) y la API responde 403.

## Lo que entra al repo

### En esta rama (se mergea)
- `apps/web/vercel.json`: ruta `/api/(.*)` → `$API_ORIGIN/api/$1`, con el header `x-proxy-secret: $PROXY_SECRET`; sin instalación ni build; salida `skeleton/`.
- `apps/web/skeleton/index.html`: página mínima, con `noindex`.
- Documentación con los resultados (Fase 4).

### En `chore/31-diagnosticos-render` (no se mergea)
Todos detrás del control del proxy, de `DIAG_ENABLED=1` y de `X-Diag-Token`:
- `GET /api/_diag/sse`: 10 eventos, uno por segundo, con `Content-Type: text/event-stream` y `Cache-Control: no-store`.
- `GET /api/_diag/proxy`: `X-Forwarded-For`, la IP del socket y `req.ip` con cada valor de `trust proxy` de 0 a 3.
- `POST /api/_diag/mail`: un mail por la API HTTPS de Mailjet (v3.1, con `fetch`) a `DIAG_MAIL_TO`, nunca a una dirección del cuerpo; uno por minuto como máximo.
- `GET /api/_diag/memory`: RSS y heap antes y después de cargar `Xenova/multilingual-e5-small` en `q8` y hacer un embedding.
- Dependencia solo en esa rama: `@huggingface/transformers` 4.3.2 (docs/stack.md), con sus scripts de instalación aprobados por versión.

## Pasos del dueño

Los valores entre `<>` los define o los copia el dueño. Los comandos con secretos los corre él, en su terminal.

### 1. Supabase (producción)
1. **New project** → región **East US (North Virginia)** → contraseña de la base generada y guardada en un gestor de contraseñas.
2. **Project Settings → Data API:** desactivarla.
3. **No** activar PostGIS ni pgvector desde el panel: los crea la migración `0000`.
4. **Connect:** copiar las dos cadenas del pooler:
   - **modo sesión** (puerto 5432): para migrar;
   - **modo transacción** (puerto 6543): para Render.
5. **Migraciones**, desde la raíz del repo, en `develop` actualizado o en esta rama:
   ```bash
   DATABASE_URL="<cadena del pooler en modo sesión>" npm run db:migrate
   ```
   En PowerShell: `$env:DATABASE_URL="<cadena>"; npm run db:migrate; Remove-Item Env:DATABASE_URL`.
   Antes de seguir, la línea `drizzle-kit →` tiene que mostrar `…pooler.supabase.com:5432/postgres`, no `localhost`. **No correr el seed.**
6. **SQL Editor:** RLS en todas las tablas propias, sin políticas (nadie entra por la Data API):
   ```sql
   DO $$
   DECLARE t record;
   BEGIN
     FOR t IN SELECT tablename FROM pg_tables
              WHERE schemaname = 'public' AND tableowner = current_user
     LOOP
       EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
     END LOOP;
   END $$;
   ```
7. **SQL Editor:** versiones, para `docs/stack.md`:
   ```sql
   SELECT extname, extversion FROM pg_extension WHERE extname IN ('postgis', 'vector');
   ```

### 2. Mailjet
1. Cuenta gratuita.
2. **Senders & domains:** agregar y validar la dirección remitente.
3. **API key management:** copiar la API key y la secret key.

### 3. Render (API)
1. **New → Web Service** → conectar GitHub e instalar la app de Render en `zgfnicolas/cartio`.
2. Configuración:

   | Campo | Valor |
   |---|---|
   | Name | `cartio-api` (define la URL `https://cartio-api.onrender.com`; si está tomado, otro) |
   | Region | Virginia (US East) |
   | Branch | `chore/31-diagnosticos-render` mientras se mide; `develop` al mergear el ticket |
   | Root Directory | vacío (raíz del repo) |
   | Runtime | Node |
   | Build Command | `npm ci --include=dev && npm run build -w apps/api` |
   | Start Command | `node apps/api/dist/server.js` |
   | Instance Type | Free |
   | Health Check Path | `/api/health` |
   | Auto-Deploy | On Commit |

3. **Environment:**

   | Variable | Valor |
   |---|---|
   | `NODE_ENV` | `production` |
   | `NODE_VERSION` | `26` |
   | `DATABASE_URL` | cadena del pooler en **modo transacción** (6543) |
   | `PROXY_SECRET` | `<openssl rand -base64 48>`; el mismo valor va en Vercel |
   | `TRUST_PROXY_HOPS` | `0` hasta medir |
   | `DIAG_ENABLED` | `1` (solo mientras se mide) |
   | `DIAG_TOKEN` | `<openssl rand -hex 32>` (solo mientras se mide) |
   | `MAILJET_API_KEY`, `MAILJET_API_SECRET` | las de Mailjet |
   | `MAIL_FROM` | `Cartio <dirección validada en Mailjet>` |
   | `DIAG_MAIL_TO` | una dirección propia para recibir la prueba |
   | `EMBEDDINGS_MODEL` | `Xenova/multilingual-e5-small` |
   | `EMBEDDINGS_DTYPE` | `q8` |
   | `ONNXRUNTIME_NODE_INSTALL` | `skip` (sin esto, en Linux x64 el `postinstall` de `onnxruntime-node` descarga de NuGet los binarios CUDA de GPU, de cientos de MB) |

   Render define `PORT` solo.

### 4. Vercel (web)
1. **Add New → Project** → importar `zgfnicolas/cartio` e instalar la app de Vercel en el repo.
2. **Root Directory:** `apps/web`. El preset, la instalación y el build salen de `apps/web/vercel.json`.
3. **Environment Variables**, en *Production* y *Preview*:
   - `API_ORIGIN` = `https://<servicio>.onrender.com` (sin `/` final);
   - `PROXY_SECRET` = el mismo valor que en Render.
4. **Settings → Git → Production Branch:** `chore/31-esqueleto-desplegado` durante el ticket; `develop` al mergearlo.
5. **Deployment Protection:** la de fábrica (las vistas previas piden login de Vercel).

### 5. Verificación y mediciones
Con `VERCEL` = la URL de producción de Vercel, `RENDER` = la de Render y `T` = el valor de `DIAG_TOKEN`:

| # | Comando | Esperado |
|---|---|---|
| 1 | `curl -i $VERCEL/api/health` y `curl -i $VERCEL/api/health/ready` | 200 y 200 |
| 2 | `curl -i $RENDER/api/health` y `curl -i $RENDER/api/health/ready` | 200 y 403 `proxy_required` |
| 3 | Log del build de Render | la versión de Node que usó (26.x o el error) |
| 4 | `curl -N -H "X-Diag-Token: $T" $VERCEL/api/_diag/sse` | ¿los eventos llegan de a uno por segundo o todos juntos al final? |
| 5 | `curl -H "X-Diag-Token: $T" $VERCEL/api/_diag/proxy` | el JSON completo |
| 6 | `curl -i -X POST -H "X-Diag-Token: $T" $VERCEL/api/_diag/mail` | 202 y el mail en `DIAG_MAIL_TO` (revisar spam) |
| 7 | `curl -H "X-Diag-Token: $T" $VERCEL/api/_diag/memory`, dos veces | el JSON de cada corrida; si Render reinicia el proceso, el log del reinicio |
| 8 | `curl -i $VERCEL/api/_diag/proxy` (sin token) | 404 |

La primera corrida de la 7 descarga el modelo (unos 118 MB): en local tardó 150 s, más que los 120 s del rewrite de Vercel. Si corta, la carga sigue en el servidor: repetirla a los dos minutos (la segunda devuelve `cached: true`). Para ver el tiempo de carga, la primera se puede hacer directo a Render con `-H "X-Proxy-Secret: <secreto>"` además del token.

Las salidas de los comandos se le pasan al equipo; no tienen secretos. Después de medir:
- borrar `DIAG_ENABLED`, `DIAG_TOKEN`, `DIAG_MAIL_TO`, `EMBEDDINGS_MODEL` y `EMBEDDINGS_DTYPE` de Render (las de Mailjet quedan para el #34);
- fijar `TRUST_PROXY_HOPS` con el valor medido;
- pasar la rama de Render a `chore/31-esqueleto-desplegado` (y a `develop` al mergear).

## Fases

Un agente ejecuta una fase por vez y se detiene para revisión.

### Fase 0 — Rama y plan · Estado: Hecha
- [x] Rama `chore/31-esqueleto-desplegado` desde `origin/develop` (`09a2ad1`, con el #30 mergeado).
- [x] Este plan.

### Fase 1 — Configuración de Vercel · Estado: Hecha (en revisión)
- [x] `apps/web/vercel.json` y `apps/web/skeleton/index.html`.

### Fase 2 — Rama de mediciones · Estado: Hecha (en revisión)
- [x] Código en `apps/api/src/diagnostics/` (endpoints y 11 tests), montado en `/api/_diag` solo con `DIAG_ENABLED=1`. `@huggingface/transformers` 4.3.2 con `sharp` 0.35.6 y `onnxruntime-node` 1.30.0; `allowScripts` aprueba `onnxruntime-node@1.30.0` (descarga los binarios CUDA en Linux x64: por eso `ONNXRUNTIME_NODE_INSTALL=skip`) y `protobufjs@7.6.6` (solo imprime un aviso de versión). `npm audit --omit=dev`: 0.
- [x] `npm test` (50 tests de la API), typecheck, ESLint y build en verde.
- [x] Prueba local con el modelo real (Windows, Node 26, solo referencia): sin token 404; SSE de a un evento por segundo; `/memory` descargó y cargó el modelo en 152 s, con el RSS de 162 MB a 395 MB (419 MB en la segunda corrida) y el heap usado de 15 MB a 171 MB. En los 512 MB de Render queda poco margen: lo confirma la medición en Render.
- [x] Push de las dos ramas (PR #130 y PR #131 mergeados a `develop`).

### Fase 3 — Paneles y mediciones · Estado: Hecha (2026-12-04)
- [x] Supabase `cartio-prod` (East US - North Virginia): Data API desactivada, migraciones aplicadas, RLS activo, **PostGIS `3.3.7`** y **pgvector `0.8.2`**.
- [x] Mailjet: cuenta y remitente validados; prueba desde Render devolvió `202 Accepted` (`success`, llegó a spam).
- [x] Render `cartio-api` (`https://cartio-api.onrender.com`, Virginia US East, Free, rama `develop`): **Node `26.14.0`** confirmado; `TRUST_PROXY_HOPS=4` (`cliente → Vercel → Cloudflare → Render → app`); `JWT_SECRET`, `MAIL_TRANSPORT=mailjet` y `WEB_ORIGIN=https://cartio-web-six.vercel.app` cargados (exigidos por #35/#36 en `develop`); memoria con `Xenova/multilingual-e5-small` (`q8`) en 37,9 s inicial (RSS 89,6 → 436,2 MB, heap 21,3 → 175,9 MB) y 596 ms en caché (RSS estable 422,6 MB); variables temporales `DIAG_*` y `EMBEDDINGS_*` borradas tras medir.
- [x] Vercel `cartio-web` (`https://cartio-web-six.vercel.app`, root `apps/web`, rama `develop` hasta la primera release): `/api/health` y `/api/health/ready` en `200 OK`; directo a Render `/api/health/ready` en `403 proxy_required`; `/api/_diag/proxy` sin token en `404`; SSE en streaming real (1 evento/s).

### Fase 4 — Resultados y cierre · Estado: Hecha (pendiente de /evaluate y PR)
- [x] Eliminados los diagnósticos temporales que habían quedado mergeados por #131 (`apps/api/src/diagnostics/` y montaje en `app.ts`/`server.ts`). Se conserva `@huggingface/transformers@4.3.2` para #99.
- [x] `docs/deployment.md`: lo medido (Node `26.14.0`, memoria 436,2/422,6 MB, `TRUST_PROXY_HOPS=4`, SSE en vivo, Mailjet `202`), la configuración real de cada panel y el hallazgo de `vercel.json`.
- [x] `docs/stack.md`: versiones reales de PostGIS (`3.3.7`) y pgvector (`0.8.2`), descarte de `@vercel/config` y riesgos 1, 4 y 6 actualizados.
- [x] Plan base (`docs/plans/2026-11-30_project-foundation.md`): Fase 6a marcada. `CHANGELOG.md` actualizado.
- [x] `/evaluate` completado y hallazgos de documentación y skills resueltos; listo para commit, push y PR con `Closes #31`.

## Fuera de alcance

- Adaptador de mails (#34), pipeline de embeddings (#99), entorno de prueba y vistas previas contra la API de prueba (#106), CI (#105).
- Errores RFC 9457, logs, `no-store` y `SIGTERM` (#32).
- Seed en Supabase.
