# Plan: cliente HTTP de la web

Fecha: 2026-12-05 · Issue: #71 (spec #21, ticket 8.3) · Rama: `feat/71-cliente-http-web` · Estado: Implementado, en revisión

## Contexto
#69 dejó la base de `apps/web` (Next.js App Router, TanStack Query, Vitest con jsdom y un servidor de MSW sin handlers que hace fallar cualquier pedido no previsto). Todavía no hay ningún `fetch` a la API. Este ticket arma el único cliente que van a usar las pantallas de #72–#75 y los specs siguientes.

Lo que ya existe y el cliente respeta:
- **Base de la API:** `/api/v1` en el mismo origen (rewrite de `next.config.ts` en desarrollo, `vercel.json` en Vercel). No hay URL configurable (`apps/web/.env.example`).
- **Errores (`apps/api/src/middlewares/problem.ts`):** `application/problem+json` con `type`, `title`, `status`, `code` y `requestId` opcional. Un 429 trae `Retry-After`.
- **Códigos que hoy emite la API:** `validation_failed`, `payload_too_large`, `internal_error`, `not_found`, `rate_limited`, `unauthenticated`, `forbidden`, `forbidden_origin`, `proxy_required`, `service_unavailable`, `sessions_not_configured`, `invalid_credentials`, `invalid_email_verification`, `invalid_password_recovery`, `incorrect_password`, `merchant_owner`, `invalid_image`, `invalid_photo_path`, `storage_unavailable`, `storage_not_configured`, `merchant_type_unavailable`, `merchant_slug_conflict`, `owner_unavailable`, `admin_cannot_own_merchant`, `unsupported_image_type`.
- **Sesión (ADR 0004, ADR 0013):** `POST /api/v1/auth/refresh` lee la cookie `__Secure-refresh` (`Path=/api/v1/auth`, `SameSite=Strict`), exige `Sec-Fetch-Site: same-origin` y responde `sessionResponseSchema` (`{ accessToken }`). **Un refresh ya usado revoca toda la familia de sesiones** (`auth-sessions.service.ts`): dos refresh con la misma cookie cierran la sesión. Por eso el refresh tiene que ser único en la pestaña **y** entre pestañas.
- **Esquemas:** `packages/shared` exporta los de auth y perfil; no hay esquema del problem+json.

