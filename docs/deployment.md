# Despliegue y entornos

Cómo se despliega Cartio y cómo se aplican las migraciones. Las decisiones están en los ADR 0005, 0010 y 0012. Los límites de cada servicio gratuito, en [stack.md](stack.md) › Servicios externos.

> Estado: el esqueleto de producción (Fase 6a, #31) quedó desplegado y medido el 2026-12-04. Quedan pendientes el entorno de prueba y el CI (Fase 6b: #105, #106).

## Entornos

| | Local | Prueba | Producción |
|---|---|---|---|
| Rama | la del ticket | `develop` (cada merge) | `main` (cada release o hotfix) |
| Web | Next.js en `:5173` (`next dev -p 5173`) | vistas previas de Vercel, protegidas con login | producción de Vercel |
| API | Node en `:3000` | Web Service de Render (prueba) | Web Service de Render (producción) |
| Base | Docker: PostgreSQL 17 + PostGIS 3.7 + pgvector | proyecto de Supabase de prueba | proyecto de Supabase de producción |
| Mails | Mailpit (SMTP) | Mailjet (API HTTPS) | Mailjet (API HTTPS) |
| Datos | seed de demo | seed de demo | seed de demo, para la presentación |

- **Sin staging:** no hay rama de staging. `develop` se despliega sola al entorno de prueba.
- **Las dos APIs duermen** a los 15 min sin tráfico: comparten 750 horas gratis por mes y no se mantienen despiertas con pings.
- **La rama de producción de Vercel se fija en `main`** (Settings → Environments → Production → Branch Tracking), aunque la rama por defecto del repo sea `develop`. En Vercel ya está así (confirmado el 2026-12-05): `develop` y las ramas de los tickets se despliegan como vistas previas. *Excepción de la Fase 6a (#31):* Render sigue desplegando desde `develop` hasta la primera release.

## Variables por entorno

La lista completa, con su descripción, está en `apps/api/.env.example` y `apps/web/.env.example`.

**Regla:** cada entorno tiene **sus propios secretos**. **Nunca se repiten** entre prueba y producción, así un token de prueba no vale en producción:
- `JWT_SECRET`, `QR_TOKEN_SECRET` y `PROXY_SECRET`;
- `DATABASE_URL`;
- las claves de Mailjet, Groq y Supabase;
- `DEMO_SEED_PASSWORD` y `ADMIN_SEED_PASSWORD`.

| Variable | Local | Prueba | Producción |
|---|---|---|---|
| `NODE_ENV` | `development` | `production` | `production` |
| `WEB_ORIGIN` | `http://localhost:5173` | URL estable de la rama `develop` en Vercel | URL de producción de Vercel |
| `JWT_SECRET` | necesario para login y refresh | secreto propio de al menos 32 bytes | secreto propio de al menos 32 bytes |
| `QR_TOKEN_SECRET` | opcional para arrancar. Las rutas de QR responden 503 si falta | para habilitar QR, secreto propio de al menos 32 bytes distinto de `JWT_SECRET` | para habilitar QR, secreto propio de al menos 32 bytes distinto de `JWT_SECRET` |
| `REFRESH_TOKEN_TTL_DAYS` | 7 por defecto | 7 por defecto | 7 por defecto |
| `DATABASE_URL` | opcional: sin definir, Docker en `localhost:DB_PORT` | pooler de Supabase de prueba, en **modo transacción** (puerto 6543) | pooler de Supabase de producción, en modo transacción |
| `DB_PORT` (`.env` de la raíz) | opcional, `5432` por defecto: lo usan Docker Compose y la URL local | — | — |
| `MAIL_TRANSPORT` | `smtp` | `mailjet` | `mailjet` |
| `MAIL_FROM` | cualquiera | la dirección validada en Mailjet | la dirección validada en Mailjet |
| `MAILJET_API_KEY`, `MAILJET_API_SECRET` | — | las de Mailjet | las de Mailjet |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | opcionales: sin ellas, Storage responde 503 | las del proyecto de prueba | las del proyecto de producción |
| `STORAGE_BUCKET` | `images` | `images` | `images` |
| `NODE_VERSION` (Render) | — | `26` | `26` (confirmado `26.14.0` en #31) |
| `ONNXRUNTIME_NODE_INSTALL` (Render) | — | `skip` | `skip` (evita bajar binarios CUDA en Linux x64 durante `npm ci`) |
| `PROXY_SECRET` | vacío (sin control) | secreto propio, de 32 caracteres o más | secreto propio, de 32 caracteres o más; también se carga en Vercel para el header `X-Proxy-Secret` del rewrite. Con `NODE_ENV=production`, si falta, la API no arranca |
| `TRUST_PROXY_HOPS` | `0` | `4` | `4` (medido en #31: cliente → Vercel → Cloudflare → Render → app) |
| `DEMO_SEED_PASSWORD`, `ADMIN_SEED_PASSWORD` | cualquiera | propias de prueba | propias de producción; la del admin, larga y distinta de la de los clientes; se rotan después de la demo |

- **Mails:** los enlaces de los mails se arman con `WEB_ORIGIN`. En prueba apuntan a la URL estable de `develop`, no a la de cada vista previa.
- **Validación:** con `NODE_ENV=production`, `loadEnv` exige `DATABASE_URL`, `PROXY_SECRET` (≥ 32 caracteres) y `JWT_SECRET` (≥ 32 bytes, desde #36), y `loadMailConfig` exige `MAIL_TRANSPORT=mailjet`, las dos claves de Mailjet, `MAIL_FROM` y una `WEB_ORIGIN` https (desde #35). `loadStorageConfig` exige `SUPABASE_URL` (https) y `SUPABASE_SERVICE_ROLE_KEY` desde #40. Sin ellas, la API no arranca.

## Render (API)

- **Servicio (producción):** `cartio-api` (`https://cartio-api.onrender.com`), región **Virginia (US East)**, instancia Free, **Node `26.14.0`** vía `NODE_VERSION=26` (#31).
- **Build:** `npm ci --include=dev && npm run build -w apps/api` (`--include=dev` porque con `NODE_ENV=production` `npm ci` omite `typescript`; `tsc -b tsconfig.build.json` compila primero `packages/shared` y luego `apps/api` según el ADR 0012). Requiere `ONNXRUNTIME_NODE_INSTALL=skip` para que `onnxruntime-node` no baje binarios CUDA en Linux x64.
- **Start:** `node apps/api/dist/server.js` (desde la raíz del repo, fijado por el ADR 0012 en #29; `server.ts` llegó en #30). Si una variable falta o es inválida, el proceso sale con código 1 y nombra las variables, sin mostrar sus valores.
- **Solo por el proxy:** la API rechaza con 403 (`proxy_required`) los pedidos sin el header `X-Proxy-Secret` que agrega el rewrite de Vercel, o con otro valor, salvo `/api/health`, que usa el health check de Render (`docs/sad.md`).
- **Health check:** `GET /api/health`. `GET /api/health/ready` consulta la base (2 s como máximo; 503 sin detalles si no responde, 30 por minuto por IP) y es la forma de despertar el entorno antes de la demo. Como exige el header del proxy, se llama por la URL de Vercel, no por la de Render.
- **Despliegue:** automático en cada push a la rama del servicio (`develop` durante la Fase 6a; `main` a partir de la primera release).
- **Mails (Mailjet):** probado desde Render el 2026-12-04 (`202 Accepted`, `messageStatus: "success"`). Con remitente Gmail sin dominio propio, el correo llega a **spam** (tenerlo presente en la demo).
- **Memoria:** el plan da 512 MB. Medido el 2026-12-04 con `Xenova/multilingual-e5-small` (`q8`): 1ª corrida (descarga + carga + 1 embedding) en **37,9 s**, RSS de **89,6 MB a 436,2 MB** (heap 21,3 → 175,9 MB); 2ª corrida (`cached: true`) en **596 ms**, RSS estable en **422,6 MB**. Entra sin OOM con ~75–90 MB de margen: cargar el modelo bajo demanda (lazy) y mantener una sola instancia.
- **`trust proxy`:** **`4` saltos** medidos el 2026-12-04 (`cliente → Vercel → Cloudflare → Render → app`; con 3 saltos `req.ip` seguía devolviendo la IP de Vercel).

## Vercel (web)

- **Proyecto:** `cartio-web` (`https://cartio-web-six.vercel.app`), root directory `apps/web`, preset **Next.js** desde #69 (antes `Other`, en la Fase 6a), cambiado en el panel el 2026-12-05. `vercel.json` ya no tiene `framework`, `buildCommand` ni `outputDirectory`, y `skeleton/` se borró (ADR 0013). Probar el proxy en una vista previa queda en #146.
- **Instalación:** `npm ci --include=dev --ignore-scripts`, fijado en `vercel.json` (#146). Con la carpeta raíz en `apps/web`, Vercel instala solo los paquetes de la web (183 según el log del build del 2026-12-05, contra 712 de un `npm ci` del monorepo entero), así que falta `husky` y el `prepare` de la raíz falla con `husky: command not found` (código 127). La web no necesita scripts de instalación: Next y Tailwind traen sus binarios como paquetes opcionales.
- **Build:** se compila `packages/shared` (`tsc -b`) antes de `next build`, porque la web consume su `dist` (ADR 0013).
- **Rewrite de `/api/*`:** resuelto con `apps/web/vercel.json` (`routes` con `transforms` y variables `$API_ORIGIN` y `$PROXY_SECRET` configuradas por entorno en Vercel — no hace falta `@vercel/config` ni `vercel.ts`, hallazgo de #31).
- **Mismo sitio:** el rewrite mantiene el mismo sitio para la cookie de sesión `SameSite=Strict`. La web no tiene una URL de API configurable (`/api/v1` es una constante) ni CORS.
- **Variables del servidor de Next:** `API_ORIGIN` y `PROXY_SECRET`, las mismas que usa `vercel.json`, también las lee `generateMetadata` de la ficha para pedir el comercio a Render (ADR 0013). `STORAGE_ORIGIN`, la tercera, va en la viñeta siguiente. Nunca con el prefijo `NEXT_PUBLIC_`. Como `PROXY_SECRET` queda también en el servidor de Next, si se sospecha que se filtró se rota: se cambia el valor a la vez en Render y en Vercel (Production y Preview) y se vuelven a desplegar los dos. Las públicas (`NEXT_PUBLIC_MAP_TILES_URL`, `NEXT_PUBLIC_MAP_CENTER`) se hornean en el build: cambiarlas exige volver a desplegar.
- **`STORAGE_ORIGIN` (web, #74):** el origen de Supabase Storage, sin ruta ni barra final (`https://<proyecto>.supabase.co`, el origen de `SUPABASE_URL`). Lo lee `proxy.ts` para sumarlo a `img-src` y `connect-src` de la CSP. Solo de servidor: nunca con el prefijo `NEXT_PUBLIC_`. Se carga en Vercel en **Preview** (con el proyecto de prueba) y en **Production** (con el de producción), y se vuelve a desplegar para que lo tome. Sin ella, o con un valor que no sea un origen `https:`, la foto de perfil no se sube (se ve igual si está en `*.supabase.co`, que `img-src` ya permite desde #75); el resto de la web funciona. En local queda vacía: la API responde `503 storage_not_configured` sin Storage.
- **Proxy con el preset de Next:** el rewrite y el SSE se probaron con el preset `Other`. En #146 se repite en una vista previa (header, `/api/health/ready` y SSE); si falla, `proxy.ts` con un ADR.
- **Timeout y SSE:** el rewrite externo corta a los 120 s; el streaming del asistente cierra antes. **SSE probado el 2026-12-04:** los eventos llegan en vivo de a 1 por segundo sin buffering (`X-Vercel-Cache: MISS`, `Cache-Control: no-store`).
- **Caché:** Vercel cachea las respuestas de un rewrite según `Cache-Control`. La API manda `no-store` en todo lo privado.

## Supabase (base y Storage)

- **Proyectos:** dos, prueba (#106) y producción (`cartio-prod`, región **East US (North Virginia)**, creado el 2026-12-04 en #31).
- **Extensiones:** `postgis` y `vector` (las crea la migración `0000`). Versiones reales confirmadas el 2026-12-04: **PostGIS `3.3.7`** y **pgvector `0.8.2`**.
- **Data API y RLS:** al crear cada proyecto, alguien del equipo desactiva la Data API y habilita RLS en todas las tablas, como paso manual de la checklist de abajo. La API entra con su propia cadena de conexión, que no pasa por RLS.
- **Storage:** bucket `images`, de lectura pública, con tipos JPG, PNG y WebP, y 2 MB como máximo. Las subidas usan URLs firmadas que entrega la API.
- **Pausa:** un proyecto sin actividad durante una semana se pausa. Una conexión no lo reactiva: se reanuda desde el panel de Supabase (tarda unos minutos) y después se confirma con `/api/health/ready`. Se revisa el día anterior a la demo.

## Migraciones

Las migraciones las genera `drizzle-kit` y se revisan según `.agents/rules/migrations.md`. Generarlas y aplicarlas requiere el permiso del equipo. **Nunca `drizzle-kit push`.**

**Quién y cómo:** una persona del equipo, a mano, desde su máquina. Ni el CI ni Render las aplican: el plan gratuito de Render no tiene *pre-deploy command*.

**Conexión:**
- **Para migrar:** el pooler de Supabase en **modo sesión** (puerto 5432).
- **Modo transacción** (6543): no sirve para DDL.
- **Conexión directa:** es solo IPv6.

La cadena va en la terminal, nunca en un archivo commiteado. Si falta, drizzle-kit no falla: se conecta a la base local de Docker. Antes de seguir, confirmá que la línea `drizzle-kit → host:puerto/base` muestre el pooler de Supabase y no `localhost`.

### Al crear un proyecto de Supabase

1. Desactivar la Data API (Settings → API).
2. Aplicar las migraciones (pasos de abajo).
3. Habilitar RLS en todas las tablas del esquema `public`, sin políticas: nadie entra por la Data API.
4. Confirmar las versiones de PostGIS y pgvector y anotarlas en `docs/stack.md`.
5. Crear el bucket `images` (Storage → New bucket):
   - **Public bucket:** activado;
   - **Allowed MIME types:** `image/jpeg`, `image/png` e `image/webp`;
   - **File size limit:** 2 MB.

   Cargar en Render `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del proyecto (Settings → API).

**Archivos huérfanos:** las subidas firmadas que nadie confirma (el usuario no termina el flujo) y los archivos cuyo borrado falló (`profile.photo_cleanup_failed` y `review.photo_cleanup_failed` en los logs; las fotos de reseñas quedan en `reviews/<id>/`) quedan ocupando el GB del plan. Para subir un poco no pasa nada; si el bucket crece, borrarlos desde el panel o con una regla de ciclo de vida, y anotarlo acá si se configura.

### Limpieza de imágenes del comercio

Los objetos reemplazados y las subidas sin confirmar pueden quedar en el bucket. Identificá los candidatos en el prefijo `merchants/<id>/` del comercio.

1. Identificá el entorno y el bucket de esa API. Para una ruta candidata, consultá `merchants.logo_url` y `merchants.cover_url` del comercio indicado. Conservá cualquier objeto que siga referenciado.
2. Coordiná una pausa de subidas y confirmaciones de imágenes con el dueño. Para una subida sin confirmar, esperá a que venza la autorización de subida. Volvé a comprobar ambos campos inmediatamente antes de borrar.
3. En **Storage** de Supabase del mismo entorno, borrá únicamente el objeto que verificaste.

### Limpieza de fotos por baja de cuenta

Cuando la API confirma una baja (#41) y falla el borrado en Storage, registrá el pendiente a partir del evento `account.deactivation_photo_cleanup_failed` en los logs de Render. El evento identifica la carpeta (`folder`), su UUID (`ownerId`) y, cuando la referencia tiene un formato válido, la ruta del objeto (`path`).

1. Identificá el entorno y el bucket que usa su API. Si es un avatar, confirmá que el usuario de `avatars/<id>` está dado de baja. Si es una foto de reseña, confirmá que la reseña de `reviews/<id>` tiene `deleted_at`. Conservá los objetos de reseñas vigentes aunque el autor se haya dado de baja.
2. En **Storage** de Supabase del mismo entorno, borrá únicamente el objeto confirmado. Si el evento carece de ruta, revisá el prefijo de la carpeta y el UUID del evento. Verificá que el objeto ya no figure en el bucket y que su enlace público no lo sirva.
3. Si la API se interrumpió después del commit y antes de registrar el fallo, buscá objetos en los prefijos de avatares de cuentas dadas de baja y de reseñas con `deleted_at`. Contrastá su estado con PostgreSQL antes de borrar. El borrado manual mantiene la baja y la revocación de sesiones ya confirmadas.

### Checklist de cada migración

1. La migración es compatible con el código que está corriendo (expand/contract). Una columna nueva obligatoria se agrega primero como nullable o con default.
2. **Antes de mergear el ticket a `develop`**, aplicarla en la base de **prueba**:
   ```bash
   DATABASE_URL="<pooler de prueba, modo sesión>" npm run db:migrate
   ```
3. Verificar con una consulta que el cambio quedó, y que `/api/health/ready` del entorno de prueba responde.
4. Mergear el ticket. Render despliega el código de prueba.
5. **Antes de mergear la release a `main`**, repetir los pasos 2 y 3 contra la base de **producción**. Si la migración borra o transforma datos, hacer antes un `pg_dump`.
6. Mergear la release. Render despliega producción.

Una migración ya aplicada nunca se edita: se corrige con una migración nueva.

## Seed

- **Qué hace:** vacía y recarga la base (`npm run db:seed`). Se niega a correr contra una base remota sin `SEED_ALLOW_REMOTE=1`. "Local" es un host `localhost`, `127.0.0.1` o `db`. `SEED_ALLOW_REMOTE=1` va solo en la terminal de quien lo corre, **nunca** en Render ni en Vercel.
- **Cuándo se corre** en prueba o producción: solo como una recarga deliberada, con permiso. **Nunca para despertar la base.**
- **Usuarios:**
  - los de la demo se crean con el email verificado, para no depender de los mails;
  - sus emails usan el dominio `.invalid`, así ningún mail de recuperación le llega a una persona real;
  - los clientes usan `DEMO_SEED_PASSWORD`;
  - el admin usa `ADMIN_SEED_PASSWORD`, propia de cada entorno;
  - después de la presentación se rotan las dos contraseñas en producción.

## Release

El flujo de ramas está en `CONTRIBUTING.md` › Flujo de trabajo:
- `release/vX.Y.Z` desde `develop`;
- PR a `main` con merge commit;
- tag sobre ese merge;
- PR de `main` a `develop`.

Antes de mergear a `main`, se aplican las migraciones pendientes en producción (checklist, paso 5).

**Rollback:** Render y Vercel permiten volver a desplegar la versión anterior desde su panel. La base no se revierte: se corrige hacia adelante con una migración nueva.
