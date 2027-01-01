# 14. Protección optimista de rutas con sesión en `proxy.ts`

Fecha: 2026-12-19
Estado: Aceptada (#301, spec #298). La parte de renderizado en el servidor se suma en #302.

## Contexto
La corrección del curso señaló que las pantallas con sesión se protegían solo en el navegador (`RequireSession`), cuando lo trabajado en clase era resolverlo en el servidor con `proxy.ts` o `redirect`. El ADR 0013 había decidido lo contrario: "no se protege ninguna ruta en el servidor". Los hechos que lo motivaron siguen vigentes:
- **El servidor de Next nunca ve la sesión (ADR 0004).** El access token vive en la memoria del navegador y la cookie de refresh (`__Secure-refresh`) tiene `Path=/api/v1/auth`: el navegador no la manda en una navegación a `/mis-sellos` o `/panel`.
- **La seguridad real está en la API.** Cada ruta valida el token, el rol y la pertenencia al comercio (`docs/roles.md`). Lo que muestre la web no cambia lo que la API deja hacer.
- **Pasar el refresh a `Path=/`** haría que viaje en cada pedido de página y obligaría al servidor de Next a manejar un secreto.

Lo que sí se puede mejorar: hoy una persona sin sesión descarga el HTML y el JavaScript de una pantalla privada, la ve un instante como esqueleto y recién después el navegador la redirige.

## Opciones consideradas
1. Dejar todo en el cliente (`RequireSession`), como hasta el ADR 0013.
2. Mover la cookie de refresh a `Path=/` y validarla en `proxy.ts`.
3. Una **cookie indicadora** sin secretos, emitida por la API junto con la de refresh, que `proxy.ts` usa para redirigir al login antes de renderizar.

## Decisión
Opción 3.

- **La cookie:** `__Host-cartio-session=1`, `HttpOnly; Secure; SameSite=Lax; Path=/`, sin `Domain`, con la misma duración que la sesión.
  - La emite la API en el login, el acceso rápido de demo y cada refresh (`setSessionIndicatorCookie`).
  - La borra en el logout, la baja de la cuenta, el reset de contraseña, la verificación de email (los dos últimos revocan todas las sesiones) y un refresh con `401` (`clearSessionCookies`, en `apps/api/src/modules/auth/auth-cookie.ts`).
  - `SameSite=Lax` y no `Strict`: un enlace externo (un mail, WhatsApp) a una pantalla con sesión tiene que abrirla. La de refresh sigue en `Strict`.
- **El chequeo:** `proxy.ts` redirige con `307` a `/ingresar?next=<ruta>` si el pedido es a una ruta de `protectedPathPrefixes` (`apps/web/src/lib/auth/route-protection.ts`) y falta la cookie. La respuesta lleva la CSP y `Cache-Control: no-store`. Los prefetch de `next/link` no pasan por el `proxy` (su `matcher` los excluye); el pedido real de la navegación sí.
- **Es optimista:** la cookie solo dice que en ese navegador hubo un login. Puede estar vencida o ser falsa. Quien la fabrica a mano llega a una pantalla vacía: `RequireSession` lo manda al login (o muestra el esqueleto) y la API le devuelve `401` en cada pedido. No obtiene ningún dato.
- **La portada (#448):** `app/page.tsx` mira la misma cookie para armar en el servidor la portada del visitante (sin cookie) o el saludo (con cookie). No lee datos de la sesión; con una cookie vencida se ve el saludo hasta que el navegador confirma que no hay sesión.
- **Lo que no cambia:** `RequireSession` se queda (recupera el token al cargar, resuelve la sesión vencida y el rol), el access token sigue en memoria, la cookie de refresh sigue con `Path=/api/v1/auth` y `SameSite=Strict`, y no se agregan Route Handlers.
- **Una pantalla con sesión nueva:** se suma a `protectedPathPrefixes`. `route-protection.test.ts` recorre `app/` y falla si una pantalla que monta `RequireSession` queda afuera.

## Datos en el servidor y Server Actions (#302)
La devolución del curso pidió listados desde Server Components y formularios con Server Actions. Se cumple sin perder las razones del ADR 0013 (Render dormido, IP del cliente, superficie de RSC):

- **Datos con respaldo:** `/`, `/comercios`, `/platos` y `/comercios/[slug]` precargan en el servidor los destacados, la primera página del listado, o el perfil, el menú y la primera página de reseñas, con `prefetchQuery` y `HydrationBoundary` de TanStack Query. El pedido sale de `src/lib/api/server-api.ts` (directo a `API_ORIGIN` con `X-Proxy-Secret`, tope de 2 s, valida con los esquemas de `packages/shared` y nunca lanza). Si la API tarda, falla o está dormida, no se hidrata nada y la pantalla pide los datos desde el navegador con el aviso de RNF-10, como antes: el peor caso suma 2 s al primer render, con el esqueleto de `Suspense`.
- **Solo datos públicos y anónimos:** el servidor no conoce la sesión ni la ubicación. Filtros, paginación, favoritos, "Cerca tuyo" y el mapa siguen en el navegador. Un 404 de la API en la ficha (RN-24) llama a `notFound()`.
- **Un Server Action** (ampliado en #310, ver la sección siguiente): `submitMerchantOnboarding` (`app/sumar-comercio/actions.ts`), con `useActionState`. En ese momento era el único formulario público sin sesión ni cookies. Valida en el servidor con `merchantOnboardingRequestSchema` (estricto, con una lista explícita de campos), llama a `POST /merchants/onboarding-requests` con `X-Proxy-Secret` y reenvía la IP del cliente en `X-Forwarded-For`, para que el límite de 3 por hora (RNF-08) no cuente a todo el sitio como una sola IP. `next.config.ts` limita el cuerpo a 20 kB. Login, registro y las pantallas con sesión no usan Server Actions: el access token vive en el navegador (ADR 0004).
- **Sin secretos en el bundle:** `server-api.ts` y los `prefetch-*` solo los importan módulos de servidor; `server-api.guard.test.ts` falla si un archivo `'use client'` los importa (no se instaló `server-only`).
- **Condición de aceptación (IP):** no se puede verificar sin desplegar. En `cartio-dev`, el 4.º envío desde un dispositivo debe dar el aviso de demasiados intentos y un envío desde otro dispositivo debe pasar. Si no, el envío vuelve al navegador y el Server Action queda solo para validar.

## Server Actions en los formularios de contraseña (#310)
Se suman dos Server Actions públicos, en `src/lib/auth/password-actions.ts`, con `useActionState`:

- **`requestPasswordRecovery`:** pide el enlace (`POST /auth/forgot-password`) y reenvía la IP del cliente para el límite de 10 pedidos por hora por IP (RNF-08).
- **`setPassword`:** define la contraseña con el token del mail. Lo usan la recuperación (`/auth/reset-password`), la bienvenida del dueño y la verificación del email (`/auth/verify-email`). El navegador manda un `kind` cerrado (`password_recovery` o `email_verification`) y el servidor elige la ruta: nunca recibe una ruta de la API.

- **`setPassword` y la verificación del registro (#434):** para `email_verification`, la API responde `200 {email}` (RN-22) y el Server Action devuelve ese email al formulario. El navegador inicia sesión con `session.login` y la contraseña recién elegida, así la sesión sigue viviendo solo en el navegador (ADR 0004) y el servidor de Next nunca guarda un token. La recuperación sigue respondiendo `204` y sin login automático.

Siguen sin sesión: los autoriza el token del mail, así que el servidor de Next no necesita el access token y el ADR 0004 no cambia. Las diferencias con `/sumar-comercio`:

- **React Hook Form valida primero** en el navegador (mismos mensajes y foco) y, si pasa, envía con `useActionState`. El Server Action vuelve a validar con los esquemas de `@cartio/shared` y no llama a la API si algo no cumple.
- **No funcionan sin JavaScript:** el token viaja en el fragmento de la URL, que el servidor no ve.
- **Errores como código:** la acción devuelve `{ code, httpStatus }` y el navegador arma el mensaje con `error-messages.ts`. Si la API no contesta, el código es `server_waking`.
- **Cookies:** guardar la contraseña cierra todas las sesiones (RN-20, RN-22). La respuesta de la API ahora llega al servidor de Next, no al navegador, así que el Server Action borra `__Host-cartio-session` y `__Secure-refresh` con `cookies()`, con los mismos atributos que la API.

Login, registro y los formularios con sesión siguen en el navegador.

## Motivos
- Cumple lo pedido (redirigir en el servidor, antes de renderizar) sin darle un secreto al servidor de Next ni cambiar el ADR 0004.
- La cookie no tiene valor para un atacante: no se puede usar contra la API y no revela nada que la persona no sepa.
- `__Host-` obliga a `Secure`, `Path=/` y sin `Domain`: ningún subdominio puede pisarla.
- Cuesta poco: un archivo puro de rutas, unas líneas en `proxy.ts` y el helper de cookies de la API.

## Consecuencias
- (+) Una visita sin sesión a una pantalla privada se redirige antes de descargar el HTML y el JavaScript.
- (+) La lista de pantallas protegidas es un dato verificado por un test.
- (−) Hay dos cookies que mantener sincronizadas. Si un flujo nuevo cierra sesiones, tiene que usar `clearSessionCookies`.
- (+) Una cookie de refresh inválida (mal formada, duplicada o demasiado grande) en la renovación o el cierre borra también la indicadora: no queda una sesión fantasma de hasta 7 días.
- (−) Quien tenía una sesión abierta antes del despliegue no tiene la cookie nueva: en la primera navegación completa a una ruta privada ve el login una vez. **Desplegar primero la API y después la web.**
- (−) En desarrollo, `__Host-` exige `Secure`: Chrome y Firefox lo aceptan en `localhost` por http, Safari no. La cookie de refresh ya tenía la misma limitación.
- Este ADR reemplaza, en lo que toca a las rutas, la línea "No se protege ninguna ruta en el servidor" del ADR 0013 y la aclaración de #69 sobre `proxy.ts`.