Queda **fuera:** pantallas y formularios (#72–#74), el layout que exige sesión y el hook `useSession` para él (#73), el lector del SSE del asistente (spec 12), la página "Sin conexión" (ya está en #69) y los componentes del sistema de diseño (#70).

## Decisiones (para objetar al revisar)
1. **Un esquema del problem+json en `packages/shared`** (`problemDetailsSchema`), para validar las respuestas de error con la misma fuente que la API. La API no se toca en este ticket; adoptarlo en `problem.ts` de la API queda como posible ticket aparte.
2. **La lista de `code` → mensaje vive en la web** (`error-messages.ts`), tipada con `satisfies Record<…, string>`. Un `code` desconocido cae en un mensaje genérico por status (400, 401, 403, 404, 409, 429, 5xx). Nunca se muestra el `title` crudo de la API ni un texto técnico (historia 18 del spec).
3. **Sin dependencias nuevas.** El cliente no importa `zod` (sería una dependencia fantasma de la web): tipa con un tipo estructural de esquema (`{ safeParse(data: unknown): … }`) que cumplen los esquemas de `packages/shared`, e infiere request y response de ellos.
4. **Refresh único con dos niveles:**
   - en la pestaña, una sola promesa compartida (single-flight): N pedidos con 401 esperan el mismo refresh y reintentan una vez;
   - entre pestañas, `navigator.locks.request('cartio-refresh', …)` (Web Locks, Baseline): la segunda pestaña espera a la primera y usa la cookie ya rotada, así nunca se presenta un refresh usado. Sin Web Locks (jsdom, navegadores viejos) queda solo el nivel de la pestaña.
   - Si el refresh falla con 401, se borra el access token, se avisa a los suscriptores (`onSessionExpired`) y el pedido original falla con `unauthenticated`. No hay redirección acá: la hace el layout de #73.
   - El 401 solo dispara refresh en pedidos con `auth: true` y con `code: unauthenticated`. Login, refresh y logout nunca disparan otro refresh.
5. **Reintento ante 502/503/504 y errores de red**, con espera exponencial y jitter (1 s, 2 s, 4 s, 8 s; tope de 5 intentos y 45 s en total, pensado para el arranque en frío de Render), respetando `Retry-After` si viene:
   - `GET`/`HEAD`: siempre;
   - `POST`/`PATCH`/`PUT`/`DELETE`: solo 502 y 503 **sin** `application/problem+json` (los devuelve el proxy o Render: el pedido no llegó a la API). Un 504 o un 503 de la propia API en un método no idempotente no se reintenta, porque el pedido pudo haberse aplicado;
   - el `AbortSignal` de quien llama (TanStack Query) corta la espera y el pedido.
6. **Aviso de RNF-10 por tiempo, no por error:** un store de módulo cuenta los pedidos que llevan más de 3 s (incluidas las esperas entre reintentos). Mientras haya alguno, `ServerWakeNotice` muestra "Estamos despertando el servidor…" en una región `role="status"` (`aria-live="polite"`), con los tokens de `docs/design.md` y sin depender de los componentes de #70. Se monta una vez en `app/providers.tsx`.
7. **TanStack Query no reintenta encima del cliente:** `retry` de queries y mutations en `false` para `ApiError` (el cliente ya reintentó lo reintentable). Se ajusta el `QueryClient` de `app/providers.tsx`.
8. **Módulos solo de cliente:** cada archivo de `src/lib/api/` empieza con `'use client'` (criterio del ticket). Sin `client-only`, para no sumar dependencias.
9. **Factoría con dependencias inyectables:** `createApiClient({ fetch, sleep, random, session, wakeNotice })` para los tests, y una instancia por defecto `apiClient` para las pantallas. Así los tests no esperan segundos reales.

## Diseño
```
apps/web/src/lib/api/
├── api-error.ts         # clase ApiError { status, code, message (español), requestId? }
├── error-messages.ts    # code → mensaje en voseo; fallback por status; network_error, invalid_response
├── retry.ts             # política: ¿se reintenta?, cuánto esperar (backoff, jitter, Retry-After)
├── session.ts           # access token en memoria, subscribe, refresh single-flight + Web Locks
├── transport.ts         # fetch con reintentos y aviso; lo usan el cliente y el refresh (ver Fase 3)
├── wake-notice.ts       # store de pedidos lentos (> 3 s) para useSyncExternalStore
└── client.ts            # createApiClient y apiClient: get/post/put/patch/delete tipados
apps/web/src/components/server-wake-notice.tsx
```
Forma de uso que van a tener las pantallas:
```ts
const session = await apiClient.post('/auth/login', {
  request: loginRequestSchema,
  response: sessionResponseSchema,
  body: values,         // tipo inferido de loginRequestSchema
});                      // tipo inferido de sessionResponseSchema
const profile = await apiClient.get('/me', { response: profileResponseSchema, auth: true, signal });
```
Cada pedido:
1. valida el body con `request` antes de enviarlo (un error local es `ApiError` `validation_failed`, sin ir a la red);
2. manda `Accept: application/json, application/problem+json`, `Content-Type` si hay body, `Authorization: Bearer` si `auth: true` y hay token, `credentials: 'same-origin'` y `cache: 'no-store'`;
3. 2xx: valida con `response` (si no coincide, `ApiError` `invalid_response` y el detalle a `console.error`, sin datos del usuario); 204 devuelve `undefined`;
4. error: valida el problem+json con `problemDetailsSchema`; si no lo es (HTML de un proxy, cuerpo vacío), arma el error por status;
5. 401 con `auth: true` → paso 4 de las decisiones; 502/503/504 o red → decisión 5.

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, y se detiene para revisión)

### Fase 1 — Errores RFC 9457 y mensajes en español
- `packages/shared/src/problem.ts`: `problemDetailsSchema` (`type`, `title`, `status` entero 400–599, `code` no vacío, `requestId` opcional; acepta campos extra con `z.looseObject` para que la API pueda sumar alguno sin romper la web) y su tipo `ProblemDetails`. Export en `src/index.ts`. Test en `problem.test.ts` (`node --test`, como los otros de `shared`).
- `src/lib/api/api-error.ts` y `src/lib/api/error-messages.ts` (decisión 2), con todos los códigos de la lista del contexto más `network_error` ("Sin conexión. Revisá tu conexión y probá de nuevo"), `invalid_response` y `server_waking` si se agotan los reintentos.
- `test/api-responses.ts` (archivo nuevo, no `test/setup.ts`): ayudantes para los handlers de MSW: `problem(status, code)` arma un problem+json que pasa por `problemDetailsSchema`.
- **Tests:** cada `code` conocido da su mensaje; un `code` desconocido da el del status; un 502 con HTML da el genérico de 5xx; ningún mensaje repite el `title` de la API.
- **Hecho así:** `api-error.ts` también exporta `apiErrorFromResponse(response)`, que cubre el paso 4 de Diseño; `client.ts` (fase 2) la usa. Sin problem+json, el `code` es `http_error` y el mensaje sale del status.

