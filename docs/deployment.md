# Despliegue y entornos

Cómo se despliega Cartio y cómo se aplican las migraciones. Las decisiones están en los ADR 0005, 0010 y 0012. Los límites de cada servicio gratuito, en [stack.md](stack.md) › Servicios externos.

> Estado: el esqueleto de producción (Fase 6a, #31) quedó desplegado y medido el 2026-12-04. El entorno de prueba quedó armado y verificado el 2026-12-12 (#205, Spec 16 #204). Producción pasó a `main` con la release `v0.2.0-beta.1` y quedó verificada en `https://cartio-ar.vercel.app` el 2026-12-14 (#206, Spec 16 #204). Queda pendiente el CI (#105).

## Entornos

| | Local | Prueba | Producción |
|---|---|---|---|
| Rama | la del ticket | `develop` (cada merge) | `main` (cada release o hotfix) |
| Web | Next.js en `:5173` (`next dev -p 5173`) | `https://cartio-dev.vercel.app` (rama `develop`) y las vistas previas de cada PR, **sin login** y con `noindex` | producción de Vercel: `cartio-ar.vercel.app` desde #206 (antes, `cartio-web-six.vercel.app`) |
| API | Node en `:3000` | Render `cartio-api-dev` | Render `cartio-api` |
| Base | Docker: PostgreSQL 17 + PostGIS 3.7 + pgvector | Supabase `cartio-dev` | Supabase `cartio-prod` |
| Mails | Mailpit (SMTP) | Mailjet (API HTTPS) | Mailjet (API HTTPS) |
| Datos | seed de demo | seed de demo | el mismo seed de demo: Cartio es una app demo sin usuarios reales, así que producción también lleva datos ficticios |

- **Sin staging:** no hay rama de staging. `develop` se despliega sola al entorno de prueba.
- **Las dos APIs duermen** a los 15 min sin tráfico: comparten 750 horas gratis por mes. Para dejar producción siempre despierta, ver [Modo portfolio](#modo-portfolio-producción-siempre-despierta). La de producción se mantiene despierta de 08:00 a 24:00 (Argentina) con `.github/workflows/render-keepalive.yml`, un ping cada 10 min a `/api/health/ready` por el rewrite de Vercel (unas 490 h al mes, para dejar horas a la de prueba); de noche duerme. Es de mejor esfuerzo: GitHub puede demorar o saltarse una ejecución, desactiva los workflows programados tras 60 días sin actividad en el repo y el primer ping con la API dormida da una corrida en rojo (503), que es esperable. El workflow corre solo desde `develop` y se puede lanzar a mano (`workflow_dispatch`).
- **La rama de producción de Vercel se fija en `main`** (Settings → Environments → Production → Branch Tracking), aunque la rama por defecto del repo sea `develop`. En Vercel ya está así (confirmado el 2026-12-05): `develop` y las ramas de los tickets se despliegan como vistas previas. Render `cartio-api` (producción) despliega desde `main` desde el 2026-12-14 (#206), y `cartio-api-dev` (prueba), desde `develop`. Cada entorno tiene su API y su base.

## Acceso del equipo

- **Las URLs del entorno de prueba son públicas:** `cartio-dev.vercel.app` y las vistas previas de los PR se abren sin cuenta de Vercel. El plan Hobby no permite sumar miembros, así que la protección de Vercel se desactivó (2026-12-12, #205).
- **Los paneles de Vercel y Render** los maneja solo el dueño de las cuentas. Ninguno de los dos permite miembros en su plan gratuito.
- **Supabase** permite invitar a la organización, pero la invitación llega también a `cartio-prod`. Por eso no se invita a nadie por ahora.
- **Si algo falla en prueba,** quien lo vio pasa el `requestId` de la respuesta de error, y el dueño lo busca en los logs de `cartio-api-dev` en Render.

## Variables por entorno

La lista completa, con su descripción, está en `apps/api/.env.example` y `apps/web/.env.example`.

**Regla:** cada entorno tiene **sus propios secretos**. **Nunca se repiten** entre prueba y producción, así un token de prueba no vale en producción:
- `JWT_SECRET`, `QR_TOKEN_SECRET` y `PROXY_SECRET`;
- `DATABASE_URL`;
- las claves de Mailjet, Supabase y los proveedores de IA configurados (`GROQ_API_KEY` / `LLM_API_KEY`, `OPENROUTER_API_KEY`, etc.);
- `DEMO_SEED_PASSWORD` y `ADMIN_SEED_PASSWORD`.

| Variable | Local | Prueba | Producción |
|---|---|---|---|
| `NODE_ENV` | `development` | `production` | `production` |
| `WEB_ORIGIN` | `http://localhost:5173` | URL estable de la rama `develop` en Vercel | URL de producción de Vercel |
| `JWT_SECRET` | necesario para login y refresh | secreto propio de al menos 32 bytes | secreto propio de al menos 32 bytes |
| `QR_TOKEN_SECRET` | opcional para arrancar. Las rutas de QR responden 503 si falta | para habilitar QR, secreto propio de al menos 32 bytes distinto de `JWT_SECRET` | para habilitar QR, secreto propio de al menos 32 bytes distinto de `JWT_SECRET` |
| `REFRESH_TOKEN_TTL_DAYS` | 7 por defecto | 7 por defecto | 7 por defecto |
| `DATABASE_URL` | opcional: sin definir, Docker en `localhost:DB_PORT` | pooler de Supabase de prueba, en **modo transacción** (puerto 6543); con la conexión directa (`db.<ref>.supabase.co`, solo IPv6) la API no conecta y `/api/health/ready` responde 503 a los 2 s (visto en #205) | pooler de Supabase de producción, en modo transacción |
| `DB_PORT` (`.env` de la raíz) | opcional, `5432` por defecto: lo usan Docker Compose y la URL local | — | — |
| `MAIL_TRANSPORT` | `smtp` | `mailjet` | `mailjet` |
| `MAIL_FROM` | cualquiera | la dirección validada en Mailjet | la dirección validada en Mailjet |
| `ADMIN_CONTACT_EMAIL` (#291) | opcional (sin ella, `/sumar-comercio` responde `503`) | email del equipo que recibe solicitudes de `/sumar-comercio` | email del equipo que recibe solicitudes de `/sumar-comercio` |
| `MAILJET_API_KEY`, `MAILJET_API_SECRET` | — | las de Mailjet | las de Mailjet |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | opcionales: sin ellas, Storage responde 503 | las del proyecto de prueba | las del proyecto de producción |
| `STORAGE_BUCKET` | `images` | `images` | `images` |
| `NODE_VERSION` (Render) | — | `26` | `26` (confirmado `26.14.0` en #31) |
| `ONNXRUNTIME_NODE_INSTALL` (Render) | — | `skip` | `skip` (evita bajar binarios CUDA en Linux x64 durante `npm ci`) |
| `PROXY_SECRET` | vacío (sin control) | secreto propio, de 32 caracteres o más | secreto propio, de 32 caracteres o más; también se carga en Vercel para el header `X-Proxy-Secret` del rewrite. Con `NODE_ENV=production`, si falta, la API no arranca |
| `TRUST_PROXY_HOPS` | `0` | `4` | `4` (medido en #31: cliente → Vercel → Cloudflare → Render → app). Los Server Actions de `/sumar-comercio` (#302) y de pedir el enlace de recuperación (#310) llegan por otro camino (función de Vercel → Cloudflare → Render) y reenvían la IP del cliente en `X-Forwarded-For`: **verificar en `cartio-dev` que `req.ip` sea la del cliente** (en `/sumar-comercio`, el 4.º envío desde un dispositivo da 429 y un envío desde otro pasa; en `/recuperar-contrasena`, con emails distintos, el 11.º pedido en una hora desde un dispositivo da 429 y uno desde otro pasa) |
| `BUSINESS_TZ` | `America/Argentina/Buenos_Aires` | opcional, el mismo valor | opcional, el mismo valor. Define el día de negocio de las visitas y los límites diarios (RN-40) |
| `LOG_LEVEL` | `debug` | `info` si no se define | `info` si no se define. Nivel de pino (`debug`, `info`, `warn`, `error`) |
| `LLM_API_KEY` | opcional: sin ella (ni `GROQ_API_KEY`), el asistente responde `503 assistant_unavailable` | key de Groq propia de prueba. **Obligatoria** (`NODE_ENV=production`) salvo que otra entrada de `ASSISTANT_PROVIDER_CHAIN` tenga clave | key de Groq propia de producción, distinta de la de prueba. **Obligatoria** salvo otra clave activa en la cadena |
| `ASSISTANT_PROVIDER_CHAIN` (#324) | opcional: deriva de `LLM_MODEL` y `LLM_FALLBACK_MODEL` sobre `groq` | lista ordenada `proveedor:modelo` (ej. `groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b,openrouter:z-ai/glm-5.3:free`) | mismo formato con los modelos aprobados por eval |
| `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GOOGLE_API_KEY`, `MISTRAL_API_KEY`, `CEREBRAS_API_KEY` (#324) | opcionales; proveedores sin clave se saltean | claves de prueba para los proveedores habilitados en la cadena | claves de producción propias; nunca compartir entre entornos |
| `GROQ_DAILY_TOKEN_LIMIT`, `OPENROUTER_DAILY_TOKEN_LIMIT`, `GOOGLE_DAILY_TOKEN_LIMIT`, `MISTRAL_DAILY_TOKEN_LIMIT`, `CEREBRAS_DAILY_TOKEN_LIMIT` (#324) | opcionales; usan `ASSISTANT_DAILY_TOKEN_LIMIT` | opcionales (enteros entre `10000` y `100000000`) | ajustados a la cuota diaria gratuita real de cada proveedor |
| `EMBEDDINGS_PRELOAD` | `true` por defecto | `true` por defecto | `true` por defecto. Con `false` la API no carga el modelo ni completa embeddings pendientes al arrancar (queda la carga en la primera consulta). Mirar la memoria en Metrics tras un deploy: el pico medido es de unos 436 MB de 512 |
| `ASSISTANT_DAILY_TOKEN_LIMIT` | `150000` por defecto | `150000` por defecto | `150000` por defecto (cerca del 75 % de los ~200.000 tokens diarios del plan gratuito de Groq). Entero entre 10.000 y 100.000.000; funciona además como límite diario por defecto de cada proveedor de la cadena (`#324`). Al llegar, el asistente responde 503 `assistant_server_busy` con `Retry-After`, sin descontar consultas (RN-31, RN-44) |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_FALLBACK_MODEL` | opcionales | opcionales | opcionales, con los valores por defecto de Groq (`https://api.groq.com/openai/v1`, `openai/gpt-oss-120b` y `openai/gpt-oss-20b`). `LLM_BASE_URL` tiene que ser https y `LLM_FALLBACK_MODEL`, distinto de `LLM_MODEL` |
| `DEMO_SEED_PASSWORD`, `ADMIN_SEED_PASSWORD` | cualquiera | propias de prueba | propias de producción, no las de prueba; la del admin, larga y distinta de la de los clientes. La demo queda online y no hay cuentas reales, así que no se rotan por la presentación: se rotan si se filtran |
| `DEMO_MODE` (API) y `NEXT_PUBLIC_DEMO_MODE` (Web) | `false` por defecto | `false` por defecto (`true` si se habilita la demo en un clic) | `false` por defecto (`true` solo si se habilita la demo pública). Deben coincidir en API y Web: habilita `/demo` y `POST /api/v1/auth/demo-login` únicamente para 3 cuentas `.invalid` del seed (nunca la de admin) |

- **Mails:** los enlaces de los mails se arman con `WEB_ORIGIN`. En prueba apuntan a la URL estable de `develop`, no a la de cada vista previa. En local los mails se ven en Mailpit (http://localhost:8025) y, sin levantar nada, `npm run mail:preview -w apps/api` escribe cada plantilla en `os.tmpdir()/cartio-mail-preview/` para abrirla en el navegador (#433).
- **Validación:** con `NODE_ENV=production`, `loadEnv` exige `DATABASE_URL`, `PROXY_SECRET` (≥ 32 caracteres), `JWT_SECRET` (≥ 32 bytes, desde #36) y al menos una clave utilizable en `ASSISTANT_PROVIDER_CHAIN` (`LLM_API_KEY`/`GROQ_API_KEY` por defecto, o cualquier clave de proveedor activo en la cadena, desde `#324`), y `loadMailConfig` exige `MAIL_TRANSPORT=mailjet`, las dos claves de Mailjet, `MAIL_FROM` y una `WEB_ORIGIN` https (desde #35). `loadStorageConfig` exige `SUPABASE_URL` (https) y `SUPABASE_SERVICE_ROLE_KEY` desde #40. Sin ellas, la API no arranca.

## Render (API)

- **Servicio (producción):** `cartio-api` (`https://cartio-api.onrender.com`), región **Virginia (US East)**, instancia Free, **Node `26.14.0`** vía `NODE_VERSION=26` (#31).
- **Servicio (prueba):** `cartio-api-dev` (`https://cartio-api-dev.onrender.com`), en el mismo workspace, proyecto `My project`, entorno `Prueba`. Misma región, instancia, build, start y health check que producción; rama `develop` y secretos propios (#205).
- **Build:** `npm ci --include=dev && npm run build -w apps/api` (`--include=dev` porque con `NODE_ENV=production` `npm ci` omite `typescript`; `tsc -b tsconfig.build.json` compila primero `packages/shared` y luego `apps/api` según el ADR 0012). Requiere `ONNXRUNTIME_NODE_INSTALL=skip` para que `onnxruntime-node` no baje binarios CUDA en Linux x64.
- **Start:** `node apps/api/dist/server.js` (desde la raíz del repo, fijado por el ADR 0012 en #29; `server.ts` llegó en #30). Si una variable falta o es inválida, el proceso sale con código 1 y nombra las variables, sin mostrar sus valores.
- **Si el deploy compila pero la API no arranca** (`Exited with status 1` y `Configuración inválida` en el log): falta o es inválida una variable de entorno. El log **no dice cuál**, porque `server.ts` registra solo el nombre del error, y Render no da shell en el plan gratuito. Se compara la lista de variables del servicio contra las condiciones de `loadEnv`, `loadMailConfig` y `loadStorageConfig` (las variables y cuáles son obligatorias están en la tabla de arriba y en `apps/api/.env.example`). Render no reemplaza un deploy que falla: sigue sirviendo la versión anterior. Pasó en #206: `cartio-api` no tenía `SUPABASE_URL` ni `SUPABASE_SERVICE_ROLE_KEY` y la API en vivo era todavía el esqueleto de la Fase 6a (7 rutas en `/api/docs`). Sirve como chequeo de un deploy sano: `/api/docs` por la URL de Vercel lista decenas de rutas.
- **Solo por el proxy:** la API rechaza con 403 (`proxy_required`) los pedidos sin el header `X-Proxy-Secret` que agrega el rewrite de Vercel, o con otro valor, salvo `/api/health`, que usa el health check de Render (`docs/sad.md`).
- **Health check:** `GET /api/health`. `GET /api/health/ready` consulta la base (2 s como máximo; 503 sin detalles si no responde, 30 por minuto por IP) y es la forma de despertar el entorno antes de la demo. Como exige el header del proxy, se llama por la URL de Vercel, no por la de Render.
- **Despliegue:** automático en cada push a la rama del servicio (`main` para `cartio-api` y `develop` para `cartio-api-dev`).
- **Mails (Mailjet):** probado desde Render el 2026-12-04 (`202 Accepted`, `messageStatus: "success"`). Con remitente Gmail sin dominio propio, el correo llega a **spam** (tenerlo presente en la demo).
- **Memoria:** el plan da 512 MB. Medido el 2026-12-04 con `Xenova/multilingual-e5-small` (`q8`): 1ª corrida (descarga + carga + 1 embedding) en **37,9 s**, RSS de **89,6 MB a 436,2 MB** (heap 21,3 → 175,9 MB); 2ª corrida (`cached: true`) en **596 ms**, RSS estable en **422,6 MB**. Entra sin OOM con ~75–90 MB de margen: cargar el modelo bajo demanda (lazy) y mantener una sola instancia.
- **Arranque en frío (#300):** después de un rato sin uso, el primer pedido tardó **61 s** y `GET /api/health/ready` devolvió 503 (medido el 2026-12-19 por `cartio-ar.vercel.app`); con la API despierta, `/ready` responde 200 en 0,6 s y `/api/v1/merchants` en 0,4 s. La web reintenta hasta 90 s (con un techo de 12 intentos; `apps/web/src/lib/api/retry.ts`), así que un 502 o 503 que sigue después de eso no es solo el arranque: se mira en Render.
- **Runbook, la app publicada no carga los comercios:**
  1. Abrí `https://cartio-ar.vercel.app/api/health/ready` y esperá hasta 90 s. Si responde 200, era el arranque en frío.
  2. Si sigue en 502 o 503, en Render › `cartio-api` mirá **Events** (¿"Ran out of memory"? ¿deploy fallido?), **Logs** del arranque y **Metrics** de memoria.
  3. Sin memoria: poné `EMBEDDINGS_PRELOAD=false` (ver la tabla de variables) y volvé a desplegar.
  4. Con 503 en `/ready` y la API arriba, revisá si Supabase está pausado (ver la sección de Supabase).
  5. Antes de una demo, despertá el servicio con `/api/health/ready` unos minutos antes.
- **`trust proxy`:** **`4` saltos** medidos el 2026-12-04 (`cliente → Vercel → Cloudflare → Render → app`; con 3 saltos `req.ip` seguía devolviendo la IP de Vercel).

### Cadena de proveedores y modelos evaluados (#324)

Mediciones de referencia documentadas en `docs/adr/0015-ai-sdk-and-free-provider-chain.md` (antes de la integración completa; la línea de base de 34 preguntas `smoke` de `eval:coverage` del bucle anterior está en `docs/eval/assistant-baseline.md`). Antes de habilitar un modelo nuevo (como `openrouter:z-ai/glm-5.3:free`) en producción, hay que correr `eval:assistant` y `eval:coverage` (`EVAL_SUBSET=smoke`) con claves reales y registrar los resultados acá:

| Proveedor:modelo | Papel | Capacidades (`tools` / `jsonMode`) | Medición de referencia y estado (`ADR 0015`) |
|---|---|---|---|
| `groq:openai/gpt-oss-120b` | Principal | `true` / `true` | `ADR 0015`: `13` preguntas (`4` correctas, `100 %` de restricciones antes de `responder`), cupo ~`100` pedidos/día. Pendiente de corrida `eval:assistant` + `eval:coverage` con el bucle `#323` en el entorno de prueba. |
| `groq:openai/gpt-oss-20b` | Secundario Groq (cupo propio) | `true` / `true` | `ADR 0015`: `10` preguntas (`40 %` exactitud, `100 %` restricciones, `2,6` llamadas/pregunta). Pendiente de corrida `eval:coverage` con `#323`. |
| `openrouter:z-ai/glm-5.3:free` | Respaldo gratuito (solo texto anonimizado) | `true` / `false` (usa prompt JSON + Zod hasta implementar `responder`) | **Pendiente de aprobación para producción:** no activar en `ASSISTANT_PROVIDER_CHAIN` de prod sin correr `eval:assistant` y `eval:coverage` (`smoke`) con `OPENROUTER_API_KEY` real (`429` previo en `#321`). |

### Modo portfolio: producción siempre despierta
Para tener la app publicada sin fecha de fin (por ejemplo, en un portfolio) con los planes gratuitos. Condiciones y números verificados el 2026-12-20; antes de apoyarte en ellos, confirmalos en el panel de Render, porque el plan gratuito puede cambiar.

- **La cuenta:** las 750 horas por mes las comparten todos los servicios gratuitos del workspace. Un mes de 31 días tiene 744 h: una sola API despierta las 24 h entra con 6 h de margen (en uno de 30 días, 720 h). Con dos APIs despiertas no alcanza. Por eso en este modo solo `cartio-api` consume horas.
- **Pasos:**
  1. En Render, suspender `cartio-api-dev` (Settings › Suspend). No se borra: una API suspendida no consume horas. Mientras esté suspendida, `cartio-dev.vercel.app` no funciona y Render no despliega `develop`.
  2. En un monitor externo gratuito (UptimeRobot, cron-job.org u otro), un chequeo `GET https://cartio-ar.vercel.app/api/health/ready` cada 5 min, con la respuesta `200` como esperada. Pasa por el rewrite de Vercel y llega a Render, igual que el ping del workflow. Render duerme a los 15 min sin tráfico, así que cada 5 o 10 min alcanza.
  3. Dejar `.github/workflows/render-keepalive.yml` como respaldo: no se puede confiar en él solo, porque GitHub saltea ejecuciones y desactiva los workflows programados tras 60 días sin actividad en el repo.
  4. Después de la primera semana, mirar en el panel de Render las horas gratuitas consumidas y confirmar que no se acercan a 750.
- **Efecto en la base:** `/api/health/ready` consulta la base de datos, así que el ping también genera actividad en Supabase. Es probable que evite la pausa por inactividad del plan gratuito, pero no está verificado: confirmalo en la sección de Supabase.
- **Volver al modo normal:** reanudar `cartio-api-dev` en Render (Resume) y desplegar `develop`; pausar el chequeo del monitor o dejarlo solo en horario de uso (unas 490 h al mes con 08:00 a 24:00, lo que deja unas 250 h a la API de prueba).
- **Lo que no garantiza:** Render puede reiniciar una instancia gratuita cuando quiera (deploys, mantenimiento) y ese primer pedido tarda como un arranque en frío; la web igual avisa y reintenta hasta 90 s (ver Arranque en frío). Tampoco cubre los cambios en las condiciones del plan gratuito de Render o de Supabase, ni los límites de Groq para el asistente.
- **Alternativa de pago:** una instancia Render Starter no duerme y no depende de las horas gratuitas. El proyecto de curso usaba solo servicios gratuitos; para un portfolio es una decisión de la persona dueña.

## Vercel (web)

- **Proyecto:** `cartio-web` (producción en `https://cartio-ar.vercel.app`), root directory `apps/web`, preset **Next.js** desde #69 (antes `Other`, en la Fase 6a), cambiado en el panel el 2026-12-05. `vercel.json` ya no tiene `framework`, `buildCommand` ni `outputDirectory`, y `skeleton/` se borró (ADR 0013). El proxy con este preset quedó verificado en #205 (absorbió #146).
- **Instalación:** `npm ci --include=dev --ignore-scripts`, fijado en `vercel.json` (#146). Con la carpeta raíz en `apps/web`, Vercel instala solo los paquetes de la web (183 según el log del build del 2026-12-05, contra 712 de un `npm ci` del monorepo entero), así que falta `husky` y el `prepare` de la raíz falla con `husky: command not found` (código 127). La web no necesita scripts de instalación: Next y Tailwind traen sus binarios como paquetes opcionales.
- **Build:** se compila `packages/shared` (`tsc -b`) antes de `next build`, porque la web consume su `dist` (ADR 0013).
- **Rewrite de `/api/*`:** resuelto con `apps/web/vercel.json` (`routes` con `transforms` y variables `$API_ORIGIN` y `$PROXY_SECRET` configuradas por entorno en Vercel — no hace falta `@vercel/config` ni `vercel.ts`, hallazgo de #31).
- **Cookie indicadora (#301, ADR 0014):** además de la de refresh (`Path=/api/v1/auth`, `Strict`), la API emite `__Host-cartio-session` (`Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, sin secretos) para que `proxy.ts` redirija al login. **Desplegar primero la API y después la web**; quien ya tenía sesión ve el login una vez.
- **Mismo sitio:** el rewrite mantiene el mismo sitio para la cookie de sesión `SameSite=Strict`. La web no tiene una URL de API configurable (`/api/v1` es una constante) ni CORS.
- **Variables del servidor de Next:** `API_ORIGIN` y `PROXY_SECRET`, las mismas que usa `vercel.json`, también las lee `generateMetadata` de la ficha para pedir el comercio a Render (ADR 0013). `STORAGE_ORIGIN`, la tercera, va en la viñeta siguiente. Nunca con el prefijo `NEXT_PUBLIC_`. Como `PROXY_SECRET` queda también en el servidor de Next, si se sospecha que se filtró se rota: se cambia el valor a la vez en Render y en Vercel (Production y Preview) y se vuelven a desplegar los dos. Las públicas (`NEXT_PUBLIC_MAP_TILES_URL`, `NEXT_PUBLIC_MAP_CENTER`, `NEXT_PUBLIC_DEMO_MODE`) se hornean en el build: cambiarlas exige volver a desplegar. Desde #449, `API_ORIGIN` y `PROXY_SECRET` también las usa `sitemap.xml`. Canonical, Open Graph, `robots.txt`, `sitemap.xml` y `llms.txt` arman la dirección con `VERCEL_PROJECT_PRODUCTION_URL`, que la define Vercel (requiere **Enable access to System Environment Variables**); sin ella queda `http://localhost:5173`.
- **`STORAGE_ORIGIN` (web, #74):** el origen de Supabase Storage, sin ruta ni barra final (`https://<proyecto>.supabase.co`, el origen de `SUPABASE_URL`). Lo lee `proxy.ts` para sumarlo a `img-src` y `connect-src` de la CSP. Solo de servidor: nunca con el prefijo `NEXT_PUBLIC_`. Se carga en Vercel en **Preview** (con el proyecto de prueba) y en **Production** (con el de producción), y se vuelve a desplegar para que lo tome. Sin ella, o con un valor que no sea un origen `https:`, la foto de perfil no se sube (se ve igual si está en `*.supabase.co`, que `img-src` ya permite desde #75); el resto de la web funciona. En local queda vacía: la API responde `503 storage_not_configured` sin Storage.
- **Entorno público:** el entorno de prueba se trata como **público**. Va sin datos reales, sin emails de personas reales en el seed (`.test` o `.invalid`) y con contraseñas de demo propias de prueba. `noindex` no es un control de acceso. **Git Fork Protection** tiene que seguir activada. Si se sospecha una filtración (por ejemplo, alguien con push despliega código que lee `process.env.PROXY_SECRET`), se rota el `PROXY_SECRET` de Preview en Vercel y en `cartio-api-dev`. Las keys de Groq y Mailjet de prueba se rotan sin tocar las de producción.
- **Dominios** (#205):
  - `cartio-dev.vercel.app`, asignado a la rama `develop` (entorno Preview);
  - `cartio-ar.vercel.app`, asignado a Production (rama `main`), desde #206 (2026-12-14);
  - `cartio-web-six.vercel.app`, el de producción hasta #206, se quitó el 2026-12-14 y ya no responde.
- **Variables por entorno:** `API_ORIGIN` y `PROXY_SECRET` tienen dos valores, uno en **Production** y otro en **Preview**, que apuntan a `cartio-api` y a `cartio-api-dev`. `STORAGE_ORIGIN` también: en Preview apunta a `cartio-dev` y en Production, a `cartio-prod` (#206). Las `NEXT_PUBLIC_MAP_*` van en todos los entornos.
- **Deployment Protection desactivada** (2026-12-12, #205): Hobby no permite sumar miembros y la protección por contraseña es paga. Las vistas previas solo llegan a la API y la base de prueba, con secretos distintos de producción. **Git Fork Protection** sigue activada.
- **Fichas en modo demo (#449):** con `NEXT_PUBLIC_DEMO_MODE=true`, las fichas de comercios llevan `noindex` y no entran a `sitemap.xml`: son ficticios y usan direcciones reales. El resto del sitio se indexa. Apagada la variable, se indexan (requiere un build nuevo).
- **`noindex` fuera de producción:** `proxy.ts` agrega `X-Robots-Tag: noindex` a las páginas cuando `VERCEL_ENV !== 'production'`. Necesita **Enable access to System Environment Variables**, que ya está activado en Settings → Environment Variables.
- **`noindex` verificado** (2026-12-14): `curl.exe -I https://cartio-dev.vercel.app/` devuelve `X-Robots-Tag: noindex`, y la portada de producción (`cartio-ar.vercel.app`) no lo lleva.
- **Proxy con el preset de Next:** verificado el 2026-12-12 sobre `cartio-dev.vercel.app` (#205, que absorbió #146):
  - `/api/health/ready` responde `200` y llega a la base;
  - con `X-Proxy-Secret: falso` también responde `200`, porque el header del cliente no pisa al del proxy;
  - la página trae la CSP con nonce, `frame-ancestors 'none'` y Storage en `img-src` y `connect-src`, más `nosniff`, `referrer-policy` y `permissions-policy`;
  - `/api/health` conserva sus headers (`cache-control: no-store` y su CSP);
  - el login y la recarga mantienen la sesión.

  El SSE con el preset de Next se prueba en #101, cuando exista el endpoint.
- **Timeout y SSE:** el rewrite externo corta a los 120 s; el streaming del asistente cierra antes. **SSE probado el 2026-12-04:** los eventos llegan en vivo de a 1 por segundo sin buffering (`X-Vercel-Cache: MISS`, `Cache-Control: no-store`).
- **Caché:** Vercel cachea las respuestas de un rewrite según `Cache-Control`. La API manda `no-store` en todo lo privado.

## Supabase (base y Storage)

- **Proyectos:** dos, los que permite el plan gratuito, en la misma organización y región (**East US (North Virginia)**):
  - `cartio-prod` (producción), creado el 2026-12-04 en #31. En #206 (2026-12-14) tenía las migraciones `0000`–`0004`, se creó el bucket `images` y se cargó el seed de demo;
  - `cartio-dev` (prueba), creado el 2026-12-12 en #205, con migraciones `0000`–`0004`, RLS en 23 tablas (`spatial_ref_sys` es de PostGIS y queda afuera), PostGIS `3.3.7`, pgvector `0.8.2`, bucket `images` y el seed actual.
- **Keys legacy:** la API usa la key legacy `service_role` (JWT) en `SUPABASE_SERVICE_ROLE_KEY`, porque `storage.ts` la manda también en `Authorization: Bearer`, y las keys nuevas `sb_secret_…` no son JWT. Supabase retira las legacy a principios de 2027: antes hay que adaptar `storage.ts` y cambiar la key en los dos entornos.
- **Extensiones:** `postgis` y `vector` (las crea la migración `0000`) y, desde #275, `unaccent` y `pg_trgm` con la función `f_unaccent` (las crea la migración `0005`). Versiones reales confirmadas el 2026-12-04: **PostGIS `3.3.7`** y **pgvector `0.8.2`**. **Antes de aplicar `0005` en cada proyecto**, confirmar con una consulta de solo lectura (`select name, installed_version from pg_available_extensions where name in ('unaccent','pg_trgm')`) que están disponibles y en qué esquema quedan. **Orden de despliegue:** primero las migraciones `0005` y `0006` (la `0006` agrega columnas generadas a `menu_items`, `merchants` y `reviews`: reescribe las tres tablas con un lock corto, aceptable con el volumen actual) y después la API.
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
   - Si crea tablas nuevas en el esquema `public` (por ejemplo `places` en `0010`), habilitar RLS sin políticas en Supabase para mantener bloqueado el acceso por Data API.
2. **Antes de mergear el ticket a `develop`**, aplicarla en la base de **prueba**:
   ```bash
   DATABASE_URL="<pooler de prueba, modo sesión>" npm run db:migrate
   ```
3. Verificar con una consulta que el cambio quedó, y que `/api/health/ready` del entorno de prueba responde.
4. Mergear el ticket. Render despliega el código de prueba.
5. **Antes de mergear la release a `main`**, repetir los pasos 2 y 3 contra la base de **producción**. Si la migración borra o transforma datos, hacer antes un `pg_dump`.
6. Mergear la release. Render despliega producción.

Una migración ya aplicada nunca se edita: se corrige con una migración nueva.

### Migración 0009 (anonimización, #322)

- Agrega columnas `*_redacted` y `redaction_version` a `reviews`, `review_replies` y `review_menu_items`, y recrea `search_tsv` y su índice `ix_reviews_search` desde las columnas anonimizadas. Bloquea `reviews` unos segundos.
- **Compatibilidad:** hasta que la API nueva anonimiza, las reseñas existentes quedan con `redaction_version = 0` y la API y el asistente no las muestran (falla cerrado, RN-42). Por eso se despliega la API nueva justo después de la migración.
- **No hace falta un paso manual de backfill:** al arrancar, la API anonimiza en segundo plano las reseñas y respuestas pendientes (unos segundos con cientos de filas) y después completa los embeddings. Es idempotente y no toca el original. Si querés correrlo sin reiniciar: `npm run backfill:redaction -w apps/api` muestra cuántas hay pendientes, y con `--apply` las procesa.
- **Instancias solapadas y rollback:** mientras conviva código viejo con la base migrada (despliegue con dos instancias, o una vuelta atrás), el código viejo inserta reseñas sin las columnas anonimizadas: quedan con versión 0 y ocultas. La API nueva las anonimiza en el próximo arranque; si no querés esperar, `npm run backfill:redaction -w apps/api -- --apply`.
- **Verificación:** después de desplegar, `SELECT count(*) FROM reviews WHERE redaction_version < 1;` tiene que dar 0 en pocos minutos.
- **Revertir:** desplegar la versión anterior del código. Las columnas nuevas no molestan; el original no se modificó.

### Migración 0010 (catálogo del agente, #325)

- Crea la tabla `places` (con índices GiST espaciales y trigrama sobre `name`), las funciones SQL `STABLE` `merchant_insights_for_redaction(p_redaction_version)` y `menu_item_insights_for_redaction(p_redaction_version)`, y las vistas `WITH (security_invoker = true)` `merchant_insights` y `menu_item_insights`.
- **Seguridad en Supabase:** habilitar RLS sin políticas sobre `public.places` (`ALTER TABLE public.places ENABLE ROW LEVEL SECURITY;`) en Supabase al aplicar la migración.
- **Compatibilidad y vistas con `REDACTION_VERSION`:** la API consulta siempre las funciones parametrizadas pasando `REDACTION_VERSION` desde `@cartio/shared` (falla cerrado bajo RN-42). Las vistas `merchant_insights` y `menu_item_insights` fijan el literal `p_redaction_version = 1` solo para inspección SQL manual: **no** consultarlas desde la API, y si `REDACTION_VERSION` sube en el futuro, crear una migración que las recree con la nueva versión.
- **Datos iniciales de `places`:** en entornos nuevos o al recargar el seed (`npm run db:seed`), se cargan los 12 lugares de Corrientes capital. En bases existentes donde no se quiera reiniciar con el seed, cargar los 12 lugares con el catálogo de `apps/api/src/db/seed/catalog/places.ts` antes o después del despliegue (la app tolera `places` vacío devolviendo `[]`).
- **Verificación:** `SELECT count(*) FROM places;` (debe devolver 12 tras cargar los lugares) y `SELECT count(*) FROM merchant_insights_for_redaction(1);`.
- **Revertir:** desplegar la versión anterior del código; las vistas, funciones y la tabla `places` no afectan a endpoints previos.

### Migración 0011 (cadena de proveedores, #324)

- **Orden de despliegue obligatorio:** **aplicar primero la migración `0011` y habilitar RLS en Supabase antes de desplegar la API nueva**; cada consulta al asistente ejecuta `SELECT` sobre `assistant_provider_state`, por lo que desplegar la API antes de la migración rompe el asistente con 500.
- Crea la tabla `assistant_provider_state` (`provider_key`, `paused_until`, `pause_reason`, `tokens_used_today`, `usage_day` en UTC, `updated_at`) para persistir pausas y tokens diarios de la cadena de proveedores del asistente entre reinicios de Render.
- **Seguridad en Supabase:** habilitar RLS sin políticas sobre `public.assistant_provider_state` (`ALTER TABLE public.assistant_provider_state ENABLE ROW LEVEL SECURITY;`) en Supabase al aplicar la migración.
- **Compatibilidad:** si `ASSISTANT_PROVIDER_CHAIN` no se configura, la API deriva la cadena por defecto desde `LLM_MODEL` y `LLM_FALLBACK_MODEL` con `GROQ_API_KEY`/`LLM_API_KEY`.
- **Verificación:** `SELECT count(*) FROM assistant_provider_state;` (0 filas iniciales hasta la primera llamada o pausa).
- **Revertir:** desplegar la versión anterior del código; la tabla nueva no interfiere con versiones previas.

### Migración 0012 (caché semántico de planes, #326)

- **Orden de despliegue recomendado:** aplicar primero la migración `0012` y habilitar RLS en Supabase antes de desplegar la API nueva. Si la API nueva se despliega antes de migrar, degrada de forma segura registrando `assistant.plan_cache_failed` (`warn`) y planificando con el LLM sin cortar las consultas.
- Crea la tabla `assistant_plan_cache` (`question_normalized` único, `embedding vector(384)` con índice HNSW `ix_assistant_plan_cache_embedding`, `spec jsonb`, `prompt_version`, `hits`, `created_at`, `last_used_at`) para reutilizar planes validados de preguntas independientes ya anonimizadas (`RN-42`, `RN-45`).
- **Seguridad en Supabase:** habilitar RLS sin políticas sobre `public.assistant_plan_cache` (`ALTER TABLE public.assistant_plan_cache ENABLE ROW LEVEL SECURITY;`) en Supabase al aplicar la migración.
- **Compatibilidad:** la versión `prompt_version` (`spec-v1-r<REDACTION_VERSION>-<hash>`) incluye `REDACTION_VERSION` y el hash de `DEFAULT_QUERY_UNDERSTANDING_PROMPT`; con `#331` o al subir `REDACTION_VERSION`, las entradas previas quedan invalidadas automáticamente y se purgan en la próxima escritura.
- **Verificación:** `SELECT count(*) FROM assistant_plan_cache;` (0 filas iniciales hasta el primer `miss` cacheable).
- **Revertir:** desplegar la versión anterior del código; la tabla nueva no interfiere con versiones previas.

### Migración 0013 (sinónimos de búsqueda, #331)

- **Orden de despliegue recomendado:** aplicar la migración `0013` y habilitar RLS en Supabase antes de desplegar la API nueva. Si la API se despliega antes o `search_synonyms` aún no tiene filas, `AssistantQueryUnderstandingService` degrada al catálogo por defecto en memoria sin cortar consultas.
- Crea la tabla `search_synonyms` (`id` UUID, `term`, `target_kind`, `target_value`, `created_at`, con unicidad `uq_search_synonyms_term` sobre `(term)`, índice `ix_search_synonyms_target_kind` y checks de longitud y `target_kind`).
- **Seguridad en Supabase:** habilitar RLS sin políticas sobre `public.search_synonyms` (`ALTER TABLE public.search_synonyms ENABLE ROW LEVEL SECURITY;`) en Supabase al aplicar la migración.
- **Datos iniciales:** `npm run db:seed` carga las 56 entradas curadas de `apps/api/src/db/seed/catalog/search-synonyms.ts`; en bases existentes sin reinicio de seed, insertarlas de forma idempotente (`ON CONFLICT (term) DO NOTHING`).
- **Verificación:** `SELECT count(*) FROM search_synonyms;` (debe devolver 56 tras poblarla).
- **Revertir:** desplegar la versión anterior del código; la tabla nueva no interfiere con versiones previas.

### Migración 0014 (memoria de preferencias, #327)

- **Orden de despliegue recomendado:** desplegar `apps/web` (Vercel), aplicar la migración `0014` y habilitar RLS en Supabase, y recién después desplegar la API nueva. Si la API se despliega antes, las consultas siguen funcionando (la lectura de la memoria falla cerrada y se trata como apagada, con `assistant.memory_load_failed`), pero los endpoints `/api/v1/assistant/memories` responden error hasta que existan las tablas.
- Crea `assistant_memory_settings` (consentimiento por cliente) y `assistant_memories` (preferencias, con checks de clave, polaridad, origen, estado y vencimiento, e índices únicos parciales). Ver `docs/data_model.md`.
- **Seguridad en Supabase:** habilitar RLS sin políticas sobre las dos tablas (`ALTER TABLE public.assistant_memory_settings ENABLE ROW LEVEL SECURITY;` y `ALTER TABLE public.assistant_memories ENABLE ROW LEVEL SECURITY;`). Son datos sensibles.
- **Datos iniciales:** ninguno; la memoria arranca apagada para todos.
- **Verificación:** `SELECT count(*) FROM assistant_memories;` y `SELECT count(*) FROM assistant_memory_settings;` (deben devolver 0 al desplegar).
- **Revertir:** desplegar la versión anterior del código; las tablas nuevas no interfieren con versiones previas.

### Migración 0016 (metas OKR e índices analíticos)

- **Orden de despliegue recomendado:** aplicar la migración `0016` y habilitar RLS en Supabase antes de desplegar la API nueva. Las consultas de analítica ampliada dependen de la tabla `merchant_okr_targets` y los 6 índices OLTP.
- Crea `merchant_okr_targets` (`merchant_id`, `metric_key`, `target_value`, `period_kind`, `updated_by`, `updated_at`, con checks y FKs `ON DELETE restrict`) y 6 índices sobre `visits`, `redemptions`, `stamps` y `favorites`. Ver `docs/data_model.md`.
- **Seguridad en Supabase:** habilitar RLS sin políticas sobre la tabla nueva (`ALTER TABLE public.merchant_okr_targets ENABLE ROW LEVEL SECURITY;`).
- **Datos iniciales:** ninguno; mientras el dueño no configure metas propias, la API devuelve las metas sugeridas del catálogo.
- **Verificación:** `SELECT count(*) FROM merchant_okr_targets;` (0 filas iniciales).
- **Revertir:** desplegar la versión anterior del código; la tabla e índices nuevos no interfieren con versiones previas.

## Seed

- **Qué hace:** vacía y recarga la base (`npm run db:seed`), en una sola transacción: si algo falla o una regla no se cumple, revierte y la base queda como estaba. "Local" es un host `localhost`, `127.0.0.1` o `db`. Contra una base remota exige tres cosas, todas en la terminal de quien lo corre y **nunca** en Render ni en Vercel:
  - `SEED_ALLOW_REMOTE=1`;
  - `SEED_CONFIRM_TARGET` igual al destino (`host:puerto/base`, el mismo que imprime al empezar y que se ve en la `DATABASE_URL` sin usuario ni contraseña). Así una `DATABASE_URL` de producción cargada por error no se vacía sin que alguien la haya escrito a propósito;
  - que `NODE_ENV` no sea `production`.

  Rechaza también una `DATABASE_URL` con `?host=` en la consulta, que haría pasar una base remota por local. Todos los guardias están en `apps/api/src/db/seed/seed-config.ts`, con su test.
- **Cuándo se corre** en prueba o producción: solo como una recarga deliberada, con permiso. **Nunca para despertar la base.** Borra todo lo cargado a mano (cuentas, sesiones, reseñas).
- **Qué carga (#104):** 30 comercios ficticios de Corrientes capital, 12 zonas y puntos de referencia (`places`, #325), 56 sinónimos curados de búsqueda (`search_synonyms`, #331), con 42 personas, menús con fotos, unas 1.070 visitas con sus sellos, canjes, unas 390 reseñas (con fotos, respuestas y denuncias) y favoritos. Las fechas son relativas al día en que corre, así que cada recarga rejuvenece la demo. Catálogo de cuentas, roles y comercios, y qué probar con cada uno: [docs/demo-data.md](demo-data.md). Detalle y decisiones: `docs/plans/104-demo-seed.md`.
- **Fotos:** el seed las sube al bucket `images` de Supabase Storage (unos 400 archivos, 47 MB, de los 1.024 MB del plan gratuito). Hace falta `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del **mismo proyecto** que `DATABASE_URL`: el seed lo comprueba (el id del proyecto tiene que estar en el usuario `postgres.<id>` del pooler o en el host) y se niega si no coincide, porque la clave de servicio escribe en ese Storage. Con una base local nunca sube fotos. Sin las claves carga los datos y avisa que no sube las fotos.
  - Las rutas son fijas y se suben con `upsert`: repetir el seed sobrescribe.
  - Antes de subir, prueba la conexión a la base y valida que estén todos los archivos de `apps/api/src/db/seed/assets/`; si algo falla, no sube ni borra nada.
  - Los archivos que no sean del seed (por ejemplo, fotos subidas a mano) quedan huérfanos en el bucket: se borran desde el panel de Supabase.
  - Las fotos son de Unsplash, con su autor en `assets/CREDITS.md`.
- **Variables y cómo correrlo:** en la terminal de quien lo corre, sin guardarlas en ningún archivo del repo:
  ```powershell
  $env:DATABASE_URL = Read-Host "pooler (modo sesión, puerto 5432)"
  $env:SUPABASE_URL = "https://<proyecto>.supabase.co"
  $env:SUPABASE_SERVICE_ROLE_KEY = Read-Host "service_role"
  $env:DEMO_SEED_PASSWORD = Read-Host "contraseña de demo"
  $env:ADMIN_SEED_PASSWORD = Read-Host "contraseña del admin"
  $env:SEED_ALLOW_REMOTE = "1"
  $env:SEED_CONFIRM_TARGET = "<host>:5432/postgres"   # el destino de la DATABASE_URL, sin usuario ni clave
  npm run db:seed
  ```
  - El usuario del pooler es `postgres.<proyecto>`, con el id del proyecto. Si la contraseña tiene símbolos (`@ : / # ?`), van codificados en la URL.
  - Un error `28P01` es la contraseña o el usuario de `DATABASE_URL`.
- **Usuarios:**
  - los de la demo se crean con el email verificado, para no depender de los mails;
  - sus emails usan el dominio `.invalid`, así ningún mail de recuperación le llega a una persona real;
  - los de los guiones son `ana@` (clienta), `bruno@` (empleado de dos comercios), `carla@` (dueña de Café Aurora) y `admin@`, todos con `@cartio-demo.invalid`;
  - los clientes, empleados y dueños usan `DEMO_SEED_PASSWORD`;
  - el admin usa `ADMIN_SEED_PASSWORD`, propia de cada entorno y distinta de la anterior en una base remota;
  - producción lleva este mismo seed (no hay uno aparte): las cuentas son ficticias y las contraseñas, propias de ese entorno. Si se filtran, se rotan recargando el seed.

## Release

El flujo de ramas está en `CONTRIBUTING.md` › Flujo de trabajo:
- `release/vX.Y.Z` desde `develop`;
- PR a `main` con merge commit;
- tag sobre ese merge;
- PR de `main` a `develop`.

Antes de mergear a `main`, se aplican las migraciones pendientes en producción (checklist, paso 5).

**Rollback:** Render y Vercel permiten volver a desplegar la versión anterior desde su panel. La base no se revierte: se corrige hacia adelante con una migración nueva.
