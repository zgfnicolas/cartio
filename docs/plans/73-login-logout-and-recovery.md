# Plan: login, logout, recuperación y bienvenida

Fecha: 2026-12-07 · Issue: #73 (spec #21, ticket 8.5) · Rama: `feat/73-login-logout-y-recuperacion` · Estado: Implementado y evaluado; falta el PR

## Contexto
Los bloqueos ya están resueltos: #70 dejó los componentes del sistema de diseño (`Button`, `Field`, `Input`, `Card`, `Dialog`, `Skeleton`) con su configuración de axe, y #71 dejó el cliente HTTP (`apiClient`, `session`, `ApiError`, mensajes por `code`). #163 instaló `react-hook-form` y `@hookform/resolvers`. Todavía no hay ninguna pantalla de cuenta ni nada que use la sesión.

Lo que ya existe y este ticket usa:
- **API de sesión (#36, ADR 0004):** `POST /auth/login` → `200` con `sessionResponseSchema` y la cookie `__Secure-refresh`; `POST /auth/refresh` → `200` o `401`; `POST /auth/logout` → `204` (sin cookie también da `204`). Login fallido: siempre `401 invalid_credentials`; 5 fallos cada 15 min por email y por IP dan `429 rate_limited` con `Retry-After` (#37).
- **Recuperación (#38):** `POST /auth/forgot-password` → `202` con el mismo mensaje exista o no el email (cupos de 3/h por email y 10/h por IP). `POST /auth/reset-password` (`token`, `newPassword`) → `204`, o `400 invalid_password_recovery`. Cierra todas las sesiones.
- **Bienvenida del dueño (#38, #42):** el mail apunta a `/definir-contrasena#token=…`. La pantalla usa `POST /auth/verify-email` (mismo cuerpo que reset): consume el token, verifica el email, guarda la contraseña y cierra sesiones → `204`, o `400 invalid_email_verification`. El enlace vence a las 24 h; el de recuperación, a la hora (RN-22).
- **Enlaces:** `webPaths` de `packages/shared` (`/recuperar-contrasena`, `/definir-contrasena`, `/verificar-email`); el token viaja en el fragmento (`#token=`), validable con `opaqueAuthTokenSchema`.
- **Cliente (#71):** `session.refreshSession()` es single-flight y usa Web Locks entre pestañas; `session.subscribe` sirve para `useSyncExternalStore`; `onSessionExpired` avisa cuando un refresh da 401. El plan de #71 dejó a cargo de #73 el layout que exige sesión y el hook `useSession`.
- **`profileResponseSchema`** (`GET /me`): `id`, `name`, `email`, `role` (`customer` | `admin`), `emailVerified`, `photoUrl`. El dueño es un `customer` con membresía.

Queda **fuera:** registro, verificación del cliente y términos (#72); perfil y baja (#74); el aviso de "verificá tu email" (#72); el panel del dueño y el destino por rol después del login (specs siguientes); el inicio real (#75).

## Decisiones (para objetar al revisar)
1. **Rutas en español fuera de `webPaths`.** El login vive en `/ingresar`. `webPaths` es solo para los enlaces de los mails (lo usa la API); las rutas propias de la web van en `src/lib/routes.ts` (`routes.login`, `routes.home` y, reexportados, los de `webPaths`), para no escribir strings sueltos.
2. **`/recuperar-contrasena` tiene dos estados:** sin token muestra el formulario "Te mandamos un enlace" (email → `forgot-password`); con `#token=` muestra el de contraseña nueva (→ `reset-password`). Así el enlace "¿Olvidaste tu contraseña?" del login y el del mail van a la misma ruta, y un enlace vencido ofrece pedir otro en la misma pantalla. Alternativa descartada: una ruta aparte `/olvide-mi-contrasena`.
3. **El token del fragmento se lee una vez y se borra de la URL.** Un hook `useFragmentToken()` lo lee en un efecto (el HTML del servidor no lo ve), lo valida con `opaqueAuthTokenSchema` y llama a `history.replaceState` sin el fragmento, para que no quede en el historial, en una captura ni en un favorito. Token ausente o con forma inválida: mensaje "El enlace no es válido" sin ir a la API.
4. **Un formulario de contraseña nueva compartido** (`SetPasswordForm`): campo nueva + confirmación (la confirmación solo existe en la web: el esquema del formulario extiende `resetPasswordRequestSchema.pick({ newPassword })` con un `refine`). Lo usan `/recuperar-contrasena` y `/definir-contrasena`, cambiando endpoint, textos y el mensaje del `code` de error (el genérico de `invalid_email_verification` habla de "verificación", que en la bienvenida confunde: la página lo reemplaza por "El enlace de bienvenida no es válido o venció"). #72 lo puede reutilizar en `/verificar-email`, que usa el mismo endpoint y cuerpo (ver Relación con #72 y #74).
5. **Después de definir o recuperar la contraseña no hay sesión.** La API cerró todas; la web llama a `session.clearSession()`, limpia la caché de TanStack Query y muestra un estado de éxito con el botón "Ingresar" (a `/ingresar`). No se hace login automático: la API no lo ofrece y exigiría mandar la contraseña dos veces.
6. **La sesión se recupera al cargar, pero solo si hubo login.** La cookie es HttpOnly y la web no sabe si existe; refrescar en cada carga haría un `POST /auth/refresh` por cada visitante y, con Render dormido, le mostraría "Estamos despertando el servidor…" a quien solo mira el menú. Por eso el login guarda en `localStorage` una marca sin secretos (`cartio:session-hint = "1"`); el arranque refresca solo si está, y la borran el logout, un refresh con 401 y `onSessionExpired`. Si la marca miente (cookie vencida, otro navegador cerró la sesión), el refresh da 401 y queda como visitante. Costo: si se borra el `localStorage` a mano, hay que volver a ingresar.
7. **`SessionProvider` y `useSession()`.** Montado en `app/providers.tsx`. Estado: `'checking' | 'authenticated' | 'visitor'`, derivado del token de `session` con `useSyncExternalStore` más el resultado del arranque. Expone `login(values)`, `logout()` y el estado. El perfil (`GET /me`) se pide aparte con `useCurrentUser()` (TanStack Query, `auth: true`, habilitada solo con sesión), para que las pantallas que no lo necesitan no lo pidan.
8. **`RequireSession`** (el "layout que exige sesión" del spec): mientras `checking` muestra un `Skeleton` con `aria-busy`; con `visitor` redirige con `router.replace` a `/ingresar?next=<ruta actual>`. Este ticket lo crea y lo prueba; lo usa por primera vez #74 (perfil). No hay todavía ninguna página que lo necesite.
9. **`next` sin open redirect.** El login vuelve a `next` solo si es una ruta relativa del mismo sitio (empieza con `/`, no con `//` ni `/\`, y `new URL(next, location.origin).origin === location.origin`); si no, a `/`. `useSearchParams` obliga a envolver el formulario en `<Suspense>`.
10. **Logout honesto.** `POST /auth/logout`; con `204` (o `401`) se borra el token, la marca y la caché, y se avisa a las otras pestañas. Si falla por red o 5xx, **no** se borra nada y se muestra el error: la cookie seguiría viva y al recargar la sesión volvería, que es peor que un error visible.
11. **Las otras pestañas se enteran.** Un `BroadcastChannel('cartio-session')` manda `logout` y `login`: al recibir `logout`, la pestaña hace `clearSession()` y limpia su caché; al recibir `login`, intenta un refresh (Web Locks ya lo serializa). Sin `BroadcastChannel` (jsdom) no pasa nada más. Esto no toca la seguridad (el access token de otra pestaña igual vence a los 15 min, docs/sad.md), solo evita mostrar datos de una sesión cerrada.
12. **Mensaje único en el login.** `invalid_credentials` se muestra arriba del formulario ("El email o la contraseña no son correctos"), nunca en un campo, para no sugerir cuál falló. `rate_limited` usa su mensaje. Un email sin verificar entra igual (RN-22 le permite navegar); el aviso de verificar es de #72.
13. **Accesibilidad y gestores de contraseñas.** `autocomplete` `username`/`current-password`/`new-password`, `type="email"` con `inputMode`, inputs de 16 px, botón de mostrar contraseña con `aria-pressed`. Errores de campo con `Field`; el error del formulario en un `role="alert"` con el foco llevado a él; RHF lleva el foco al primer campo inválido. Las páginas con token llevan `robots: { index: false }`.
14. **Sin dependencias nuevas ni cambios en la API ni en `packages/shared`.** Si hiciera falta un esquema compartido nuevo, se frena y se pregunta.

## Diseño
```
apps/web/
├── app/
│   ├── providers.tsx                         # + <SessionProvider>
│   ├── page.tsx                              # + <UserNav> provisional (Ingresar / nombre + Cerrar sesión)
│   ├── ingresar/page.tsx                     # metadata + <Suspense><LoginForm/></Suspense>
│   ├── recuperar-contrasena/page.tsx         # metadata noindex + <PasswordRecovery/>
│   └── definir-contrasena/page.tsx           # metadata noindex + <OwnerWelcome/>
└── src/
    ├── lib/
    │   ├── routes.ts                         # routes.login, routes.home, ...webPaths; safeNextPath()
    │   └── auth/
    │       ├── session-hint.ts               # marca en localStorage (decisión 6)
    │       ├── session-channel.ts            # BroadcastChannel (decisión 11)
    │       ├── session-provider.tsx          # SessionProvider, useSession (decisión 7)
    │       ├── use-current-user.ts           # GET /me con TanStack Query
    │       └── use-fragment-token.ts         # decisión 3
    └── components/auth/
        ├── login-form.tsx
        ├── forgot-password-form.tsx
        ├── set-password-form.tsx             # compartido (decisión 4)
        ├── password-recovery.tsx             # elige formulario según haya token
        ├── owner-welcome.tsx
        ├── form-alert.tsx                    # error del formulario, role="alert" con foco
        ├── password-input.tsx                # Input + mostrar/ocultar
        ├── require-session.tsx               # decisión 8
        └── user-nav.tsx
```
Cada archivo con su `*.test.ts(x)` al lado, como el resto de la web.

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, y se detiene para revisión)

### Fase 1 — Sesión en la web
- `routes.ts` con `safeNextPath()` (decisiones 1 y 9), `session-hint.ts`, `session-channel.ts`, `session-provider.tsx`, `use-current-user.ts`, `require-session.tsx`.
- `app/providers.tsx` monta `SessionProvider` dentro del `QueryClientProvider` (necesita el cliente para limpiar la caché).
- **Tests:**
  - `safeNextPath`: tabla con `/perfil`, `/perfil?x=1#y` (vale), `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:…`, vacío (→ `/`);
  - arranque **sin marca**: no sale ningún pedido (MSW sin handler lo haría fallar) y queda `visitor`;
  - arranque **con marca** y refresh `200`: `checking` → `authenticated` (simula recargar: una instancia de `session` nueva sin token);
  - con marca y refresh `401`: `visitor` y la marca se borra;
  - en Strict Mode el refresh sale una sola vez;
  - `onSessionExpired` (un pedido con `auth: true` cuyo refresh da 401) deja `visitor` y borra la marca;
  - `logout`: `204` borra token, marca y caché y publica en el canal; con `503` problem+json no borra nada y devuelve el error;
  - recibir `logout` por el canal limpia la sesión de la pestaña;
  - `RequireSession`: con `checking` muestra el esqueleto con `aria-busy`; con `visitor` llama a `router.replace('/ingresar?next=%2Fperfil')`; con sesión muestra los hijos.

### Fase 2 — Login y logout
- `/ingresar` con `LoginForm` (decisiones 9, 12 y 13): resolver de Zod con `loginRequestSchema`, `useMutation` que llama a `login` del provider; al terminar, `router.replace(safeNextPath(next))`. Si ya hay sesión al entrar, redirige igual. Enlaces a "¿Olvidaste tu contraseña?" (`/recuperar-contrasena`) y "Crear cuenta" (la ruta de #72; si no existe al implementar, el enlace se agrega en #72).
- `UserNav` en el inicio provisional: sin sesión, "Ingresar"; con sesión, el nombre (de `useCurrentUser`) y "Cerrar sesión", que llama a `logout` y muestra el error si falla.
- **Tests (Testing Library + MSW con respuestas de los esquemas de `packages/shared`, más axe):**
  - login correcto: manda el email normalizado, guarda el token, la marca y redirige a `next`; con `next=//evil.com` va a `/`;
  - `401 invalid_credentials`: el mismo mensaje arriba del formulario, foco en la alerta, ningún campo marcado como inválido, sin refresh;
  - `429 rate_limited`: su mensaje;
  - validación local: email inválido y contraseña vacía anunciados en sus campos, sin pedido a la red, foco en el primero;
  - la sesión sobrevive a recargar: login, desmontar todo, instancia de sesión nueva con la marca → el refresh repone la sesión y `UserNav` muestra el nombre;
  - logout desde `UserNav` y su caso de error;
  - axe sin violaciones en `/ingresar` vacío y con errores.

### Fase 3 — Recuperación de contraseña
- `use-fragment-token.ts` (decisión 3), `set-password-form.tsx` (decisión 4), `forgot-password-form.tsx`, `password-recovery.tsx` y la página `/recuperar-contrasena` (decisión 2).
- Pedido del enlace: con `202` muestra siempre el mensaje neutro de la API ("Si el email corresponde a una cuenta, te vamos a enviar un enlace") y el aviso de revisar spam; `429` su mensaje.
- Contraseña nueva: `204` → decisión 5; `400 invalid_password_recovery` → mensaje y botón "Pedir otro enlace" que vuelve al estado sin token.
- **Tests:**
  - `useFragmentToken`: lee `#token=…`, borra el fragmento con `replaceState` y conserva path y query; token con forma inválida o ausente da `invalid`;
  - con token: contraseña de menos de 10 caracteres y confirmación distinta se anuncian sin ir a la red; envío correcto manda `{ token, newPassword }` sin la confirmación, limpia la sesión local y muestra el éxito con el botón "Ingresar";
  - enlace vencido (`400`) ofrece pedir otro;
  - sin token: el formulario de email; la respuesta es la misma para un `202` cualquiera (no hay forma de distinguir si el email existe);
  - axe en los tres estados (pedir enlace, contraseña nueva, éxito).

### Fase 4 — Bienvenida del dueño
- `owner-welcome.tsx` y la página `/definir-contrasena`: título "Definí tu contraseña", texto que menciona el panel del comercio, `SetPasswordForm` contra `POST /auth/verify-email`, mensaje propio para `invalid_email_verification` (decisión 4) y, si vence, la indicación de pedirle un enlace nuevo al administrador. La API no tiene reenvío de bienvenida, y "¿Olvidaste tu contraseña?" no sirve como reemplazo: la recuperación deja el email sin verificar (#38), así que el dueño entraría pero no podría operar. *(Cambiado después de la tercera evaluación: ver abajo.)*
- **Tests:** envío correcto contra `verify-email` y estado de éxito; `400` con el texto de bienvenida, no el de verificación; sin token; axe.

### Fase 5 — Documentación y cierre
- `apps/web/README.md`: sección "Sesión" (marca, `useSession`, `RequireSession`, `next`, el canal entre pestañas) y las rutas nuevas en el árbol.
- `docs/sad.md` › Sesiones: cómo la web recupera la sesión al cargar (marca + refresh) y cómo se entera otra pestaña del logout.
- `docs/plans/2026-11-30_project-foundation.md` › Fase 5: tildar login, recuperación y bienvenida.
- `CHANGELOG.md` › `[Sin publicar]`: las pantallas nuevas.
- Sin ADR nuevo: la marca y el canal implementan ADR 0004 y 0013. El 0013 recibe una "Aclaración (#73)", como la de #69, porque decía que el refresh al cargar lo pide el layout que exige sesión y ahora lo pide `SessionProvider`, solo si hubo un login.
- `/evaluate` antes del PR; commit, push y PR con permiso, `Closes #73` y `Refs: HU-23, RN-20, RN-22, RNF-08`.

## Verificación
- `npm test`, `npm run lint` y `npm run typecheck` en verde desde la raíz; `npm run build -w apps/web` compila.
- A mano con `npm run dev`, la API y Mailpit levantados y el seed cargado (con permiso):
  - ingresar, recargar y seguir con sesión; cerrar sesión en una pestaña y ver que la otra queda sin sesión;
  - pedir la recuperación, abrir el enlace de Mailpit, ver que el fragmento desaparece de la barra, definir la contraseña e ingresar con la nueva;
  - dar de alta un comercio como administrador, abrir el mail de bienvenida y definir la contraseña;
  - entrar a la web sin haber ingresado nunca y ver en la pestaña de red que no sale ningún `/auth/refresh`.

## Cambios durante la implementación
- **El arranque siempre empieza en `checking`**, también para quien nunca ingresó, y pasa a `visitor` apenas monta: el HTML del servidor no sabe de la marca y tiene que coincidir con la hidratación. Se ve un instante de esqueleto en `UserNav`.
- **`useFragmentToken` devuelve cuatro estados** (`reading`, `absent`, `invalid`, `valid`) en vez de juntar ausente con inválido: `/recuperar-contrasena` necesita distinguir "sin enlace" (pedir el email) de "enlace roto" (aviso). La bienvenida los trata igual. Se lee con `useSyncExternalStore`, porque `react-hooks/set-state-in-effect` (v7) marca el `setState` dentro del efecto.
- **`clearLocalSession()` en `useSession`** para la decisión 5: borra token, marca y caché y avisa a las otras pestañas sin llamar a la API. `logout()` lo usa después del `204`.
- **La confirmación de la contraseña** reusa `loginRequestSchema.shape.password` (un string no vacío) en el `extend`, para no importar `zod` en la web, que no lo tiene declarado.
- **Los formularios van sobre una `Card` blanca:** el azul de los enlaces sobre `cream` da 4,43:1 (docs/design.md); sobre `paper`, 6,1:1.
- **Archivos que no estaban en el diseño:** `src/components/auth/screen-heading.tsx` (título que recibe el foco cuando la pantalla cambia de estado sin navegar), `test/session.tsx` y `test/profile.ts` (helpers de los tests).
- **"Crear cuenta"** no está en el login: la ruta es de #72, que todavía no mergeó.
- **Un enlace ya usado** muestra el formulario al abrirlo y el aviso recién al enviarlo: la API no tiene cómo consultar un token sin consumirlo. Avisarlo antes necesitaría un endpoint nuevo, fuera de este ticket.

Después de `/evaluate`:
- **`safeNextPath` valida también el resultado:** `URL` resuelve los segmentos de punto, y `/.//evil.com` quedaba como `//evil.com`, que `router.replace` toma como otro sitio. Ahora se rechaza el path normalizado que no empiece con `/` o empiece con `//`, con esos casos en la tabla del test.
- **La caché se limpia también cuando la sesión vence y al ingresar**, para que los datos de otra cuenta o de una sesión vencida no se muestren en la nueva. Al recibir `login` de otra pestaña, la pestaña renueva el token (queda el de la cuenta que ingresó) y después descarta la caché, sin pasar por "sin sesión", para que `RequireSession` no la mande al login.
- **`test/setup.ts` falla ante cualquier pedido sin handler.** Con MSW 3, `onUnhandledFrame: 'error'` solo hace fallar el `fetch` como un error de red, y el código que atrapa errores (el arranque, el aviso entre pestañas) dejaba pasar el test. Ahora se anotan con el evento `request:unhandled` y se falla en `afterEach`. Los tests de "no sale ningún pedido" además usan un handler espía.
- **`AccountNav` pasó a `UserNav`:** GLOSSARY.md marca "account" como término a evitar para **Usuario**. Los textos de la interfaz siguen diciendo "cuenta".
- **Tests sin archivo propio:** `forgot-password-form`, `set-password-form`, `form-alert`, `password-input` y `screen-heading` se prueban por las pantallas que los usan.

Después de la segunda evaluación:
- **El estado sin sesión se llama `'visitor'`** (antes `'anonymous'`): GLOSSARY.md llama **Visitante** a quien usa Cartio sin iniciar sesión y marca "anónimo" como término a evitar. Los textos nuevos dejan de decir "cuenta" (también a evitar, para **Usuario**): el acceso del inicio dice "Sesión iniciada" y la recuperación pide "el email con el que te registraste".
- **El login va con el candado de Web Locks del refresh** (`refreshLockName`, ahora exportado por `src/lib/api/session.ts`), para que un login y la rotación de otra pestaña no se crucen y quede la cookie de otro Usuario.
- **La caché se descarta cuando el token pasa a ser de otro Usuario**, comparando el `sub` del JWT (`src/lib/auth/token-subject.ts`, sin verificar la firma: solo decide qué datos mostrar). Se hace en la suscripción a la sesión, antes del próximo render, así que reemplaza al `queryClient.clear()` que venía después del refresh de un `login` remoto. Un refresh del mismo Usuario conserva la caché.
- **`SetPasswordForm` recibe el endpoint con su esquema:** `passwordRecoveryEndpoint` (`resetPasswordRequestSchema`) y `ownerWelcomeEndpoint` (`verifyEmailRequestSchema`), para que la bienvenida no dependa de que los dos esquemas sean el mismo.
- **Sin props de más:** `FormAlert` perdió `message` y `className`, y `ScreenHeading`, `className`.
- **Tests:** `userEvent` sin esperas entre teclas (con la máquina cargada, los formularios rozaban los 5 s); `flushSession()` para que los tests sincrónicos no dejen el arranque del provider fuera de `act`; `fakeAccessToken(sub)` para probar el cambio de Usuario; el error de `setup.ts` nombra el test donde salió el pedido.

Después de la tercera evaluación:
- **Bienvenida vencida:** ya no deriva al administrador, porque la API no tiene cómo reenviar la bienvenida. Guía a "Recuperar mi contraseña" y avisa que, después de ingresar, hay que pedir el reenvío de la verificación del email para operar el comercio: es el camino que `docs/roles.md` le da al Dueño (RN-22, `POST /auth/resend-verification`). La pantalla de ese reenvío y `/verificar-email` llegan con #72.
- **`tokenSubject` falla cerrado:** si el `sub` de cualquiera de los dos tokens no se puede leer, la caché se descarta. Un test pasa por los caracteres `-` y `_` de base64url (sin la conversión, falla) y otro usa las claims reales de la API.
- **Los tests de pantalla tienen 15 s:** escriben varios campos y corren axe; con la máquina cargada, 5 s no alcanzaban.

## Relación con #72 y #74
- **#72** (registro y verificación) arma `/verificar-email`, que usa el mismo endpoint y cuerpo que la bienvenida. Antes de empezar, revisar si #72 ya mergeó: si dejó un lector del fragmento o un formulario de contraseña nueva, se reutilizan en vez de crear `useFragmentToken` y `SetPasswordForm`; si no, los crea este ticket y #72 los reutiliza. El enlace "Crear cuenta" del login apunta a la ruta de registro de #72; si todavía no existe, lo agrega #72.
- **#74** (perfil y baja) va a usar `RequireSession`, `useCurrentUser` y `logout` de este ticket.

## Archivos
- **Nuevos:** las tres páginas de `app/`, `src/lib/routes.ts`, `src/lib/auth/*` (con `token-subject.ts`), `src/components/auth/*` (con `screen-heading.tsx` y `user-nav.tsx`), con sus tests; `test/session.tsx` y `test/profile.ts`; este plan.
- **Se modifican:** `app/providers.tsx`, `app/page.tsx`, `app/page.test.tsx`, `src/lib/api/session.ts` (exporta `refreshLockName`), `test/setup.ts`, `apps/web/README.md`, `docs/sad.md`, `docs/adr/0013-nextjs-frontend.md`, `CHANGELOG.md`, `docs/plans/2026-11-30_project-foundation.md`.

## Riesgos
- **`useSearchParams` y el prerender:** sin `<Suspense>` el build falla; el layout ya renderiza por pedido (`connection()`), pero se envuelve igual.
- **`replaceState` y el router de Next:** si borrar el fragmento con `history.replaceState` desincroniza el router, se usa `router.replace(pathname + search, { scroll: false })`.
- **La marca de sesión en `localStorage`** puede no estar disponible (modo privado de algunos navegadores): se envuelve en `try/catch` y, sin ella, la sesión no se recupera al recargar; se documenta.
- **Bienvenida vencida sin reenvío:** la API no reenvía la bienvenida. El camino es recuperar la contraseña, ingresar y pedir el reenvío de la verificación (RN-22, docs/roles.md); la pantalla de ese reenvío y `/verificar-email` llegan con #72, así que hasta entonces el dueño puede ingresar pero no verificar el email desde la web.