### Fase 2 — Cliente tipado, sesión en memoria y refresh único
- `src/lib/api/session.ts`: `getAccessToken`, `setAccessToken`, `clearSession`, `subscribe` (para un futuro `useSyncExternalStore` de #73), `onSessionExpired` y `refreshSession()` con single-flight y Web Locks (decisión 4). `refreshSession` es la que va a llamar el layout de #73 al montar para recuperar la sesión después de recargar.
- `src/lib/api/client.ts`: `createApiClient` y `apiClient` (decisiones 3, 8 y 9), con los pasos de Diseño menos el reintento por 5xx.
- **Tests con MSW** (respuestas armadas con los esquemas de `packages/shared`):
  - request y response válidos; body inválido no sale a la red; response que no cumple el esquema da `invalid_response`; 204 sin cuerpo;
  - **refresh único ante dos 401 simultáneos:** dos `get` con `auth: true` reciben 401, el handler de `/auth/refresh` se llama **una** vez y los dos pedidos se reintentan con el token nuevo;
  - refresh que falla con 401: se borra el token, `onSessionExpired` se llama una vez y los dos pedidos fallan con `unauthenticated`;
  - un 401 de `/auth/login` (`invalid_credentials`) no dispara refresh;
  - entre pestañas: con un `navigator.locks` falso, dos instancias que refrescan a la vez se serializan (la segunda empieza cuando la primera terminó);
  - el reintento tras el refresh no vuelve a refrescar si recibe otro 401 (sin bucles).
- **Hecho así:**
  - `session.ts` exporta `createSession` y la instancia `session`; las operaciones son sus métodos (`session.refreshSession()`), para que los tests armen varias pestañas.
  - El cliente suma `put` (`PUT /me/photo`). `createApiClient` recibe `fetch` y `session`; `sleep`, `random` y `wakeNotice` llegan con la fase 3.
  - Un 401 que llega cuando el token ya cambió reintenta sin otro refresh; si la sesión se cerró mientras tanto, falla sin refrescar. Un login o logout durante un refresh gana sobre su resultado.
  - El refresh no recibe `signal`: cortarlo después de que la API rotó la cookie dejaría en uso la vieja.

### Fase 3 — Reintento ante 502/503/504 y aviso de RNF-10
- `src/lib/api/retry.ts` (decisión 5) y su uso en `client.ts`.
- `src/lib/api/wake-notice.ts` (decisión 6) y `src/components/server-wake-notice.tsx` (`'use client'`, `useSyncExternalStore`).
- `app/providers.tsx`: monta `<ServerWakeNotice />` y configura `retry` del `QueryClient` (decisión 7).
- **Tests:**
  - `retry.ts`: tabla de método × status × content-type → reintenta o no; esperas crecientes con jitter acotado; `Retry-After` en segundos manda sobre el backoff; tope de intentos y de tiempo total;
  - cliente: un `GET` con 503, 503 y 200 devuelve los datos tras dos reintentos; un `POST` con 504 no se reintenta; un `POST` con 502 sin problem+json sí; abortar el `signal` durante la espera corta sin otro pedido;
  - aviso (con `vi.useFakeTimers` y un handler de MSW que no responde hasta que el test lo libera): no aparece a los 2,9 s, aparece a los 3 s con el texto exacto y `role="status"`, y desaparece cuando el pedido termina; con dos pedidos lentos desaparece recién cuando terminan los dos;
  - axe sobre `ServerWakeNotice` visible, **solo si #70 ya mergeó su configuración de axe**; si no, la cubre el ticket que la mergee después (ver Coordinación con #70).
- **Hecho así:**
  - El bucle de reintentos y el aviso viven en `transport.ts` (un `fetch` con reintentos), no en `client.ts`. Lo usan el cliente y el refresh de `session.ts`: tras recargar con Render dormido, lo primero que sale es el refresh y sin reintentos la sesión fallaría en el arranque en frío.
  - `retry.ts` queda como política pura (qué se reintenta y cuánto se espera); el jitter es de ±25 %, para que cada espera sea mayor que la anterior.
  - Si se agotan los reintentos con un 502/503/504 sin problem+json, el error es `server_waking`; con problem+json conserva el `code` de la API, y un corte de red es `network_error`.
  - `createApiClient` suma `now` a las dependencias inyectables, para probar el tope de 45 s.
  - Axe: el repo todavía no tiene su configuración (#70), así que no hay test de axe.

### Fase 4 — Documentación y cierre
- `apps/web/README.md`: sección "Cliente HTTP" (cómo se llama, `auth: true`, qué se reintenta, cómo sumar un `code` nuevo) y la línea de `src/lib/` del árbol.
- `docs/plans/2026-11-30_project-foundation.md` › Fase 5: tildar el ítem del cliente HTTP.
- `CHANGELOG.md` › `[Sin publicar]`: el cliente y el aviso de RNF-10.
- Sin cambios en ADR: el diseño cumple ADR 0004, 0011 y 0013. Si al revisar se pide adoptar `problemDetailsSchema` en la API, va a un ticket aparte.
- `/evaluate` antes del PR; commit, push y PR con permiso, `Closes #71` y `Refs: RNF-10`.
- **Hecho así:** el README documenta también el refresh único y `session.refreshSession()`, porque #73 lo necesita. Los nombres de esquema del ejemplo son ilustrativos. La rama se renombra a `feat/71-cliente-http-web` antes del push.

## Verificación
- `npm test`, `npm run lint` y `npm run typecheck` en verde desde la raíz; `npm run build -w apps/web` compila.
- A mano con `npm run dev` y la API levantada: un `GET /api/v1/...` desde la consola con `apiClient` responde; con la API apagada, a los 3 s aparece "Estamos despertando el servidor…" y, al levantarla, el pedido termina y el aviso se va.

## Coordinación con #70 (otro agente, en paralelo)
#70 toca `src/components/ui/`, probablemente `package.json` y `package-lock.json` (`lucide-react`, `radix-ui`, axe), `src/styles/globals.css`, `test/setup.ts` (matchers de axe), `components.json` y `docs/design.md`. Este plan **no toca ninguno de esos archivos**:
- no suma dependencias;
- los ayudantes de MSW van en un archivo nuevo (`test/api-responses.ts`), no en `test/setup.ts`;
- el aviso usa clases de Tailwind con los tokens que ya están en `globals.css` y vive en `src/components/`, fuera de `ui/`.

Si #70 mergea antes, se actualiza la rama y se evalúa usar su componente de aviso o badge en `ServerWakeNotice`, sin cambiar el comportamiento.

## Archivos
- **Nuevos:** `packages/shared/src/problem.ts`, `packages/shared/src/problem.test.ts`, `apps/web/src/lib/api/{api-error,error-messages,retry,session,transport,wake-notice,client}.ts` con sus `*.test.ts`, `apps/web/src/components/server-wake-notice.tsx` y su test, `apps/web/test/api-responses.ts`, este plan.
- **Compartidos que se modifican** (otros tickets también pueden tocarlos; conflicto de merge, no bloqueo):
  - `packages/shared/src/index.ts` — export del esquema nuevo;
  - `apps/web/app/providers.tsx` — `<ServerWakeNotice />` y `retry` del `QueryClient`;
  - `apps/web/README.md` — sección del cliente;
  - `CHANGELOG.md` — entrada en `[Sin publicar]`;
  - `docs/plans/2026-11-30_project-foundation.md` — ítem de la Fase 5.

## Riesgos
- **`'use client'` en módulos sin componentes:** si Next se queja al importarlos desde un Client Component o rompe el árbol de módulos en el build, se deja la directiva solo en el componente y se documenta el desvío.
- **Fake timers y MSW:** si MSW no avanza con los timers falsos, el aviso se prueba inyectando el reloj en `wake-notice.ts` en vez de falsear `setTimeout`.
- **Web Locks en el navegador integrado de Claude Desktop:** se verifica a mano en Chromium, como el service worker de #69.
