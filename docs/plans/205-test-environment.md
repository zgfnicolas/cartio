# Plan: entorno de prueba

Fecha: 2026-12-11 · Issue: #205 (spec #204; absorbe #106 y #146) · Rama: `chore/205-entorno-de-prueba` · Estado: Hecho (`/evaluate` resuelto); falta confirmar `noindex` en `cartio-dev` después del merge

## Contexto

Quien hace frontend necesita ver sus cambios de Next.js desplegados. Hoy hay dos problemas:
- Render `cartio-api` despliega `develop` contra Supabase `cartio-prod`, así que probar ensucia la base de producción (excepción de la Fase 6a, #31).
- Las vistas previas de Vercel piden login, y Vercel Hobby no permite sumar miembros al equipo.

Al terminar:
- `develop` se despliega sola en `cartio-dev.vercel.app`, y cada PR tiene su vista previa.
- Las dos se ven **sin login** y usan una API (`cartio-api-dev`) y una base (`cartio-dev`) propias.
- Lo que no es producción lleva `X-Robots-Tag: noindex`.

Producción (`cartio-arg.vercel.app`, `main`) queda para #206.

**Quién hace qué.** Los paneles de Supabase, Render y Vercel los maneja el dueño de las cuentas (Fase 2). El código, la verificación y la documentación van en este ticket. Ningún secreto se escribe en el repo, en un issue ni en el chat del equipo.

## Criterios de aceptación (#205)

- [x] Supabase `cartio-dev` con la checklist de creación y el seed actual
- [x] Render `cartio-api-dev` desde `develop`, con secretos propios y `WEB_ORIGIN=https://cartio-dev.vercel.app`
- [x] Vercel: `cartio-dev.vercel.app` asignado a `develop`, variables de Preview hacia el entorno de prueba y Deployment Protection desactivada
- [x] `apps/web/proxy.ts` agrega `X-Robots-Tag: noindex` cuando `VERCEL_ENV !== 'production'`, con su test
- [x] Verificación del proxy, de los headers y del acceso sin login (lo que pedía #146)
- [x] Documentación: `docs/deployment.md`, ADR 0010, ADR 0013, skill `cicd-github-actions` y `CHANGELOG.md`

## Decisiones (grilling del 2026-12-11, Spec #204)

1. **Un solo proyecto de Vercel**, `cartio-web`:
   - `develop` tiene asignado el dominio `cartio-dev.vercel.app`;
   - producción usará `cartio-arg.vercel.app` (#206);
   - las variables de Preview apuntan al entorno de prueba, así que las vistas previas de los PR también lo usan.
2. **Recursos nuevos para el entorno de prueba.** Los actuales (`cartio-api`, `cartio-prod`) quedan para producción y pasan a `main` en #206.
3. **Deployment Protection desactivada.** Hobby no permite sumar miembros, y la protección por contraseña es paga. La compensación es que las vistas previas solo llegan a la base de prueba, con datos de demo y emails `.invalid`, y que el `noindex` las saca de los buscadores. *Git Fork Protection* queda activada.
4. **`noindex` en `proxy.ts`**, por `VERCEL_ENV`. No va en `vercel.json` con una condición por host, porque eso depende de los dominios. El matcher del proxy ya cubre todas las páginas; `/api` responde con `no-store` y los estáticos no se indexan como páginas.
5. **Secretos propios por entorno.** Groq y Mailjet usan una API key distinta dentro de la misma cuenta.
6. **Acceso del equipo:**
   - Render Hobby no permite miembros;
   - Supabase permite invitar, pero la invitación es a toda la organización y llega a producción, así que no se invita por ahora;
   - los errores de la API se buscan en Render por el `requestId` de la respuesta.
7. **Sin ADR nuevo:** la protección se vuelve a activar desde el panel. Queda como nota en el ADR 0010.

## Fase 1 · Código (agente) — hecha

- [x] `apps/web/proxy.ts`: `X-Robots-Tag: noindex` cuando `VERCEL_ENV !== 'production'`. En local `VERCEL_ENV` no existe, así que también lo lleva, y es inocuo.
- [x] `apps/web/proxy.test.ts`: producción sin el header; `preview`, `development` y sin valor, con el header.
- [x] `npm test`, `npm run lint` y `npm run typecheck` en verde.

## Fase 2 · Pasos del dueño

Los valores entre `<>` los define o los copia el dueño. Los comandos con secretos los corre él, en su terminal.

### 1. Supabase `cartio-dev`
Checklist de `docs/deployment.md` › Al crear un proyecto de Supabase:
1. **New project** → región **East US (North Virginia)** → contraseña de la base en el gestor de contraseñas.
2. **Project Settings → Data API:** desactivarla. No activar PostGIS ni pgvector desde el panel: los crea la migración `0000`.
3. **Migraciones** (con permiso), por el pooler en **modo sesión** (puerto 5432):
   ```bash
   DATABASE_URL="<pooler de cartio-dev, modo sesión>" npm run db:migrate
   ```
   Antes de seguir, confirmar que la línea `drizzle-kit → host:puerto/base` muestre el pooler y no `localhost`.
4. **RLS** en todas las tablas de `public`, sin políticas. Anotar las versiones de PostGIS y pgvector.
5. **Bucket `images`:** público, con `image/jpeg`, `image/png` e `image/webp`, y 2 MB como máximo.
6. **Seed** (con permiso):
   ```bash
   DATABASE_URL="<pooler de cartio-dev, modo sesión>" SEED_ALLOW_REMOTE=1 DEMO_SEED_PASSWORD="<propia de prueba>" npm run db:seed
   ```
   El seed actual solo usa `DEMO_SEED_PASSWORD`. `ADMIN_SEED_PASSWORD` llega con #104, y entonces se recarga.

### 2. Render `cartio-api-dev`
1. **New → Web Service** desde el repo, rama **`develop`**, región **Virginia (US East)**, instancia **Free**.
2. **Build:** `npm ci --include=dev && npm run build -w apps/api` · **Start:** `node apps/api/dist/server.js` · **Health check:** `/api/health`.
3. **Variables:**

   | Variable | Valor |
   |---|---|
   | `NODE_ENV` | `production` |
   | `NODE_VERSION` | `26` |
   | `ONNXRUNTIME_NODE_INSTALL` | `skip` |
   | `TRUST_PROXY_HOPS` | `4` |
   | `WEB_ORIGIN` | `https://cartio-dev.vercel.app` |
   | `JWT_SECRET`, `QR_TOKEN_SECRET`, `PROXY_SECRET` | propios, distintos de producción y entre sí |
   | `DATABASE_URL` | pooler de `cartio-dev` en **modo transacción** (puerto 6543) |
   | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | las de `cartio-dev` |
   | `STORAGE_BUCKET` | `images` |
   | `MAIL_TRANSPORT` | `mailjet` |
   | `MAIL_FROM` | la dirección validada en Mailjet |
   | `MAILJET_API_KEY`, `MAILJET_API_SECRET` | una key **nueva** para este entorno |
   | Key de Groq | una key **nueva** para este entorno |

   Para generar cada secreto: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

### 3. Vercel `cartio-web`
1. **Settings → Domains:** agregar `cartio-dev.vercel.app` y conectarlo al entorno **Preview**, rama **`develop`**.
2. **Settings → Environment Variables**, solo en **Preview**:
   - `API_ORIGIN=https://cartio-api-dev.onrender.com`;
   - `PROXY_SECRET`, el mismo de `cartio-api-dev`;
   - `STORAGE_ORIGIN=https://<cartio-dev>.supabase.co`.

   Las de **Production** no se tocan.
3. **Settings → Deployment Protection → Vercel Authentication:** **Disabled**. **Git Fork Protection** queda activada.
4. **Redeploy** del último deploy de `develop`, para que tome las variables.

## Fase 3 · Verificación y documentación

### Verificación (PowerShell, con `curl.exe`)
```powershell
$P = "https://cartio-dev.vercel.app"
```
- [x] En una ventana privada, sin sesión de Vercel, `$P/` y la vista previa de un PR cargan.
- [x] `curl.exe -i "$P/api/health/ready"` → `200` con el JSON de la API.
- [x] `curl.exe -i -H "X-Proxy-Secret: falso" "$P/api/health/ready"` → `200`. Un `403 proxy_required` significa que el header del cliente pisó al del proxy.
- [x] `curl.exe -I "$P/"` → `content-security-policy` con `nonce-…` y `frame-ancestors 'none'`, `x-content-type-options: nosniff`, `referrer-policy`, `permissions-policy` y `x-robots-tag: noindex`.
- [x] `curl.exe -I "$P/api/health"` → conserva los headers de la API (`cache-control: no-store`).
- [x] Login con una cuenta del seed en `$P`, y el refresh funciona: la cookie `SameSite=Strict` viaja por el mismo sitio.

Resultados del 2026-12-12:
- todo lo de arriba, en verde;
- `x-robots-tag: noindex` aparece recién cuando este PR llegue a `develop`.

**Hallazgo:** con la conexión directa de Supabase en `DATABASE_URL`, `/api/health/ready` respondía `503` a los 2 s y los comercios daban `500`. Se resolvió con el pooler en modo transacción (`:6543`) y quedó anotado en `docs/deployment.md`.

**Seed:** las cuentas son `admin@`, `owner@`, `staff@` y `customer@cartio.test`, con la contraseña de demo de prueba. La primera contraseña se expuso en el chat y se recomendó rotarla recargando el seed.

El SSE a través del proxy se prueba en #101, cuando exista el endpoint.

**Si el proxy falla:** no se toca `vercel.json` a ciegas. Se pasa a `proxy.ts` para `/api` con un ADR nuevo (ADR 0013 › Proxy de `/api`).

### Documentación
- [x] `docs/deployment.md`: estado, entornos, Render, Vercel (dominios, protección, `noindex` y pruebas con fecha), Supabase y una sección "Acceso del equipo".
- [x] ADR 0010: nota fechada con el entorno de prueba armado.
- [x] ADR 0013: estado "Aceptada (#205)".
- [x] `.agents/skills/cicd-github-actions/`: dominios y vistas previas abiertas; `npm run agents:sync` con confirmación.
- [x] `CHANGELOG.md` en `[Sin publicar]`.

### Cierre
- [x] `npm run lint`, `npm run typecheck`, tests de la web y de `scripts/` y los seis agentes de evaluación (sin bloqueantes; observaciones resueltas: tests de `VERCEL_ENV` ausente, entorno público y menciones a #146). Los tests de la API necesitan Docker.
- [ ] PR hacia `develop` con `Closes #205` y `Refs: #146` (ya cerrado como absorbido).
- [ ] Después del merge: `curl.exe -I https://cartio-dev.vercel.app/` muestra `x-robots-tag: noindex`.
- [ ] Contraseña de demo de prueba rotada: la primera se expuso en el chat.
