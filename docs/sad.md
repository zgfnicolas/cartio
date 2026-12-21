# Arquitectura — Cartio

## 1. Objetivos de calidad

1. **Seguridad:** sellos imposibles de falsificar y datos de cada usuario aislados (RNF-01, RNF-02, RNF-08).
2. **Mantenibilidad:** 4 personas, 3 semanas; código predecible, con una estructura que se repite en cada módulo.
3. **Usabilidad móvil:** la app se usa parado en la caja de un comercio (RNF-03, RNF-05, RNF-06).

## 2. Restricciones

- Unas 3 semanas de desarrollo desde el 30/11; equipo de 4 personas (2 back, 2 front).
- Solo servicios en su capa gratuita; sin dominio propio.
- TypeScript en todo el stack; Node 26 LTS (confirmado `26.14.0` en Render en #31).
- Datos de demo ficticios.

## 3. Contexto (C4 nivel 1)

```mermaid
flowchart LR
  Visitante([Visitante]) --> Cartio[Cartio]
  Cliente([Cliente]) --> Cartio
  Empleado([Empleado]) --> Cartio
  Dueno([Dueño]) --> Cartio
  Admin([Administrador]) --> Cartio
  Cartio --> Groq[Groq: LLM]
  Cartio --> Mailjet[Mailjet: correos]
  Cartio --> OSM[OpenStreetMap: mapas]
  Cliente -. enlace .-> GMaps[Google Maps]
```

## 4. Estrategia de solución

- **Monolito modular:** una API REST con arquitectura en capas por módulo, y una PWA en Next.js (App Router) que solo hace de frontend (ADR 0013).
- **Una sola base de datos:** PostgreSQL, relacional, con PostGIS para distancias y pgvector para la búsqueda semántica.
- **Monorepo** con workspaces de npm y esquemas Zod compartidos entre front y back (`packages/shared` compilado con referencias de proyecto y condición `"@cartio/source"` en desarrollo para la API, ADR 0012; la web usa el `dist`, ADR 0013).
- **Sin tareas en segundo plano:** lo que vence se calcula al consultar, y las purgas se hacen al escribir (RN-07, RN-31).

## 5. Contenedores (C4 nivel 2)

```mermaid
flowchart LR
  Navegador([Celular o tablet]) -->|HTTPS| Web[Web: Next.js en Vercel]
  Web -->|/api/* reescrito por Vercel| API[API: Express en Render]
  API --> DB[(PostgreSQL + PostGIS + pgvector en Supabase)]
  API --> Storage[(Supabase Storage: imágenes)]
  API --> Groq[Groq API]
  API --> Mail[Mailjet API HTTPS]
  Navegador -->|subida con URL firmada| Storage
```

| Contenedor | Tecnología | Responsabilidad |
|---|---|---|
| Web | Next.js (App Router), React, Tailwind CSS, shadcn/ui, TanStack Query, Leaflet | Interfaz del visitante, del cliente, del comercio y del admin; PWA. Sin acceso a la base ni reglas de negocio: los datos salen de la API (ADR 0013) |
| API | Node 26, Express 5, Drizzle ORM, Zod | Reglas de negocio, autenticación, autorización, agente de IA, embeddings locales |
| Base de datos | PostgreSQL 17 con PostGIS y pgvector (Supabase) | Persistencia, distancias y búsqueda por similitud |
| Archivos | Supabase Storage, bucket público de lectura | Logos, portadas, fotos de productos y de reseñas |

### Estructura de la API

Cada módulo (`auth`, `merchants`, `menu`, `stamps`, `redemptions`, `reviews`, `assistant`, `admin`; los nombres salen de GLOSSARY.md) tiene rutas, controlador, servicio y repositorio. Las dependencias van solo hacia abajo y los módulos se comunican por sus servicios. Los servicios reciben sus dependencias por funciones fábrica, así se testean con repositorios falsos y un reloj controlado.

La API compila para producción con `tsc -b tsconfig.build.json` (que construye primero `packages/shared` y emite JavaScript plano a `dist/`; arranque `node apps/api/dist/server.js`, ADR 0012). En desarrollo y tests, la API corre los `.ts` directo con Node 26 y `--conditions=@cartio/source`.

### Estructura de la web

Next.js (App Router) usado solo como frontend (ADR 0013). No accede a la base, no tiene reglas de negocio y no importa nada de `apps/api`: lo único compartido es `packages/shared`, que la web consume compilado (`dist`), porque Turbopack no soporta la condición `"@cartio/source"`.

| Dónde corre | Qué |
|---|---|
| Servidor de Next (Vercel) | El HTML de cada pantalla. Pide a la API solo datos públicos y anónimos, con 2 s de tope y respaldo en el navegador (`src/lib/api/server-api.ts`, ADR 0014): la primera página del listado de `/`, el perfil, el menú y las reseñas de la ficha (`/comercios/[slug]`), y `generateMetadata` de la ficha para el título, la descripción y la imagen al compartirla (US 16), con caché de 1 h y un título genérico si la API no responde. Llama a Render directo con `API_ORIGIN` y `X-Proxy-Secret`, variables solo de servidor |
| Navegador | Todos los datos que el servidor no precargó y todo lo que depende de la sesión, la ubicación o los filtros, con TanStack Query y el cliente tipado de `packages/shared` (ADR 0011). Las pantallas con sesión, el mapa, el lector de QR, la cámara y el GPS son Client Components |

- **Por qué el servidor solo precarga datos públicos, con respaldo (ADR 0014):** con Render dormida la página quedaría en blanco hasta un minuto, sin el aviso de RNF-10, así que el pedido del servidor corta a los 2 s y, si falla, el navegador pide los datos como siempre. Lo que depende de la sesión, la ubicación o los filtros no se pide en el servidor. Los límites por IP verían la IP de Vercel, así que los Server Actions públicos (`/sumar-comercio` y los de contraseña, #310) reenvían la IP del cliente en `X-Forwarded-For`.
- **Sesión:** el servidor de Next nunca la ve (ADR 0004). `SessionProvider` la recupera al cargar solo si en ese navegador hubo un login, y `RequireSession` redirige al login las pantallas que la exigen (detalle en Autenticación y autorización › Sesión en la web). Además, `proxy.ts` redirige al login esas pantallas antes de renderizarlas si falta la cookie indicadora de sesión (#301, ADR 0014); es un chequeo optimista y la seguridad real está en la API.
- **Superficie del servidor de Next:** Server Actions solo en formularios públicos sin sesión (`/sumar-comercio` y los de contraseña, ADR 0014) y sin Route Handlers con lógica, `images.unoptimized: true` y sin `next/og`. Next y React se actualizan por la excepción de seguridad (`docs/stack.md`).
- **CSP por entorno (#185):** `proxy.ts` arma la CSP con un nonce por pedido (`src/lib/security-headers.ts`). En producción `style-src` solo deja los estilos del sitio y los que llevan el nonce. En desarrollo deja además los estilos inline, sin nonce, porque las herramientas de desarrollo de Next (el botón y los overlays de error) insertan `<style>` sin nonce y usan atributos `style`; con un nonce en la directiva, el navegador ignoraría `'unsafe-inline'`. Detalle en el ADR 0013.
- **Rutas:** las carpetas de `app/` que forman la URL van en español (`app/verificar-email`, `app/comercios/[slug]`), como excepción del ADR 0009; las de los mails salen de `webPaths`, y todas, las propias incluidas, se toman de `routes` (`apps/web/src/lib/routes.ts`), sin strings sueltos. Los grupos de rutas, componentes, hooks y `lib/` van en inglés.

### Entornos

| Entorno | Rama | Web | API | Base |
|---|---|---|---|---|
| Local | la del ticket | `npm run dev` (:5173) | `npm run dev` (:3000) | Docker (PostGIS 3.7 + pgvector), Mailpit |
| Prueba | `develop` | `cartio-dev.vercel.app` y vistas previas de Vercel, sin login y con `noindex` (#205) | Render `cartio-api-dev` | Supabase `cartio-dev` |
| Producción | `main` | producción de Vercel | Web Service de Render | proyecto de Supabase de producción |

Detalle, variables y migraciones: [deployment.md](deployment.md). Estrategia de ramas: ADR 0010.

## 6. Conceptos transversales

### API, errores y validación
- **API:**
  - REST en `/api/v1`, con contrato OpenAPI 3.1 generado desde Zod y publicado en `/api/docs` con `@asteasolutions/zod-to-openapi`. Solo el JSON, sin visor (docs/stack.md › Resuelto sin dependencia).
  - Las rutas y los recursos van en inglés (`/api/v1/merchants`, `/api/v1/visits`).
  - La web tipa sus llamadas con los mismos esquemas Zod de `packages/shared`, sin generar tipos (ADR 0011).
- **Salud:** `GET /api/health` (el proceso responde) y `GET /api/health/ready` (además consulta la base). Van bajo `/api`, fuera de `/v1`, para que se alcancen por el rewrite de Vercel.
- **Errores:** RFC 9457 (`application/problem+json`) desde un único middleware; los servicios lanzan errores de dominio con un `code` estable en inglés.

  | Status | Cuándo |
  |---|---|
  | 400 | Validación de Zod (cuerpo, parámetros o query) |
  | 401 | Sin sesión, sesión vencida o usuario dado de baja |
  | 403 | Rol equivocado, email sin verificar (RN-22) o un miembro operando como cliente en su comercio (RN-08) |
  | 404 | Recurso inexistente o de otro usuario o comercio |
  | 409 | Una regla de negocio lo impide: la visita del día (RN-02), un token usado (RN-03), un canje pendiente o ya entregado (RN-07), la reseña duplicada (RN-11) |
  | 413 | Cuerpo de más de 100 kB |
  | 422 | La misma `Idempotency-Key` con otro cuerpo |
  | 429 | Un límite de RNF-08 o RN-31 |
  | 503 | El proveedor de IA saturado o una dependencia caída o sin configurar (por ejemplo, Storage) |
- **Validación:** Zod en cuerpo, parámetros, query y variables de entorno.
- **Base transversal implementada en #32:** `pino-http` agrega `X-Request-Id` y logs JSON con redacción; `helmet` añade headers de seguridad; el parser JSON limita el cuerpo a 100 kB; las respuestas usan `Cache-Control: no-store` por defecto. El único middleware de errores convierte errores de Zod a 400, body-parser a 413, errores tipados a su status y errores inesperados a 500, sin exponer internals. El documento OpenAPI 3.1 se publica como JSON en `/api/docs`, generado con `@asteasolutions/zod-to-openapi` desde los mismos esquemas Zod.
- **Idempotencia:**
  - los `POST` de visitas y canjes aceptan `Idempotency-Key`;
  - la clave se guarda por usuario, ruta y clave, con el hash del cuerpo;
  - la misma clave con otro cuerpo responde 422.

### Autenticación y autorización
- **Autenticación:**
  - email y contraseña con argon2id;
  - access token JWT de 15 min en la memoria del front;
  - refresh token opaco en cookie `__Secure-refresh` con `HttpOnly`, `Secure`, `SameSite=Strict` y `Path=/api/v1/auth`. Se guarda hasheado en `sessions` y rota sin extender el vencimiento absoluto de su familia. Reutilizar un refresh consumido y vigente revoca esa familia;
  - un usuario dado de baja no inicia sesión (RN-23).
- **Sesiones (#36):** `POST /api/v1/auth/login` y `POST /api/v1/auth/refresh` devuelven `200` con el access token y la cookie de refresh. `POST /api/v1/auth/logout` revoca la familia del dispositivo, limpia la cookie y devuelve `204`. Refresh y logout verifican el origen de la solicitud con `Sec-Fetch-Site` o, si falta ese encabezado, con `Origin` y `WEB_ORIGIN`. Al cerrar sesión, la web descarta el access token en memoria. Los tokens emitidos conservan su vencimiento de 15 minutos y siguen sujetos a `requireAuth`.
- **Acceso rápido de demo (#290):** `POST /api/v1/auth/demo-login` permanece apagado por defecto (`DEMO_MODE=false` responde `404 not_found`). Con `DEMO_MODE=true`, acepta únicamente `{ role: 'customer' | 'owner' | 'staff' | 'admin' }`, resuelve en el servidor una lista cerrada a los 4 correos `.invalid` del seed, verifica el rol global esperado y emite una sesión real (access token JWT + cookie `__Secure-refresh`) mediante `auth-sessions.service.ts` con límite de 20 pedidos cada 15 minutos por IP (RNF-08), sin exponer contraseñas al frontend.
- **Cookie indicadora de sesión (#301, ADR 0014):** junto con la cookie de refresh, el login, el acceso rápido de demo y el refresh emiten `__Host-cartio-session=1` (`HttpOnly; Secure; SameSite=Lax; Path=/`, misma duración que la sesión, sin secretos). La borran el logout, la baja de la cuenta, el reset de contraseña, la verificación de email y un refresh con `401`. En el reset y la verificación la respuesta de la API llega al servidor de Next, así que la borra el Server Action `setPassword` (#310). `proxy.ts` solo mira si existe: sin ella, una ruta de `protectedPathPrefixes` (`apps/web/src/lib/auth/route-protection.ts`) redirige con `307` a `/ingresar?next=<ruta>`. Con ella pasa, aunque esté vencida: la sesión real la valida la API.
- **Sesión en la web (#73):**
  - **Al cargar:** la cookie de refresh es HttpOnly y la web no sabe si existe. Para no hacer un `POST /auth/refresh` por cada visitante (con Render dormido, además, le mostraría el aviso de RNF-10), el login guarda en `localStorage` una marca sin secretos (`cartio:session-hint`) y el arranque refresca solo si está. La borran el logout, un refresh con 401 y `onSessionExpired`. Si la marca miente, el refresh da 401 y la pestaña queda como visitante.
  - **Logout:** la web borra el token, la marca y la caché solo cuando la API confirma (`204`, o `401` si la sesión ya no existía). Ante un error de red o un 5xx no borra nada y muestra el error, porque la cookie seguiría viva.
  - **Otras pestañas:** un `BroadcastChannel('cartio-session')` avisa `login` y `logout`. Con `logout`, cada pestaña descarta su access token y su caché; con `login`, pide un refresh, que Web Locks turna entre pestañas. No cambia la seguridad (el access token de otra pestaña igual vence a los 15 min); evita mostrar datos de una sesión cerrada.
  - **La caché no mezcla Usuarios:** se descarta al ingresar, cuando la sesión vence y cuando el token pasa a ser de otro Usuario (la web compara el `sub` del JWT sin verificarlo; nunca lo usa para permisos). El login usa el mismo candado de Web Locks que el refresh, para que no se crucen dos rotaciones de la cookie.
  - **Después de definir o recuperar la contraseña** no hay sesión: la API cerró todas y la web limpia la local sin llamar a la API. No hay login automático.
  - **`next` después del login:** solo una ruta relativa del mismo sitio; cualquier otra cosa vuelve al inicio, para no abrir una redirección a otro sitio.
  - **Enlaces de los mails:** la web lee el token del fragmento una vez, lo valida por forma y lo borra de la URL con `history.replaceState`. Si ya se usó o venció, lo sabe recién al enviar el formulario.
- **Registro y verificación (HU-01, RN-22):** `POST /api/v1/auth/register` devuelve el mismo `202` para un email nuevo o registrado. `POST /api/v1/auth/verify-email` recibe `token` y `newPassword`, autoriza con el enlace y devuelve `204`. En la transacción se consume el token, se cambia el hash de la contraseña, se marca el email como verificado y se revocan las sesiones previas.
- **Reenvío de verificación (RN-22):** `POST /api/v1/auth/resend-verification` exige un access JWT de cliente y usa el email de esa cuenta. Devuelve el mismo `202` si ya verificó su email. Para una cuenta sin verificar, crea un enlace de 24 h y encola el mail después de responder.
- **Autorización:** middlewares declarativos por ruta (`requireAuth`, `requireVerified`, `requireRole`, `requireMembership`), con denegación por defecto. Matriz en [roles.md](roles.md). `requireAuth` rechaza los access tokens de cuentas dadas de baja y los emitidos antes de la verificación del email.
- **Alta administrativa de comercio (#42):** `POST /api/v1/admin/merchants` exige el rol `admin`. En una transacción se publica el comercio, se guardan sus horarios, se crea el programa de sellos de 180 días y se asigna la membresía de dueño. Si el email requiere bienvenida, la misma transacción guarda el enlace de 24 horas. El adaptador encola el correo después del commit.
- **Administración de comercios (#48, #92):** todas las rutas de `/api/v1/admin/merchants` exigen el rol `admin`. `GET` lista todos los comercios, incluidos los desactivados, con filtro `active`, búsqueda por nombre, slug o dirección y paginación por cursor (`createdAt`, `id`). Devuelve contadores por estado para la búsqueda completa, sin el filtro de estado ni el cursor. `GET /:merchantId` y `PATCH /:merchantId` ven y editan cualquier comercio; el slug no cambia. `POST /:merchantId/transfer` bloquea primero al usuario destino y después el comercio y su membresía (mismo orden que la baja de cuenta, #41). Exige un cliente activo y verificado (RN-27) y, en la misma transacción, quita al dueño anterior, asigna o promueve al nuevo y cancela los canjes pendientes del nuevo dueño en ese comercio (RN-08, ver [Cancelaciones de canjes por otras reglas (#59)](#cancelaciones-de-canjes-por-otras-reglas-59)). `POST /:merchantId/deactivate` marca el comercio inactivo y cancela sus canjes pendientes en una transacción (RN-24, #59): la ficha pública y el panel de sus miembros pasan a responder `404`. `POST /:merchantId/reactivate` lo vuelve a publicar sin restituir los canjes cancelados. Cada operación registra un evento `admin.merchant_*` solo con IDs.
- **Ficha y perfil del comercio (#43):** `GET /api/v1/merchants/:slug` presenta el perfil público y sus horarios sin sesión. Un comercio desactivado o inexistente responde `404`. `PATCH /api/v1/merchants/:merchantId` exige sesión, email verificado y membresía `owner`. La escritura controla que el comercio siga activo y que la membresía siga vigente dentro de la transacción. Los datos omitidos se conservan. Para limpiar un texto opcional se envía `null`, para redes `{}` y para servicios o medios de pago `[]`.
- **Panel del dueño (#88):** `GET /api/v1/merchants/:merchantId/owner-profile` requiere dueño verificado y comercio activo. El panel usa esa lectura para cargar el formulario, actualiza perfil y horarios por separado e informa si solo se guardó uno de ellos.
- **Menú y programa de sellos (#89):** las secciones del panel conservan el comercio seleccionado. El editor guarda la disponibilidad con los datos del producto. En edición, los interruptores de producto y recompensa se envían solo cuando el dueño los modifica. Si falla la subida firmada después de guardar, el formulario conserva el identificador para reintentar la foto sobre el mismo producto. El listado privado de recompensas verifica el permiso con la misma consulta que carga los datos, sin bloqueos de escritura.
- **Panel del dueño, equipo y visitas (#90):** `GET /api/v1/merchants/:merchantId/staff` devuelve la fecha de alta de cada empleado (`since`) y `lookupsRemaining`, sin gastar cupo. El historial del comercio suma a cada visita el cliente y el empleado (nombre de pila e inicial), el método, si tiene reseña publicada, si su sello ya se canjeó y el motivo de la anulación; con `window=24h` devuelve solo las que se pueden anular, según el reloj del servidor (RN-25).
- **Imágenes del comercio (#44):** el dueño verificado de un comercio activo pide una subida firmada con `POST /api/v1/merchants/:merchantId/images/:kind/upload-url`, donde `kind` es `logo` o `cover`. La cuenta comparte la cuota de subidas con el avatar. Después de subir el archivo, el cliente confirma con `PUT /api/v1/merchants/:merchantId/images/:kind`. La API comprueba que la ruta corresponda al comercio y a la imagen y valida el archivo en Storage según RN-17 antes de abrir la transacción. En PostgreSQL vuelve a verificar los permisos y guarda la ruta. La ficha devuelve `logoUrl` y `coverUrl`, con valor `null` si la imagen falta o no se puede construir su URL pública.
- El reemplazo actualiza la referencia de la imagen elegida. Los objetos reemplazados y las subidas sin confirmar se eliminan con el [procedimiento manual de limpieza](deployment.md#limpieza-de-imágenes-del-comercio).
- **Horarios y "abierto ahora" (#45):** `PUT /api/v1/merchants/:merchantId/hours` exige la misma cadena de permisos que la edición del perfil. En una transacción bloquea el comercio (`FOR UPDATE`), revalida usuario, membresía y comercio activo, borra todas las franjas e inserta las nuevas: la edición es el reemplazo de la semana completa y la lista vacía deja al comercio sin horarios. La validación de superposición se hace en minutos de la semana, así una nocturna también choca con las franjas del día siguiente, incluso de sábado a domingo. La ficha devuelve `openNow`, calculado por el servidor en la hora de reloj de `BUSINESS_TZ` con `Intl`: franjas del día actual más la cola nocturna de ayer, apertura inclusiva y cierre exclusivo, `00:00–00:00` abierto las 24 h de ese día y sin franjas nunca abierto (RN-40, RN-41).
- **Contraseñas:** 10 caracteres como mínimo y sin reglas de composición.
- **Mismo sitio:**
  - Vercel reenvía `/api/*` a la API del entorno mediante `apps/web/vercel.json` (`routes` con `transforms` y variables `$API_ORIGIN` y `$PROXY_SECRET` configuradas por entorno, sin `vercel.ts` ni `@vercel/config`, #31).
  - Así la cookie es del propio sitio y **no se habilita CORS en ningún entorno**; en local, un rewrite de `next.config.ts`, activo solo en desarrollo, reenvía `/api` a `http://localhost:3000`.
  - El rewrite de Vercel lo resuelve la CDN, sin pasar por el servidor de Next. Con el preset de Next.js se confirma en #69; si falla, `proxy.ts` con un ADR (ADR 0013).
- **Solo por el proxy:**
  - el rewrite de Vercel agrega el header `X-Proxy-Secret` con un secreto del entorno (`PROXY_SECRET`, de 32 caracteres o más);
  - en prueba y producción, la API rechaza con 403 (`code: "proxy_required"`) los pedidos que no lo traen o traen otro, salvo `/api/health`, que usa el health check de Render. `/api/health/ready` también lo exige: se despierta por la URL de Vercel;
  - la comparación es sobre el SHA-256 del header y del secreto, con `timingSafeEqual`, para no revelar el secreto por la longitud ni por el tiempo;
  - en local `PROXY_SECRET` va vacío y el control queda apagado;
  - así nadie llama directo a `*.onrender.com` para saltear los límites por IP.

### Abuso y red
- **Límites (RNF-08):**
  - login: 5 intentos fallidos cada 15 min, por cuenta y por IP;
  - acceso rápido de demo (`demo-login`, #290): 20 por IP cada 15 min cuando `DEMO_MODE=true`;
  - solicitud para sumar comercio (`onboarding-requests`, #291): 3 por hora por IP;
  - registro: 5 por hora por IP;
  - escaneo del QR del comercio: 10 por minuto;
  - pedido de canje: 5 por hora;
  - denuncias: 10 por día;
  - fotos: 20 por día;
  - recuperación de contraseña y reenvío de la verificación: 3 por hora por email y 10 por hora por IP;
  - búsqueda de empleados (#50): 20 por hora por dueño, compartidas entre sus comercios. El alta consume el cupo antes de buscar el email, incluso si la cuenta no es elegible;
  - asistente: 3 por minuto y una consulta por vez por cliente, además de las 20 por día (RN-31);
  - mails: 150 por día en total, de los 200 del plan gratuito; al llegar al tope solo salen las verificaciones;
  - cuerpo JSON: 100 kB como máximo (413);
  - `/api/health/ready`: 30 por minuto por IP, sin detalles del error en la respuesta.
  - El límite de login por cuenta se aplica también a emails inexistentes.
- **Cuotas de cuenta (#37):** los contadores del registro, login y reenvío viven en memoria. El login reserva cupo por email normalizado e IP antes de verificar la contraseña y solo conserva la reserva ante credenciales inválidas. El `429` incluye `Retry-After`. Los contadores se limpian al vencer y se reinician con el proceso.
- **Recuperación de contraseña (#38):** la solicitud devuelve `202` con el mismo texto para cuentas elegibles e inexistentes, con cupos de recuperación separados de los de reenvío. Cambiar la contraseña consume el enlace, invalida otros enlaces de recuperación y revoca las sesiones en la misma transacción. Los JWT nuevos se validan contra su familia de sesión. Durante la transición, los JWT sin familia dejan de servir si se registró un cambio de contraseña desde que se emitieron.
- **IP del cliente:** el tráfico pasa por el proxy de Vercel y por el de Render. `trust proxy` se fija con la cantidad de saltos medida en el primer deploy (`TRUST_PROXY_HOPS`). Los límites críticos van además por cuenta, así que siguen funcionando aunque la IP se calcule mal.
- **IP del cliente:** el tráfico pasa por Vercel, Cloudflare y Render. `trust proxy` queda en `4` (`TRUST_PROXY_HOPS=4`, medido en #31). Los límites críticos van además por cuenta, así que siguen funcionando aunque la IP se calcule mal.
- **Caché:**
  - `Cache-Control: no-store` en toda respuesta con datos de un usuario, y en **todo pedido que llegue con sesión** (header `Authorization` o cookie);
  - Vercel cachea las respuestas de un rewrite externo según ese header, así que es obligatorio;
  - solo las rutas explícitamente públicas y sin variación por usuario (listados, mapa, fichas) pueden llevar un `max-age` corto;
  - los datos del usuario sobre esas pantallas, como los favoritos, se piden aparte (`/api/v1/me/favorites`);
  - la búsqueda "cerca tuyo" va por `POST`, con la ubicación redondeada a unos 100 m, y no se cachea.

### Tiempo y archivos
- **Zona horaria:** fechas en UTC; reglas de "día" con el día de negocio en `America/Argentina/Buenos_Aires` (variable `BUSINESS_TZ`, RN-40).
- **Imágenes:**
  - el celular las reduce a 1280 px y a 2 MB como máximo, en JPG, PNG o WebP (el avatar, recortado al cuadrado de 512 px como máximo);
  - la API valida el permiso (autor de la reseña, dueño del comercio o el propio usuario para su avatar) y entrega una URL firmada de subida a una ruta que elige ella;
  - el bucket limita el tipo y el tamaño, así que el servidor no confía en el recorte del celular;
  - la base guarda la ruta que la API firmó, nunca una URL enviada por el cliente;
  - al borrar una reseña o dar de baja a su autor, se borran los archivos (RN-17).
  - **Adaptador:** `src/lib/storage/` (#34), sobre `@supabase/storage-js` con la clave de servicio, que nunca sale de la API. Arma la ruta `<carpeta>/<id>/<uuid>.<ext>` (`avatars`, `merchants` o `reviews`) y firma la subida. `verifyUploadedImage` valida en el servidor lo subido (JPG, PNG o WebP de 2 MB como máximo) y, si no cumple, lo borra y responde 400 `invalid_image`. Solo lee, borra o publica rutas con la forma que arma él. Sin `SUPABASE_URL` ni `SUPABASE_SERVICE_ROLE_KEY` en local, responde 503 `storage_not_configured`.
  - **Flujo de subida (#40):** la reutilizan las imágenes del comercio (#44) y las fotos de reseñas (#62).
    1. La web pide la URL firmada con el tipo de la imagen.
    2. Sube el archivo directo a Supabase.
    3. Confirma la ruta.

    Al confirmar, la API exige una ruta de la carpeta y del dueño que corresponden. Después valida el archivo con `verifyUploadedImage` y guarda la ruta. Recién después del commit borra el archivo anterior: si falla, queda un huérfano y se loguea `profile.photo_cleanup_failed`, pero el pedido no falla. La respuesta devuelve la URL pública que arma la API, nunca la ruta.
  - **Subida desde el navegador (#74):** la web sube el archivo directo a Supabase Storage con la URL firmada, a otro origen y sin credenciales. Por eso la CSP de la web suma el origen de Storage a `img-src` (la foto pública) y a `connect-src` (la subida), a través de la variable de servidor `STORAGE_ORIGIN` que lee `proxy.ts` (ver [deployment.md](deployment.md)). Sin ella la foto no se sube; se ve igual, porque `img-src` ya permite `https://*.supabase.co` para las fotos públicas (#75).
  - **Cupo de fotos (RNF-08):** 20 por usuario cada 24 h, en memoria como los de la cuenta (#37). Se cobra al firmar la subida.
  - **Sin lectura de bytes:** `verifyUploadedImage` valida el tipo por la metadata del objeto y el tamaño. No descarga el archivo para revisar sus firmas binarias: el bucket ya restringe el MIME al subir y el costo de leer cada archivo no se justifica para avatares públicos de 2 MB (decisión de #40).

### Perfil (#40)
- **Rutas:** `GET /api/v1/me` y `PATCH /api/v1/me` (solo el nombre). `POST /api/v1/me/photo/upload-url` responde `201` con `{ path, uploadUrl, token }`. `PUT /api/v1/me/photo` confirma la ruta subida. `DELETE /api/v1/me/photo` quita la foto y responde `204`.
- **Permisos:** las usan todos los roles con sesión, también sin el email verificado (RN-22, [roles.md](roles.md)). El email no se edita: un campo de más responde `400 validation_failed`.
- **Código:** dentro del módulo `auth`, en `auth-profile.{routes,controller,service,repository}.ts`.
- **Perfil y baja en la web (#74):** `/perfil`, solo con sesión, edita el nombre y la foto (RN-17, RN-22, RNF-08) y enlaza a la baja (RN-23), que desde #198 es su propia pantalla, `/perfil/baja`: contraseña, elección obligatoria sobre las reseñas con el aviso de seudonimización a la vista y una confirmación antes de enviar `POST /me/deactivate`. `403 incorrect_password` se marca en el campo de la contraseña; `409 merchant_owner` muestra cómo pedir la transferencia del comercio. La web no sabe si el Usuario es dueño hasta que lo intenta (`GET /me` no lo dice). El administrador no ve la baja: la API no se la permite. Con `204` la web borra la sesión local sin llamar a la API y muestra «Te diste de baja».

### Baja de cuenta (#41)

- `POST /api/v1/me/deactivate` confirma la contraseña y la decisión sobre las reseñas. PostgreSQL aplica la baja en una transacción y deja sin efecto los JWT y refresh anteriores. La API recopila las referencias de las fotos antes de cambiar los datos y solo llama a `storage.remove` después del commit.
- Si Storage falla, la API registra `account.deactivation_photo_cleanup_failed` y continúa con las demás fotos. La cuenta permanece dada de baja. La limpieza de esos objetos se completa con el [procedimiento de recuperación](deployment.md#limpieza-de-fotos-por-baja-de-cuenta).

### Favoritos (#67)

- **Rutas:** `GET /api/v1/me/favorites`, `PUT /api/v1/me/favorites/:merchantId` (`204`) y `DELETE /api/v1/me/favorites/:merchantId` (`204`), siempre con `Cache-Control: no-store` e idempotentes.
- **Permisos:** solo clientes (`requireAuth` + `requireRole('customer')`), también sin el email verificado (RN-22, [roles.md](roles.md)). Un administrador recibe `403` (RN-27). Dueños y empleados pueden marcar favoritos incluso en su propio comercio: RN-08 restringe sellos, canjes y reseñas.
- **Comercios desactivados (RN-24):** el listado filtra `merchants.active = true` sin borrar las filas; marcar un comercio desactivado o inexistente responde `404` y desmarcarlo responde `204`.
- **Código:** dentro del módulo `merchants`, en `merchants-favorites.{routes,controller,service,repository}.ts`. Carga los horarios en lote para calcular `openNow` en hora de Argentina (RN-40, RN-41) y expone la puntuación según RN-14.

### Métricas del dueño (#68)

- **Ruta:** `GET /api/v1/merchants/:merchantId/metrics`, siempre con `Cache-Control: no-store`.
- **Permisos:** solo el dueño verificado del comercio activo (`requireAuth`, `requireMembership(['owner'])`, `requireVerified()`; [roles.md](roles.md), RN-22, RN-24, RN-27). Un empleado recibe `403`; un ajeno, un administrador o un comercio desactivado reciben `404`.
- **Cálculo al consultar:** últimos 30 días calendario inclusive en `BUSINESS_TZ` (RN-40), sin tablas nuevas:
  - visitas por día (`visits.business_date`) excluyendo las anuladas (`voided = false`, RN-25), rellenando con `0` los días sin visitas;
  - canjes entregados (`status = 'delivered'`) y reseñas publicadas y no borradas (`status = 'published' AND deleted_at IS NULL`) filtrados por límites `AT TIME ZONE` en `BUSINESS_TZ`;
  - promedio del período desde 1 reseña publicada (`null` si no hubo) junto a la Puntuación acumulada del comercio según RN-14 (`isNew` con menos de 3 reseñas).
- **Código:** dentro del módulo `merchants`, en `merchants-metrics.{rules,repository,service,controller,routes}.ts`.

### Reseñas del dueño (#91)

- `GET /api/v1/merchants/:merchantId/reviews/management` exige dueño verificado de un comercio activo y devuelve `Cache-Control: no-store`. El filtro y la paginación se aplican en el servidor. Los totales y la página se leen en la misma instantánea de PostgreSQL y comparten la proyección pública de la reseña.

### Listado público de comercios (#47)

- **Ruta:** `GET /api/v1/merchants`, pública. Filtros opcionales y combinables: `type`, `openNow=true`, `minScore` (de 1 a 5 en pasos de 0,5), `priceRange` y `tags` (listas separadas por coma), más `cursor` y `limit` (de 1 a 50, 20 por defecto). Un parámetro desconocido o inválido responde `400 validation_failed`; un cursor manipulado, `400 invalid_cursor`.
- **Orden (RN-15):** Puntaje ajustado `(score_sum + m·C) / (review_count + m)` con m = 5, calculado en la consulta en `float8`, con desempate por `id`. C sale solo de `merchants` (Σ `score_sum` / Σ `review_count`, 0 si no hay reseñas): el C de productos es aparte y lo usa el asistente con `adjustedScore` de `packages/shared/src/score.ts` (re-exportado en `merchants-score.rules.ts`). Los "Nuevo" entran en el orden. El puntaje no se expone: la tarjeta muestra la Puntuación (RN-14).
- **Filtros:**
  - "abierto ahora" se resuelve en SQL, para que las páginas no salgan cortas, con el minuto de la semana en `BUSINESS_TZ` y la misma regla que `isOpenNow`. Un test de integración verifica la paridad en toda la semana;
  - la Puntuación mínima compara en enteros contra la Puntuación redondeada a un decimal que se muestra y deja afuera a los "Nuevo";
  - las etiquetas piden un mismo producto no archivado con todas (aunque esté agotado).
- **Paginación:** keyset sobre `(puntaje, id)` con un cursor opaco en base64url. Si se publica una reseña entre páginas, el orden puede correrse un poco.
- **Caché:** `public, max-age=60` solo en respuestas `200` a pedidos sin `Authorization` ni cookie; con sesión y en los errores, `no-store`. Lleva `Vary: Authorization, Cookie`.
- **Código:** dentro del módulo `merchants`, en `merchants-listing.{rules,repository,service,controller,routes}.ts`, `merchants-listing-filters.repository.ts` (compartido con cercanía y el mapa, incluido `loadFeaturedRewardsByMerchant` para resolver en lote sin N+1 la recompensa activa destacada de menor `stampCost` cuyo producto no está archivado según `RN-26`, #296) y `merchants-score.rules.ts` (re-export de `packages/shared/src/score.ts`), que comparte con favoritos la tarjeta (`merchantCardSchema`) y `toScoreSummary`.

### Búsqueda por cercanía (#94)

- **Ruta:** `POST /api/v1/merchants/nearby`, pública (`security: []`), siempre con `Cache-Control: no-store` (sin sesión, con sesión y en errores). Recibe `location` (`{ longitude, latitude }`), `radiusMeters` (entero de `100` a `20_000`, `10_000` por defecto), los mismos filtros combinables que el listado (`type`, `openNow`, `minScore`, `priceRange` como array de enteros, `tags` como array de etiquetas), `cursor` y `limit` (`1..50`, `20` por defecto).
- **Privacidad y redondeo:** la ubicación viaja en el cuerpo, nunca en la URL ni en los logs (redactada en `pino-http`), y nunca se guarda. El servicio aplica `roundLocationTo100m` (3 decimales, en `@cartio/shared`) como defensa en profundidad antes de consultar a PostGIS.
- **Consulta espacial:** acota con `ST_DWithin` sobre `(location::geography)` y ordena con el operador KNN `<->` sobre la expresión exacta del índice `ix_merchants_location_geography`, con desempate por `id` ascendente y `distanceMeters` redondeado a metros enteros en cada tarjeta (`nearbyMerchantCardSchema`). Compatible con PostGIS 3.3 (Supabase) y 3.7 (local).
- **Paginación:** keyset sobre `(distancia exacta, id)` con cursor opaco en base64url (`400 invalid_cursor` ante manipulación).
- **Código:** dentro del módulo `merchants`, en `merchants-nearby.{rules,repository,service,controller,routes}.ts`, compartiendo las condiciones de filtrado de comercios activos y la carga en lote de horarios y de la recompensa destacada (`featuredReward`, #296) con el listado en `merchants-listing-filters.repository.ts`.

### Viewport del mapa (#96)

- **Ruta:** `GET /api/v1/merchants/map` (montada antes de `GET /api/v1/merchants/:slug`), pública (`security: []`). Valida el rectángulo `west`, `south`, `east`, `north` en grados WGS 84 (`west < east`, `south < north`, tope de `1°` por lado) y admite los mismos filtros combinables que el listado público (`type`, `openNow`, `minScore`, `priceRange`, `tags`), con `limit` (`1..200`, `100` por defecto).
- **Consulta espacial y orden:** usa `location && ST_MakeEnvelope(west, south, east, north, 4326)` sobre el índice GiST `ix_merchants_location` (compatible con PostGIS 3.3 en Supabase), ordena por Puntaje ajustado (RN-15, reutilizando `adjustedScore` de `merchants-listing.repository.ts`) + `id`, y devuelve `{ items, truncated }` con `location: { longitude, latitude }` en cada pin (`merchantMapPinSchema`).
- **Caché:** `public, max-age=60` solo en `200` sin `Authorization` ni cookie (`Vary: Authorization, Cookie`); con sesión y en errores, `no-store`.
- **Código:** dentro del módulo `merchants`, en `merchants-map.{repository,service,controller,routes}.ts`, compartiendo los filtros activos y horarios en lote en `merchants-listing-filters.repository.ts`.

### Vencimiento de los sellos (#49)

- **Rutas:** `GET` y `PUT /api/v1/merchants/:merchantId/stamp-program`, con `{ expirationDays, updatedAt }` y siempre `Cache-Control: no-store`.
- **Permisos:** solo el dueño verificado del comercio activo, con la misma cadena que las métricas ([roles.md](roles.md), RN-22, RN-24, RN-27). Un empleado recibe `403`; un ajeno, un administrador o un comercio desactivado reciben `404`.
- **Validación:** `expirationDays` entero entre 30 y 365 (RN-06) con Zod; el `CHECK` de `stamp_programs` es la segunda barrera.
- **Escritura:** un solo `INSERT … SELECT … ON CONFLICT DO UPDATE` que escribe solo si, en ese momento, el usuario es dueño vigente y verificado de un comercio activo; si no, `404`. Sin fila de programa (comercios creados fuera del alta), el `GET` devuelve 180 días con `updatedAt: null`.
- **Sin efecto retroactivo:** cada sello guarda su `expires_at` al crearse y el cambio no toca `stamps`. `stampExpiresAt` en `stamps.rules.ts` es el cálculo que usa la creación de sellos (spec 4).
- **Código:** módulo `stamps`, en `stamps-program.{repository,service,controller,routes}.ts` y `stamps.rules.ts`.

### Recompensas del comercio (#55)

- El dueño verificado de un comercio activo crea una recompensa con `POST /api/v1/merchants/:merchantId/rewards`. `PATCH` y `DELETE` sobre `/api/v1/merchants/:merchantId/rewards/:rewardId` editan y desactivan una recompensa. La API revalida el permiso en la misma transacción que escribe (RN-22, RN-24).
- Una recompensa corresponde a un producto no archivado del mismo comercio y cuesta de 1 a 50 sellos. Si se omite el nombre, usa el del producto siempre que tenga al menos dos caracteres. La edición conserva el producto. La creación y el archivado se coordinan mediante bloqueos. El archivado desactiva las recompensas asociadas (RN-26).
- Cambiar el costo o desactivar la recompensa conserva el costo y el estado de los canjes pendientes (RN-07, RN-26).
- El listado privado `GET /api/v1/merchants/:merchantId/rewards` incluye recompensas activas y desactivadas. El dueño puede guardar el estado junto con los demás campos en `POST` o `PATCH`. Reactivar bloquea primero el producto asociado y rechaza el cambio si está archivado (RN-26).

### Cartones del cliente (#56)

- `GET /api/v1/me/stamp-cards` usa el cliente de la sesión, rechaza parámetros de consulta y responde con `Cache-Control: no-store` (RN-27).
- Devuelve un cartón por comercio con sellos registrados, incluso con saldo cero o comercio desactivado. El saldo y el vencimiento más próximo se calculan en la misma consulta sobre sellos sin canjear, sin anular y que vencen después del instante de consulta (HU-08, RN-06, RN-24, RN-25).
- Cada recompensa activa muestra su costo y el faltante de sellos, con un mínimo de cero.

### Pedido, cancelación y vencimiento de canjes (#57)

- **Rutas bajo `/api/v1/me/redemptions` (siempre `Cache-Control: no-store`):**
  - `POST /api/v1/me/redemptions` (cliente verificado, `RN-22`, `RN-27`): recibe `{ rewardId }`, valida la entrada y aplica cuota de **5 pedidos por hora** por cliente (`RNF-08`), aceptando `Idempotency-Key` con ventana de 24 h (`201` en replay, `422 idempotency_conflict` ante otro cuerpo). Dentro de la transacción bloquea `users` (`FOR UPDATE` si llega `Idempotency-Key` para serializar reintentos del mismo cliente incluso entre comercios distintos; `FOR SHARE` en el resto de los casos) y luego `merchants` (`FOR UPDATE`), valida comercio activo (`409 merchant_inactive`, `RN-24`), recompensa activa (`409 reward_inactive`, `RN-26`) y no membresía (`403 member_cannot_redeem`, `RN-08`), vence los pendientes expirados del cliente en ese comercio, exige ausencia de pendiente vigente (`409 pending_redemption_exists`), valida el saldo con `availableStampAt` (`409 insufficient_stamps`, `RN-06`, `RN-25`), congela `stampCost` y genera un código numérico criptográfico de 6 dígitos único entre los pendientes del comercio con vencimiento a **15 min** (`RN-07`).
  - `GET /api/v1/me/redemptions` y `GET /api/v1/me/redemptions/:redemptionId` (cliente, también sin verificar según [roles.md](roles.md)): aplican el vencimiento (`pending → expired`) al leer (`RN-07`), filtran por `customer_id` (`404` para canjes ajenos) y paginan el listado por cursor (`created_at DESC, id DESC`).
  - `POST /api/v1/me/redemptions/:redemptionId/cancel` (cliente verificado): transición atómica `pending → cancelled` sin descontar sellos; si ya pasó `expires_at`, confirma `expired` en la base y responde `409 redemption_expired` (`RN-07`).
- **Auditoría:** eventos `redemption.requested` (IDs y `stampCost`) y `redemption.cancelled` (solo IDs) registrados tras el commit, sin escribir el código de 6 dígitos ni datos personales en los logs.
- **Código:** módulo `redemptions`, en `redemptions.{rules,repository,service,controller,routes}.ts` y `packages/shared/src/redemptions.ts`.

### Entrega de canjes en caja (#58)

- **Rutas de Modo caja bajo `/api/v1/merchants/:merchantId/redemptions` (siempre `Cache-Control: no-store`):** exigen `authenticate`, `requireMembership(['owner', 'staff'])` (`404` para `admin`, no miembro o comercio desactivado; `RN-24`, `RN-27`) y `requireVerified()` (`RN-22`), y revalidan staff activo/verificado, comercio activo y membresía vigente dentro de la transacción.
  - `GET /pending`: vence pendientes expirados del comercio al leer (`RN-07`) y devuelve la lista de consulta ordenada por vencimiento próximo (`customerFirstName`, recompensa, costo y `expiresAt`), **sin exponer el código de 6 dígitos**.
  - `POST /preview`: recibe `{ code }` en el cuerpo (nunca en la URL ni logs), vence expirados del comercio y devuelve recompensa, nombre de pila y vencimiento (`HU-14`); responde `404 redemption_code_invalid` (`"Código inválido o vencido"`) ante códigos inexistentes, de otro comercio, vencidos, cancelados o entregados, y `403 member_cannot_redeem` si el cliente es miembro del comercio (`RN-08`).
  - `POST /deliver`: recibe `{ code }` y acepta `Idempotency-Key` (ventana de 24 h, `200` en replay, `422 idempotency_conflict` ante otro código). Bloquea en orden global `users` (`FOR UPDATE` con clave / `FOR SHARE` sin clave) → `merchants` → `merchant_members` → `redemptions` (`FOR UPDATE`, sin join) → `stamps` (`FOR UPDATE` sobre los `N` sellos vigentes que vencen antes por `expires_at ASC, created_at ASC, id ASC`, `RN-09`), manteniendo compatibilidad sin deadlocks con `stamps-void` (`RN-25`) y `redemptions` (`#57`). Rechaza autoentrega y membresía (`403 member_cannot_redeem`, `RN-08`); ante falta de saldo o vencimiento confirma `status = 'expired'` en base antes de responder `409` (`RN-07`); ante entrega o cancelación previa responde `409`.
- **Auditoría:** evento `redemption.delivered` (IDs y `stampCost`) registrado tras el commit, sin escribir el código de 6 dígitos ni datos personales en los logs.
- **Código:** módulo `redemptions`, en `redemptions-cashier.{repository,service,controller,routes}.ts`, `redemptions.rules.ts` (`customerFirstName`, `selectExpiringStampIds`) y `packages/shared/src/redemptions.ts`. Como excepción acotada al límite entre módulos (igual que `reviews` en #60 y `redemptions-balance.repository.ts`), `redemptions-cashier.repository.ts` bloquea y actualiza `stamps.redemption_id` dentro de la misma transacción para sostener el orden de bloqueos `redemptions` → `stamps`.

### Cancelaciones de canjes por otras reglas (#59)

- **Servicio transaccional del módulo `redemptions` (`redemptions-cancellation.{repository,service}.ts`):** inyectado desde el composition root (`server.ts`, mismo patrón que `reviews-visit-flag` en #66) para que ningún otro módulo escriba directamente sobre `redemptions`:
  - `cancelForNewMember` (`RN-08`): invocado en la misma transacción de `POST /api/v1/merchants/:merchantId/staff` (`merchants-staff`) y `POST /api/v1/admin/merchants/:merchantId/transfer` (`admin-merchants`). Cancela solo los canjes pendientes del nuevo miembro en ese comercio, conservando sus sellos, reseñas publicadas y canjes pendientes en otros comercios.
  - `cancelForDeactivatedCustomer` (`RN-23`): invocado en la misma transacción de `POST /api/v1/me/deactivate` (`auth-deactivation`) antes de vencer los sellos disponibles (`redemptions` → `stamps`).
  - `cancelForDeactivatedMerchant` (`RN-24`): invocado en la misma transacción de `POST /api/v1/admin/merchants/:merchantId/deactivate` (`admin-merchants`).
- **Coherencia con `RN-07`:** antes de cancelar los pendientes vigentes (`expires_at > at`), cada operación marca como `expired` los vencidos sin marcar del alcance (`expires_at <= at`).
- **Auditoría:** tras el commit se registra `redemption.cancelled` por cada canje cancelado solo con IDs y `reason` (`member_added`, `customer_deactivated` o `merchant_deactivated`), sin el código de 6 dígitos.

### Reseñas (#60 a #65)

- **Alta (#60):** `POST /api/v1/reviews`, siempre con `Cache-Control: no-store`, responde `201` con header `Location: /api/v1/reviews/<id>`.
  - **Permisos:** solo clientes verificados (`requireAuth`, `requireRole('customer')`, `requireVerified()`; [roles.md](roles.md), RN-22, RN-27). Un miembro del comercio (dueño o empleado) no puede reseñar su propio comercio y recibe `403` (RN-08).
  - **Reglas y concurrencia:** dentro de una transacción se bloquean en orden `users` (`FOR SHARE`), `visits` (`FOR UPDATE`), `merchants` (`FOR UPDATE`) y los `menu_items` del catálogo ordenados por `id ASC` (`FOR UPDATE`). Se valida visita propia (`404` si falta o es ajena), comercio activo (`409 merchant_inactive`, RN-24), visita no anulada (`409 visit_voided`, RN-10, RN-25), plazo de `7 × 24 h` (`409 review_window_expired`, RN-12), ausencia de reseña previa sobre esa visita, incluso si fue borrada (`409 review_already_exists` respaldado por `uq_reviews_visit`, RN-11) y validez de los productos del catálogo (`400 invalid_menu_item` si alguno no existe, es de otro comercio o está archivado; los productos agotados se permiten y también los ítems con `customName`, RN-10). En el mismo commit se insertan `reviews` y `review_menu_items` y se actualizan `score_sum` y `review_count` del comercio y, en un único `UPDATE` en lote, de los productos del catálogo (los ítems con `customName` no tocan `menu_items`, RN-14).
  - **Código:** módulo `apps/api/src/modules/reviews/` (`reviews.{rules,repository,service,controller,routes}.ts`). Como excepción acotada al límite entre módulos (al igual que la baja de cuenta en #41 y las operaciones de #48), el repositorio transaccional de `reviews` mantiene los bloqueos ordenados y actualiza `score_sum`/`review_count` en `merchants` y `menu_items` dentro de la misma transacción; si #63/#65 repiten esa actualización se extraerá a métodos transaccionales de `merchants` y `menu`. El servicio expone el hook opcional post-commit `onReviewPublished` para conectar embeddings en #99 sin afectar la respuesta; ante un fallo registra el evento `review.post_publish_hook_failed`.
- **Listado público y Puntuación (#61):** `GET /api/v1/merchants/:slug/reviews`, público (`security: []`), devuelve solo reseñas con `status = 'published'` y `deleted_at IS NULL` (RN-13, RN-16, RN-23), ordenadas de la más nueva a la más vieja (`created_at DESC, id DESC`) con paginación por cursor opaco (`400 invalid_cursor` ante manipulación). Un comercio desactivado, inexistente o un slug inválido responden `404` (RN-24). Cada reseña muestra solo el nombre de pila del autor (o `"Usuario dado de baja"` si la cuenta fue dada de baja, RN-23), sin `customerId`, `visitId` ni email, y carga en lote productos (con `LEFT JOIN menu_items` para conservar el nombre de productos archivados), fotos y respuesta del dueño. Lleva `Cache-Control: public, max-age=60` solo en `200` sin `Authorization` ni `Cookie`, y `no-store` con sesión o en errores (`Vary: Authorization, Cookie`). Las reglas puras de Puntuación y Puntaje ajustado (`toScoreSummary`, `globalAverage`, `adjustedScore` con `C` separados, RN-14, RN-15) viven en `packages/shared/src/score.ts` (re-exportadas por `merchants-score.rules.ts`), y tanto la ficha del comercio (`GET /api/v1/merchants/:slug` y sus respuestas de edición) como los productos del menú (`GET /api/v1/merchants/:slug/menu`, menú de gestión y respuestas de productos) exponen `averageScore`, `reviewCount` e `isNew`. Código: `reviews-public.{rules,repository,service,controller,routes}.ts`.

- **Fotos (#62):** el autor agrega hasta 3 fotos a su reseña con la subida en dos pasos del avatar (RN-17). Rutas bajo `/api/v1/reviews/:reviewId/photos`, con la cadena del alta (cliente verificado) y `Cache-Control: no-store`:
  - `POST /upload-url` firma la subida a `reviews/<reviewId>/<uuid>.<ext>` y gasta una de las 20 subidas diarias compartidas con el avatar y las imágenes del comercio (RNF-08). Con 3 fotos ya confirmadas responde `409 review_photo_limit` sin gastar cupo.
  - `POST /` confirma: la ruta tiene que tener la forma que firma la API y ser de esa reseña (`400 invalid_photo_path`). La autoría se verifica **antes** de tocar Storage, así nadie valida ni borra archivos de reseñas ajenas. Después, Storage valida tipo y tamaño (`400 invalid_image`, y borra el archivo). En una transacción con la reseña `FOR UPDATE` se vuelve a contar y se ocupa el primer lugar libre de `sort_order`; la UNIQUE `(review_id, sort_order)` es la última barrera. Confirmar dos veces la misma ruta devuelve `200` con la foto guardada. Si la transacción falla con un archivo propio sin registrar, se borra para no dejar huérfanos.
  - `DELETE /:photoId` borra la fila y, después del commit, el archivo; si Storage falla, se registra `review.photo_cleanup_failed` y responde `204`.
  - Solo el autor (`404` para cualquier otro, sin revelar la reseña) y solo mientras la reseña se puede editar: publicada, no borrada y dentro de las 48 h (`409 review_not_editable`, RN-13, con `isReviewEditable` en `reviews.rules.ts`). La lectura pública ya muestra solo reseñas publicadas, así que una oculta deja de mostrar sus fotos.
  - Código: `reviews-photos.{rules,repository,service,controller,routes}.ts`.
- **Edición y borrado (#63):** `PATCH` y `DELETE /api/v1/reviews/:reviewId`, con la cadena del alta (cliente verificado) y `Cache-Control: no-store`. Solo el autor: para cualquier otro responden `404` sin revelar la reseña (un administrador recibe `403` de la política de rol, RN-27).
  - **Edición (RN-13):** parcial y sin la visita (`visitId` en el cuerpo → `400`); un campo opcional con `null` se borra y `items`, si viene, reemplaza la lista completa con las reglas del alta. Solo dentro de las 48 h desde la publicación (no desde la última edición), con la reseña publicada y no borrada (`409 review_not_editable`), el comercio activo (`409 merchant_inactive`, RN-24) y el autor fuera de la membresía (`403`, RN-08). Un producto nuevo tiene que ser del comercio y no estar archivado (`400 invalid_menu_item`); uno que ya estaba se puede conservar aunque se haya archivado después. Se guarda `edited_at` y responde `200` con la reseña completa.
  - **Puntuación al editar (RN-14):** se ajustan solo las diferencias: `score_sum` del comercio con el delta del `overall` (la cantidad no cambia) y, por producto del catálogo, la regla pura `menuItemScoreDeltas` calcula lo que entra, sale o cambia de puntaje. Los bloqueos siguen el orden del alta (`users` `FOR SHARE`, reseña, comercio y la unión de productos anteriores y nuevos ordenados por `id`, `FOR UPDATE`).
  - **Borrado (RN-13, RN-17):** en cualquier momento, también oculta, fuera de las 48 h, con el comercio desactivado o si el autor pasó a ser miembro. En una transacción se marca `deleted_at` y se borran las filas de `review_photos`; solo si estaba publicada se restan el comercio y sus productos (una oculta ya no cuenta). La visita sigue ocupada por `uq_reviews_visit` (RN-11). Responde `204`; una ya borrada, `404`. Después del commit se borran los archivos del bucket (un fallo de Storage solo se registra como `review.photo_cleanup_failed`) y se registra el evento `review.deleted` con `reviewId`, `merchantId` y `photoCount`, sin datos personales.
  - **Embeddings:** después de una edición confirmada se llama al hook opcional `onReviewEdited` (gemelo de `onReviewPublished`, se registra y no revierte); queda sin conectar hasta #99.
  - Código: `updateReview` y `deleteReview` en `reviews.service.ts` y las mismas rutas y contratos del alta.
- **Respuestas del dueño (#64):** `POST`, `PATCH` y `DELETE /api/v1/reviews/:reviewId/reply`, con `Cache-Control: no-store` y la cadena de cliente verificado (`requireRole('customer')`, `requireVerified()`). El servicio valida en transacción (`users` `FOR SHARE`, `reviews` `FOR UPDATE`, `merchants` `FOR SHARE`) que el usuario sea el dueño vigente del comercio activo (RN-18, RN-20, RN-24): un empleado recibe `403`, y terceros, reseñas borradas o comercios desactivados reciben `404`.
  - Una sola respuesta por reseña (`pk_review_replies` sobre `review_id`, `23505` → `409 review_reply_already_exists`), de 1 a 1000 caracteres Unicode (`unicodeTextSchema`). Se puede editar y borrar sin límite de tiempo, y tras borrarla físicamente se puede volver a responder.
  - Crear o editar sobre una reseña oculta responde `409 review_not_published`; borrarla sí está permitido. Al editar se actualiza `edited_at` y `user_id` al dueño vigente. La lectura pública ya filtra reseñas ocultas y borradas, por lo que la respuesta deja de verse con la reseña.
  - Código: `reviews-replies.{repository,service,controller,routes}.ts`.
- **Denuncias y moderación (#65, RN-16):** todo en el módulo `reviews`, porque aceptar una denuncia es una sola transacción sobre `review_flags`, `reviews` y los contadores de Puntuación; las rutas de administración igual quedan bajo `/api/v1/admin/…`. Todas con `Cache-Control: no-store`.
  - **Panel web (#93):** `GET /api/v1/admin/review-moderation` pagina por reseña, devuelve todos sus motivos en la vista abierta y devuelve los totales de ambas vistas. La posibilidad de restaurar y el motivo de la anulación salen de la visita. La vista identifica el contexto de anulación sin atribuir automáticamente el origen de cada denuncia, porque RN-25 permite reutilizar una denuncia existente. Las escrituras reutilizan las rutas de #65.
  - La página, sus motivos y sus totales comparten una instantánea de lectura. En la cola se puede resolver una denuncia de una reseña borrada sin devolver el texto de esa reseña. La etiqueta de dueño describe la membresía actual y se identifica aparte a quien anuló la visita. La ocultación por denuncia se reconoce por la coincidencia de fecha, administrador y motivo con una aceptación registrada. Restaurar bloquea primero la visita para serializarse con su anulación.
  - **Denunciar:** `POST /api/v1/reviews/:reviewId/flags` para usuarios verificados que no sean administradores (clientes, dueños y empleados; [roles.md](roles.md)). Solo reseñas publicadas y no borradas: una oculta, borrada o inexistente responde `404`, porque el usuario ni siquiera puede verla. El motivo va de 5 a 500 caracteres. Una denuncia por persona y reseña (`uq_review_flags_review_user`, `23505` → `409 flag_already_exists`) y un máximo de 10 por día contadas en la base sobre las filas de las últimas 24 h (`429 rate_limited`). La respuesta `201` es la denuncia creada.
  - **Cola del administrador:** `GET /api/v1/admin/review-flags` (solo admin) lista las denuncias abiertas en orden FIFO (`created_at ASC, id ASC`) con paginación por cursor opaco (`400 invalid_cursor`), cada una con la reseña embebida (productos, fotos y nombre del comercio) para decidir sin otra consulta. `POST /api/v1/admin/review-flags/:flagId/accept` y `/reject` resuelven **todas** las denuncias abiertas de esa reseña en la misma transacción, con `resolved_at`/`resolved_by`, y devuelven `resolvedCount`.
  - **Aceptar** oculta la reseña (`status = 'hidden'` con `hidden_at`, `hidden_by` y el motivo de la denuncia como `hidden_reason`) y descuenta la Puntuación del comercio y de sus productos con los deltas del #63; si la reseña ya estaba oculta o borrada, las denuncias se resuelven igual para que la cola no se trabe, sin tocar la reseña ni descontar dos veces. **Rechazar** solo resuelve, sin cambiar la reseña. Resolver una denuncia ya resuelta responde `409 flag_already_resolved`. Concurrencia: se lee la denuncia sin bloqueo, se bloquea primero la reseña (`FOR UPDATE`) y recién después la denuncia, que se revalida abierta; ese orden evita el interbloqueo entre dos aceptaciones de denuncias distintas de la misma reseña.
  - **Ocultar y restaurar directos:** `POST /api/v1/admin/reviews/:reviewId/hide` (con motivo opcional) y `/restore`, sin denuncia. No exigen comercio activo, porque moderar no es operar. Restaurar exige reseña oculta (`409 review_not_hidden`), no borrada (`404`) y visita no anulada (`409 review_not_restorable`, RN-25), y devuelve la Puntuación con los mismos deltas. Ocultar una reseña ya oculta responde `409 review_already_hidden`.
  - **El autor y su reseña oculta:** `GET /api/v1/reviews/:reviewId` responde la reseña completa solo al autor (otro usuario recibe `404` y un administrador `403`), así ve su reseña marcada con `status: 'hidden'` aunque ya no aparezca en el listado público. Las reseñas ocultas no cuentan en la Puntuación ni en los datos del asistente, porque toda la lectura pública filtra `status = 'published'`.
  - **Auditoría:** los eventos `review.hidden` y `review.restored` se registran en el log con el id de la reseña y el administrador, sin datos personales.
  - Código: `reviews-flags.{repository,service,controller,routes}.ts` y `reviews-moderation.{rules,repository,service,controller,routes}.ts`.

### Mails
- **Producción y prueba:** la API manda los mails de cuenta (verificación, recuperación de contraseña, bienvenida del dueño) y las solicitudes para sumar comercios (`#291`) por la API HTTPS de Mailjet, con `fetch`, porque Render gratuito bloquea SMTP (ADR 0005).
- **Local:** SMTP a Mailpit.
- **Enlaces:**
  - se arman con el `WEB_ORIGIN` del entorno;
  - el token va en el fragmento (`#token=…`), así no queda en los logs ni viaja en el `Referer`, y la web lo canjea por `POST`;
  - la web manda `Referrer-Policy: no-referrer`.
  - las rutas de la web (`/verificar-email`, `/recuperar-contrasena`, `/definir-contrasena`) salen de `webPaths` en `packages/shared`, que usan la API y la web.
- **Envío:** el mail se envía después de responder, con los errores capturados y logueados. Así el tiempo de respuesta no revela si un email existe.
  - **Adaptador:** `src/lib/mail/` (#34). `sendInBackground` no se espera: arranca con `setImmediate`, después de la respuesta. Sin reintentos: un fallo se loguea y el usuario puede pedir el reenvío.
  - **Logs:** `mail.sent`, `mail.failed` y `mail.skipped_daily_limit`, con el tipo de mail y el transporte; nunca el email, el token ni el mensaje de un error de SMTP, que puede traer la dirección.
- **Tope diario (RNF-08):** 150 por día UTC, como el cupo de Mailjet; al llegar, solo salen las verificaciones. El contador vive en memoria y se pierde si Render duerme o reinicia; el respaldo es el tope propio de Mailjet (200 por día). Si los mails del día se acercan a 150, el contador pasa a la base.
- **Plantillas:** todos los datos ingresados por personas se escapan en el HTML del mail. Hay cinco: verificación (24 h), recuperación (1 h), bienvenida del dueño (24 h), aviso de intento de registro con un email que ya existe (HU-01) y solicitud para sumar un comercio enviada a `ADMIN_CONTACT_EMAIL` (#291).
- **Spam:** la interfaz avisa "Si no te llega, revisá spam".

### Logs y observabilidad
- **Formato:** JSON con `pino`, un `X-Request-Id` por pedido.
- **Redacción:** contraseñas, tokens, cookies, `authorization` y la ubicación del cliente (`location`, `latitude`, `longitude`, `lat`, `lng` y `accuracy` del cuerpo). La ubicación nunca viaja en la URL, así tampoco queda en los logs de Vercel ni de Render.
- **Eventos con nombre estable:** las acciones de admin, dueño y caja (comercio creado o desactivado, dueño transferido, empleado agregado o quitado, visita anulada, reseña ocultada) son la auditoría del MVP.

### Asistente de IA
- **Anonimización (#322, RN-42):** el módulo puro `packages/shared/src/redaction` (sin dependencias; detecta sobre una copia normalizada y reemplaza sobre el original) lo usan la API, el seed y los tests. Al guardar o editar una reseña, una respuesta o un plato reseñado se calcula la versión anonimizada (`*_redacted` y `redaction_version`); `search_tsv`, los embeddings, la API pública, el listado del dueño y las herramientas del asistente leen solo esa versión y no muestran una fila sin la versión vigente. `ask` anonimiza la pregunta y la conversación antes de la cuota, el plan y el proveedor, y `pino` no registra texto libre. Al arrancar, la API reprocesa en segundo plano lo que tenga una versión menor (`backfillReviewRedaction`) y después completa los embeddings; `npm run backfill:redaction -w apps/api` lo hace a mano (con `--apply`).
- **Catálogo completo del agente (#325, RN-15, RN-26, RN-30, RN-42):** la migración `0010` suma la tabla `places` (12 zonas de Corrientes capital en el seed con atribución OpenStreetMap ODbL) y las funciones SQL `merchant_insights_for_redaction` / `menu_item_insights_for_redaction` junto con sus vistas `WITH (security_invoker = true)` sin crons (`merchant_insights` y `menu_item_insights`), filtrando comercios activos, platos no archivados, recompensas activas y reseñas publicadas con `redaction_version = REDACTION_VERSION` y `body_redacted IS NOT NULL` (en `menu_item_insights_for_redaction`, `score_sum`, `review_count` y `adjusted_score` salen de `menu_items` por RN-14/RN-15, y `redaction_version` filtra `recommend_rate` y `recent_comments_redacted`). Por excepción acotada de solo lectura (D11, sin crons ni escrituras), estas vistas y `assistant-catalog.repository.ts` leen agregados SQL entre tablas de `merchants`, `menu`, `redemptions` (`rewards`) y `reviews` para evitar N+1 al armar el catálogo. `packages/shared/src/agent-catalog.ts` define los esquemas estrictos, el tope de bytes (`AGENT_CATALOG_MAX_RESULT_BYTES`), el vocabulario canónico en español con alias sobre los enums cerrados (`STATIC_AGENT_VOCABULARY`) y `fitItemsWithinByteBudget`; en `apps/api/src/modules/assistant/`, `assistant-catalog.{rules,repository,service}.ts` pasan `REDACTION_VERSION` por parámetro a las funciones, derivan las categorías vigentes desde comercios activos y platos disponibles no archivados, calculan rasgos destacados (desde ≥ 3 reseñas y ≥ 30 %), acotan hasta 2 comentarios anonimizados por plato y aplican el tope de bytes también a `listPlaces()` y `getVocabulary()`.
- **En migración (spec 19, `docs/plans/2026-12-20_ai-agent.md`):** el asistente pasa a un agente de AI SDK sobre todo el catálogo (ADR 0015). **Ya están el bucle con AI SDK (#323)** (`generateText` con herramientas, el plan y la respuesta con JSON validado por Zod, el tope de 8 s y el modelo de respaldo en un middleware, y el SDK `openai` dado de baja; el comportamiento no cambió) y **el catálogo completo del agente (#325)**. El orden de lo que falta: cadena de proveedores gratuitos (#324), comprensión de la consulta y especificación de búsqueda (#331), herramientas y ranking del servidor (#332), repreguntas y relajación (#333), caché de planes (#326) y memoria opcional del cliente (#327, #328). Lo que sigue en esta sección describe el estado actual; cada ticket actualiza su parte, y este párrafo se va cuando termine el spec. La anonimización (RN-42, #322), el bucle (#323) y el catálogo del agente (#325) ya están.
- **Ruta y acceso (#101):** `POST /api/v1/assistant/queries` exige sesión, rol Cliente y email verificado. El body Zod estricto acepta la pregunta, una ubicación opcional y, desde #278, hasta 3 vueltas de historial, la opción elegida de una repregunta (`clarificationAnswer`) o un refinamiento (`refine`); no acepta `customerId` ni texto del modelo. `refine` y `clarificationAnswer` exigen historial y no van juntos; `refine: near` exige ubicación. La ruta limita a 10 pedidos por minuto por IP.
- **Cuota persistente (RN-31):** antes de embeber o llamar a Groq, una transacción reserva en `assistant_queries` y serializa por Cliente verificado. Cuenta 20 respuestas por día argentino (una repregunta no cuenta), un tope técnico de 40 pedidos completados por día contando todo, 3 por minuto móvil y una consulta activa. Una abstención entregada cuenta como respuesta; fallos y cancelaciones liberan la reserva. Cada fila guarda su `kind` (`reply`, `abstention` o `clarification`) y los tokens usados; con esos tokens, `reserve` suma los del día de todo el servidor y, al llegar a `ASSISTANT_DAILY_TOKEN_LIMIT`, responde `server_busy` (503, sin crear la reserva). Las dos últimas repreguntas seguidas del día salen de las filas completadas y deciden `allowClarification`; el evento terminal informa `remainingToday`. La fila con `answer IS NULL` representa una reserva; si queda abandonada se recupera a los 2 min. Las consultas de más de 30 días se purgan al iniciar otra consulta, no mediante una tarea programada.
- **Bucle (#323):** el bucle usa AI SDK (`generateText` con herramientas) sobre Groq (`@ai-sdk/groq`), con URL y modelos configurables y sin reintentos del SDK. El middleware `assistant-loop.middleware.ts` pone el tope de 8 s por llamada y usa el modelo de respaldo una vez ante errores transitorios que no sean 429, incluidos el `400 tool_use_failed` de Groq, que rechaza una llamada a herramienta mal generada por el modelo (#256), y el `400 json_validate_failed`, una respuesta JSON cortada o inválida (#260). El plan, el paso final y su reparación piden JSON (`Output.json()`, validado después con Zod) y `reasoning_effort: low`: `gpt-oss` razona dentro del tope de tokens y con el esfuerzo por defecto agotaba el tope antes de terminar el JSON (en las rondas de herramientas no se usa: con esfuerzo bajo el modelo intentaba llamar a una herramienta inexistente); el `message` de la respuesta puede venir vacío porque el servidor lo descarta. El deadline total es de 20 s, con tres rondas de herramientas, seis llamadas máximas y límites de tokens y contexto (#276). Antes de las herramientas hay una llamada de plan: el modelo devuelve un objeto JSON validado con Zod (intención, consulta, filtros, orden y cercanía) y el servidor ejecuta la herramienta del plan como primera ronda; si el plan pide cercanía o distancia y falta la ubicación (`#279`), el bucle corta temprano antes de repreguntar o gastar más rondas en Groq y devuelve `abstention` con `reason: 'location_required'`. Con resultados se responde sin otra ronda del modelo, y un plan inválido no es un error (el modelo elige las herramientas como antes). `out_of_scope` se abstiene con una sola llamada y sin herramientas. Los filtros cruzados (precio mínimo y máximo, categoría, orden, tipo, abierto ahora o en un día y hora, rango de precios, servicios, medios de pago y puntaje mínimo) se resuelven en SQL: `assistant-search.service.ts` busca los comercios elegibles y después los platos solo en ellos, y cada plato trae los datos de su comercio. El día y la hora los convierte el servidor con la zona de negocio (RN-40). No hay historial. Las rondas de herramientas usan mensajes `tool`; el paso final y su reparación no llevan ese historial, porque con él `gpt-oss` intentaba otra llamada sin herramientas disponibles (#256). Reciben el sistema, la pregunta y un solo mensaje `user` con los resultados en JSON dentro de `<tool_results>`, marcados como datos y no instrucciones (RN-30), con el `<` escapado como `\u003c` para que una reseña no pueda cerrar el bloque. Riesgo residual: el rol `user` tiene más peso que `tool` ante una reseña con instrucciones; lo acota que el paso final no tenga herramientas y que el servidor descarte el texto del modelo y solo acepte IDs devueltos por las herramientas. La respuesta JSON solo puede citar IDs recibidos de las herramientas; salida inválida o evidencia insuficiente produce abstención.
- **Herramientas internas (#100):** `search_menu_items`, `search_merchants`, `search_reviews` y `get_merchant` tienen argumentos Zod estrictos y son de solo lectura. El ejecutor valida los argumentos recibidos como `unknown` y devuelve errores internos acotados, sin exponer SQL ni stack.
- **Búsqueda híbrida (#275):** los repositorios de `menu`, `reviews` y `merchants` aplican visibilidad dentro de SQL y traen varios rankings sobre el mismo conjunto visible; el servicio los fusiona con RRF (`src/db/search-ranking.ts`, posiciones y no puntajes, porque las escalas no se comparan).
  - **Por significado** (platos y reseñas): el mismo `multilingual-e5-small` de la ingesta, con `query: `. Solo aporta lo que supera una similitud mínima (0,85 en platos, 0,86 en reseñas): e5 comprime las similitudes y lo no relacionado llega a 0,83, así que sin corte una consulta sin datos ("tacos") devolvería siempre los vecinos más cercanos.
  - **Por palabras:** texto completo en español sobre `search_tsv`, con las palabras de la consulta unidas por OR (una frase natural no coincidiría con un AND) y sin tildes ni mayúsculas. Los comercios no tienen embeddings: se buscan solo por palabras y trigramas.
  - **Por trigramas** (platos y comercios): `word_similarity` del nombre desde 0,40, para las faltas de ortografía ("milaneza", "pizeria"); lo no relacionado da hasta 0,33.
  - **Orden final:** relevancia primero (RRF). El Puntaje ajustado (RN-15) solo desempata dentro de cada ranking y entre candidatos igual de relevantes; ya no ordena antes que la relevancia, que era la causa de que "milanesa" devolviera los platos mejor puntuados de cualquier tipo. Los filtros de tipo, horario y radio siguen viniendo de SQL.
  - **Consumo:** cada llamada a una herramienta lanza dos o tres consultas en paralelo (una por ranking) más la de horarios, sobre un pool de 5 conexiones (`src/db/client.ts`). El tope de 6 llamadas por pregunta y la cuota de RN-31 lo acotan; si el pool se vuelve el cuello de botella, se secuencian los rankings.
  - **Evaluación:** `npm run eval:search -w apps/api` (fuera del CI; Docker y el modelo local) mide Recall@5 y MRR sobre un set versionado en `apps/api/test/eval/`. Cualquier cambio de umbrales, de armado de texto o de búsqueda pasa por ella.
  - **Evaluación de cobertura del asistente (#330):** `npm run eval:coverage -w apps/api` (fuera del CI; Docker, el modelo local y `LLM_API_KEY`) mide 251 preguntas sobre las 19 variables del catálogo, contra un oráculo calculado desde el seed (`test/eval/assistant-coverage/oracle.ts`): cumplimiento de restricciones, hit@3, repreguntas y abstenciones. `EVAL_SUBSET=smoke` corre 34. Con `EVAL_RUNNER=ai-sdk` usa el bucle de AI SDK (#321): `EVAL_PROVIDER` y `EVAL_MODEL` eligen proveedor y modelo, `EVAL_MAX_RETRIES` (0 a 6) deja esperar el `retry-after` de un 429, y cada proveedor lee su clave (`GROQ_API_KEY`, `OPENROUTER_API_KEY`, ver `docs/eval/assistant-baseline.md`). La línea de base está en `docs/eval/assistant-baseline.md`.
  - **Evaluación del asistente completo (#103, #276):** `npm run eval:assistant -w apps/api` (fuera del CI; Docker, el modelo local y una clave de Groq en `LLM_API_KEY`) es la evaluación de regresión del asistente actual (la del spec 19 es `eval:coverage`) y corre un set versionado de 42 preguntas (7 de conversación de dos o tres vueltas, #278) contra Groq real con el mismo bucle, herramientas y presentación que la API. Mide exactitud, abstenciones, tiempo al primer estado SSE, tiempo total, llamadas y tokens por tipo de pregunta. Respeta la capa gratuita (pausa según los tokens por minuto, reintento ante 429 y corte si se agota la cuota diaria). No es una prueba de regresión: el modelo no es determinista.
- **Respuestas explicadas y validación parcial (#277):** cada recomendación se valida por separado (`buildAssistantPresentation`): la que cita evidencia inexistente, cruzada o repetida se descarta y las demás quedan, y si ninguna es válida hay abstención; `discardedRecommendations` y el log `assistant.invalid_citations` dejan rastro. El modelo elige `reasons` de una lista cerrada (`ASSISTANT_HIGHLIGHTS` en `packages/shared`) y `assistant-explanation.rules.ts` deja en `highlights` solo los que tienen un dato en la tarjeta, sumando los que implica el plan. El evento `reply` suma `criteria` (`planCriteria`: los filtros aplicados, sin `query` ni `category`, que escribe el modelo) y la web arma el texto con sus formateadores. Los dos campos son opcionales: **desplegar primero la web y después la API**. El orden por distancia usa `distanceMeters` de la tarjeta.
- **Evidencia y tarjetas:** el servidor comprueba comercio, producto y reseña contra los resultados de esa consulta, descarta las recomendaciones con citas repetidas o cruzadas, ordena por RN-15 cuando se pide "el mejor" y construye tarjetas con datos actuales. Precio, puntaje, horarios, enlaces y extractos salen de las herramientas; no se muestran motivos libres del modelo.
- **Privacidad:** la pregunta escrita por el Cliente se envía a Groq, que ya figura como tercero en la arquitectura. La API no envía identidad ni coordenadas; cuando la búsqueda filtra u ordena por cercanía, Groq recibe las distancias calculadas por la herramienta, pero no la ubicación del Cliente (`#279` omite `distanceMeters` hacia Groq en búsquedas sin filtro cercano, aunque las tarjetas del servidor sí la muestran cuando el cliente activó la ubicación). Esta no se persiste. Las reseñas no incluyen datos del autor. El texto puede incluir datos que el usuario decida escribir; no hay una detección automática de datos personales.
- **Ficha del comercio:** `get_merchant` compone por servicios la ficha activa y hasta 50 productos disponibles, con precio, horarios y puntajes actuales. Si faltan vectores, se devuelve menos resultados, nunca texto inventado.
- **SSE:** la API valida y reserva antes de abrir `200 text/event-stream`; emite estados, heartbeat cada 15 s y un único evento terminal (`reply`, `abstention` o `error`). Si Groq falla antes de abrirlo responde Problem Details, incluido `503` y `Retry-After`; si falla después, el HTTP ya es 200 y se envía `error` terminal con `status: 503` y `retryAfterSeconds`. El stream es `no-store`, espera `drain`, y cancela el trabajo ante desconexión o `SIGTERM`. El primer estado llega después de aceptar la llamada inicial al proveedor; no equivale al primer texto de respuesta. El estado `searching` puede llevar `tool` (#264): el nombre de la herramienta que el servidor ejecuta en ese momento (`search_menu_items`, `search_merchants`, `search_reviews` o `get_merchant`), uno por cada llamada válida, conocida y dentro de los topes. Es un valor del servidor, nunca texto del modelo (RN-30), y las demás fases no lo llevan; una ronda sin ninguna herramienta conocida emite `searching` sin `tool`. La web muestra un texto por herramienta y hace entrar las tarjetas de la respuesta de a una (200 ms, 80 ms entre cada una, sin animación con `prefers-reduced-motion`); el texto sigue sin simularse token por token.
- **Embeddings:**
  - `Xenova/multilingual-e5-small` **cuantizado (`q8`)** en el proceso de la API; `predev` y `prebuild` lo preparan en `apps/api/.cache/huggingface`, excluido de Git, y el runtime usa `local_files_only`;
  - los pesos se cargan una sola vez: al arrancar, en segundo plano (#266), o con el primer uso si `EMBEDDINGS_PRELOAD=false`; el build falla si no puede preparar el modelo;
  - es un modelo asimétrico: las preguntas se embeben con el prefijo `query: ` y los productos y reseñas con `passage: `; sin prefijos, la búsqueda empeora sin dar error;
  - el texto canónico de producto es nombre, descripción y etiquetas; el de reseña, título y cuerpo. El precio, el puntaje y los datos personales no forman parte del embedding;
  - el alta y edición confirman primero el dato principal y encolan después el cálculo con concurrencia 1 y hasta 100 tareas pendientes. Si falla o se llena la cola, `embedding` queda `NULL`; al editar texto se invalida dentro de la transacción y el guardado condicional descarta resultados obsoletos;
  - **al arrancar (#266)**, después de `server.listen` y en segundo plano, la API carga el modelo (`passageEmbedder.preload()`) para que la primera pregunta no pague la carga, y después reconcilia los pendientes: pide los ids con embedding `NULL` por keyset en tandas de 25, los encola con las mismas claves que la web y espera a que la cola quede libre entre tanda y tanda, así no pasa el tope de 100 ni le quita lugar a los guardados. No demora el arranque ni `/api/health`; el progreso y los fallos se registran con eventos estables (`assistant.embeddings_preloaded`, `assistant.embedding_reconcile_started`, `assistant.embedding_reconcile_completed` y `assistant.embeddings_preload_failed`) y un fallo no tumba el proceso, y el primer uso vuelve a intentar la carga. Un apagado (`SIGTERM`) corta la reconciliación entre tandas. `EMBEDDINGS_PRELOAD=false` desactiva las dos cosas. Lo que falla se reintenta en el próximo arranque;
  - el backfill idempotente procesa solo filas `NULL`, hasta 500 por tipo por ejecución por defecto. Después de revisar `DATABASE_URL`, se puede invocar con `npm run backfill:embeddings -w apps/api -- --apply` (o ajustar el límite con `--limit`); es opcional: al arrancar, la API ya reconcilia los pendientes (#266), y este comando sirve para tandas mayores o con `EMBEDDINGS_PRELOAD=false`; no se ejecuta automáticamente;
  - el orden final usa el puntaje ajustado (RN-15).
- **Conversación y repreguntas (#278):** `assistant-context.service.ts` vuelve a leer de la base cada comercio y plato del historial (`getSummaries`, `getAvailableByIds`), descarta lo que ya no existe y arma un bloque `<conversation_context>` con `<` escapado que viaja como dato antes de la pregunta, en el plan y en la búsqueda. El plan puede traer `clarification` (dimensión cerrada y 2 a 4 valores validados con los esquemas de `packages/shared`); si la cuota lo permite y el pedido no es una respuesta a otra repregunta, el bucle corta con una sola llamada, sin herramientas, y la presentación emite el evento `clarification`. `applyPlanPatch` aplica por código el parche de `clarificationAnswer` o `refine` sobre el plan (si el modelo no devolvió uno válido, sobre un plan mínimo). Si falla la lectura del contexto, la pregunta se responde sin él.
- **Cliente web (#102):** el asistente es un panel flotante (#269): `AssistantProvider` vive en `AppShell` y guarda la conversación solo en memoria de la pestaña (y manda las últimas 3 vueltas como contexto, #278), `/asistente` es un atajo que abre el panel sobre el listado, el visitante ve una invitación a ingresar (sin llamadas a la API) y la web habilita el envío solo para el Cliente verificado. El cliente tipado hace `POST` con `Authorization`, `Accept: text/event-stream`, `cache: no-store` y un único intento, salvo el refresh de sesión ante 401 previo al stream. El parser SSE incremental limita bytes/frame, tolera chunks UTF-8 parciales, `CRLF`, comentarios heartbeat y varias líneas `data:`, y valida cada `{ id, event, data }` con los esquemas de `packages/shared` (ADR 0011). La interfaz muestra solo las fases reales y una respuesta terminal ya validada; no simula tokens, no persiste el historial, mantiene la ubicación aproximada solo en memoria de la pestaña cuando el cliente la activa con permiso previo (`#279`, redondeada a 100 m y limpiada al cambiar de cuenta o cerrar sesión) y no inventa contadores o timestamps. Cancelar aborta la lectura; los reintentos son manuales. No se usa Vercel AI SDK (ADR 0013).
- **Memoria:** medida en Render (512 MB, #31): RSS pico **436,2 MB** y estable **422,6 MB** (~75–90 MB de margen, con `ONNXRUNTIME_NODE_INSTALL=skip`). Una sola instancia, con el modelo cargado una vez (la medida de #31 fue con carga bajo demanda; la carga al arrancar de #266 no cambia el pico); plan B si luego no alcanzara: calcular los embeddings fuera de la API y buscar con texto completo de PostgreSQL.
  - La validación local de #99 confirmó que el build conserva el modelo `q8` en caché y que una inferencia desde `dist` funciona sin red (384 valores, norma ≈1). No se volvió a medir RSS en Render; el margen de #31 sigue siendo el único dato de producción.

### Empleados del comercio (#50)

- El dueño verificado de un comercio activo agrega y lista empleados en `/api/v1/merchants/:merchantId/staff` y quita una membresía en `/api/v1/merchants/:merchantId/staff/:userId` (RN-21, RN-22, RN-24).
- La API usa la misma respuesta para una cuenta inexistente, dada de baja, sin verificar o administradora (RN-27). El alta bloquea los usuarios elegibles antes del comercio. La baja borra únicamente la membresía `staff` del comercio solicitado. Los permisos de cada nuevo pedido se consultan en la base.
- El listado es privado y devuelve identificador, nombre y email. Al agregar un empleado también se cancelan sus canjes pendientes en ese comercio (RN-08, ver [Cancelaciones de canjes por otras reglas (#59)](#cancelaciones-de-canjes-por-otras-reglas-59)). Los eventos `staff.added` y `staff.removed` se registran después de confirmar la transacción y solo incluyen identificadores.

### Solicitudes para sumar comercios (#291)

- `POST /api/v1/merchants/onboarding-requests` recibe de forma pública (`security: []`) los datos mínimos de un comercio y su dueño validados con `merchantOnboardingRequestSchema` (`z.strictObject`), sin crear tablas ni guardar filas en la base de datos.
- Si falta `ADMIN_CONTACT_EMAIL`, responde `503 onboarding_unavailable`. Si está definida, arma el correo `merchant_onboarding_request` con todos los campos escapados contra HTML, lo encola en segundo plano mediante `mailer.sendInBackground` hacia `ADMIN_CONTACT_EMAIL`, registra un log sin datos personales (`event: 'merchant.onboarding_requested'`, `RNF-09`) y responde `202 Accepted` con un límite de 3 pedidos por hora por IP (`RNF-08`). El equipo administrador da de alta luego el comercio desde `/admin/comercios/nuevo` (HU-20).

### Modo caja

- **Selector y caja web (#85):** `GET /api/v1/me/merchant-memberships` lista las membresías del cliente verificado de la sesión con el nombre, rol y estado de cada comercio. `/caja` permite elegir un comercio activo y `/caja/[merchantId]` toma el comercio de la ruta. La caja pide el nombre de pila con la vista previa y confirma con el endpoint existente y una clave de idempotencia por intento. El token del cliente se mantiene en memoria durante el flujo.
- **QR del comercio en caja (#86):** `"Cobrar con sello"` emite `POST /api/v1/merchants/:merchantId/qr` bajo demanda (`gcTime: 0`), lo renueva cada 30 s sin re-emitir al enfocar ni reconectar, y consulta `GET /api/v1/merchants/:merchantId/qr/:jti` cada 2 s manteniendo la consulta de los `jti` anteriores vigentes (< 60 s) para no perder escaneos en el borde de la rotación (RN-03). Al vencer en el servidor o a los 60 s se oculta el QR y se detienen emisión y polling hasta regenerar; ante `403`/`404` se bloquea la caja y se revalidan membresías (RN-21, RN-24).

- **Anulación de visitas (#53):** el dueño verificado de un comercio activo usa `POST /api/v1/merchants/:merchantId/visits/:visitId/void` y envía un motivo de 5 a 500 caracteres. La API bloquea la visita y el sello, vuelve a verificar los permisos y exige un sello sin consumir y una visita dentro de las 24 h. Escribe la anulación en ambas filas en la misma transacción. La visita sigue ocupando el día (RN-02, RN-25).
- Si existe una reseña, la transacción crea una denuncia a nombre del dueño, conserva la denuncia previa si sigue abierta o reabre la misma fila si estaba resuelta. La reseña conserva su estado de publicación y la moderación decide sobre ella (RN-16). El evento `visit.voided` se registra después del commit con identificadores.
- **Denuncia automática (#66, RN-25):** solo se crea para reseñas publicadas y no borradas, que son las que esperan una decisión: una ya oculta ya tuvo la suya (y con la visita anulada no se puede restaurar, así que queda oculta para siempre) y una borrada no cambia con la moderación. El motivo se guarda como `Visita anulada por el dueño: <motivo de la anulación>`, recortado a 500 puntos de código Unicode por `ck_review_flags_reason_length`, así el admin distingue la denuncia automática de una manual en la cola. Una denuncia manual abierta se conserva con su motivo original, sin el prefijo. Código: `reviews-visit-flag.{repository,service}.ts`.
- **Historial de visitas (#54):** `GET /api/v1/me/visits` usa el cliente de la sesión y `GET /api/v1/merchants/:merchantId/visits` exige la membresía de dueño del comercio activo. Ambas rutas requieren sesión, devuelven `Cache-Control: no-store` e incluyen las anuladas con `voided` (RN-25). La paginación usa `cursor` y `limit` (20 por defecto y hasta 50), ordena por `created_at DESC, id DESC` y preserva los microsegundos del timestamp en el cursor. `businessDate` sale de la visita registrada con el día de negocio de Argentina (RN-40).

- **QR del cliente (#51):** `POST /api/v1/me/qr` emite un token para un cliente verificado, con `QR_TOKEN_SECRET` y un vencimiento de 60 s. La pantalla puede pedir otro cada 30 s. Si falta la clave, las rutas de QR responden `503`.
- **Vista previa y confirmación:** `POST /api/v1/merchants/:merchantId/visits/preview` muestra solo el nombre de pila y deja disponible el token. `POST /api/v1/merchants/:merchantId/visits` comprueba la membresía del operador y que el cliente pueda sumar en ese comercio. Consume el token y registra la visita y el sello en una transacción. La fecha se calcula con `BUSINESS_TZ` y el vencimiento del sello toma el plazo vigente del programa.
- Para una confirmación con `Idempotency-Key`, el actor autorizado recupera durante 24 h la respuesta original con la misma clave, comercio y cuerpo. Si cambia el cuerpo, recibe `422`. El registro `visit.registered` se escribe después del commit y contiene solo identificadores.
- **QR del comercio (#52):** el miembro verificado de un comercio activo emite su QR con `POST /api/v1/merchants/:merchantId/qr` y consulta su propio `jti` con `GET /api/v1/merchants/:merchantId/qr/:jti`. El QR vence a los 60 s. La caja puede renovarlo cada 30 s y consultar su estado cada 2 s. La consulta devuelve pendiente, vencido o usado. Cuando está usado incluye el nombre de pila.
- Un cliente verificado escanea con `POST /api/v1/merchants/:merchantId/visits/scan` y dispone de 10 intentos por minuto. Se usa `ST_DWithin` sobre `geography` con un radio inclusivo de 150 m y se rechaza una precisión peor que 100 m (RN-04). Las coordenadas viajan en el cuerpo y se usan solo para la consulta. Si el pedido es idempotente, se conserva una huella autenticada del cuerpo junto con la respuesta de visita y sello.
- El escaneo revalida la membresía del emisor y reutiliza la confirmación atómica del #51, con el método `customer_scans`. Al emitir se purgan los QR del comercio vencidos y sin usar. Los QR usados se conservan para su visita.
- **QR del comercio:** la pantalla consulta cada 2 s si el QR ya se usó (polling). Por eso "Sello sumado" aparece en 2 s o menos (HU-07, HU-13). No hace falta tiempo real ni SSE.
- **QR del cliente, la confirmación (#207):** la API no avisa que la caja escaneó (la vista previa no consume el token), así que `/mi-qr` consulta `GET /api/v1/me/visits?limit=1` cada 4 s, desde que hay un QR y solo con la pestaña visible. Es la confirmación una visita no anulada con `createdAt` igual o posterior a la emisión del primer QR de la pantalla (`expiresAt` menos 60 s); las dos horas salen del reloj de la API. La web solo lee: el sello lo suma el servidor (RN-01).
- **Renovación:** los dos QR se renuevan cada 30 s (RN-03, ADR 0007).

### PWA y conexión
- **Instalable:** `app/manifest.ts` y un service worker propio (`public/sw.js`, sin librerías). Guarda `/_next/static/*` al usarlos y una página "Sin conexión" precargada; no intercepta `/api`: los datos de la API van siempre por red, sin nada del dominio offline (ADR 0013).
- **Sin conexión:** se muestra "Sin conexión".
- **API dormida:** si tarda en responder, a los 3 s aparece "Estamos despertando el servidor…" y se reintenta con espera creciente (1, 2, 4 y 8 s, y después 15 s con ±25 % de jitter) ante 502, 503 o 504, hasta 90 s en total para cubrir el arranque en frío de Render, que tarda más de 60 s (RNF-10, #300). Los `GET` se reintentan siempre; los demás métodos, solo ante un 502 o 503 sin `problem+json` (el pedido no llegó a la API), porque un 504 o un corte de red pudieron haberse aplicado.

### Cierre
- **Cierre ordenado:** al recibir `SIGTERM` se terminan los pedidos en curso y se cierra el pool de la base.

### La cámara y el GPS

El navegador solo permite la cámara (lector de QR) y la ubicación en contextos seguros: HTTPS o `localhost`.
- **Celular contra desarrollo:** `npm run dev:https` (`next dev --experimental-https`, que arma un certificado con mkcert). Hay que instalar la autoridad de mkcert en el celular; el flag es experimental.
- **Alternativa:** probar en el entorno de prueba.
- **Permiso de ubicación:** se pide recién cuando el usuario toca "Cerca tuyo", activa la ubicación en el asistente (`#279`) o escanea el QR del comercio, después de explicar para qué se usa. La app funciona sin ella.

## 7. Riesgos y deuda técnica

- **API dormida:** el plan gratuito de Render la apaga tras 15 min sin tráfico y tarda algo más de un minuto en volver. Las dos APIs comparten 750 horas gratis por mes, así que solo la de producción se mantiene despierta, de 08:00 a 24:00 (Argentina), con un ping cada 10 minutos de `.github/workflows/render-keepalive.yml` (#300); de noche duerme. Mitigación: despertarla con `/api/health/ready` antes de la demo, y el mensaje de RNF-10.
- **Base pausada:** Supabase pausa un proyecto gratuito tras una semana con poca actividad. Mitigación: revisar el panel y despertarla con `/api/health/ready`. **Nunca correr el seed para despertarla:** el seed vacía la base.
- **Mails:** Render gratuito bloquea SMTP y no hay dominio propio. Mailjet con un remitente validado puede caer en spam. Mitigación: avisar en la interfaz; los usuarios de la demo se crean ya verificados.
- **Límites de Groq:** unos 8.000 tokens por minuto para toda la app (uno o dos usuarios por minuto) y unos 200.000 por día. Mitigación: contexto de a lo sumo 3 vueltas, rondas y tokens acotados, tope diario de tokens del servidor (RN-31), 503 claro ante un 429, y la demo de a una persona.
- **Memoria de Render (512 MB):** API, modelo de embeddings y argon2 comparten la instancia. Medido en #31: 436,2 MB pico / 422,6 MB estable (~75–90 MB de margen). Mitigación: modelo int8, carga diferida en una sola instancia y vigilar el RSS al sumar módulos.
- **Node 26 en Render:** confirmado en #31 (`26.14.0` vía `NODE_VERSION=26`).
- **Avisos de seguridad de Next y React:** App Router expone React Server Components; desde diciembre de 2025 hubo avisos casi todos los meses, incluidas ejecuciones remotas de código. Mitigación: la superficie mínima de "Estructura de la web" y actualizar por la excepción de seguridad, con las alertas de Dependabot activas.
- **Proxy con el preset de Next.js:** el rewrite de `vercel.json` y el SSE se probaron en #31 con una página estática. Mitigación: confirmarlo en #69 y, si falla, `proxy.ts`.
- **PostGIS distinto:** 3.7 en local y 3.3 en Supabase. Mitigación: usar solo funciones de la 3.3.
- **QR del comercio siempre visible:** si alguien lo deja fijo en pantalla, se pierde la garantía de compra. Mitigación: el QR solo aparece al tocar "Cobrar con sello", se renueva cada 30 s y muere con el primer escaneo.

Decisiones de arquitectura: ver [adr/](adr/).
