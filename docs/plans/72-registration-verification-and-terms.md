# Plan: registro, verificación y términos

Fecha: 2026-12-08 · Issue: #72 (spec #21, ticket 8.4) · Rama: `feat/72-registro-verificacion-y-terminos` · Estado: Implementado y evaluado; PR abierto como borrador, falta la verificación manual con Mailpit

## Contexto
Los bloqueos están resueltos: #70 dejó los componentes del sistema de diseño (`Button`, `Field`, `Input`, `Card`, `Badge`, `Dialog`, `Skeleton`) y la configuración de axe; #71, el cliente HTTP (`apiClient`, `session`, `ApiError`, `errorMessage`). Además ya mergeó #73, que dejó todo lo que este ticket reutiliza:
- `SessionProvider`, `useSession()` (con `clearLocalSession()`), `useSessionApiClient()` y `useCurrentUser()` (`GET /me`, con `emailVerified`);
- `useFragmentToken()` (lee `#token=`, lo valida con `opaqueAuthTokenSchema` y lo borra de la URL; estados `reading`, `absent`, `invalid`, `valid`);
- `SetPasswordForm` con sus endpoints (`passwordRecoveryEndpoint`, `ownerWelcomeEndpoint`), `PasswordInput`, `FormAlert`, `ScreenHeading`;
- `src/lib/routes.ts` (`routes`, `loginPath`, `safeNextPath`), `UserNav` en el inicio provisorio, y los helpers de test `test/session.tsx` y `test/profile.ts`.

Lo que ya existe en la API (#35, #37) y este ticket consume:
- **Registro:** `POST /auth/register` con `registerRequestSchema` (`name`, `email`, `password` de 10 o más, `termsAccepted: true`) → `202` con `registerResponseSchema` ("Revisá tu email para continuar"), **exista o no el email** (HU-01: la dueña del email recibe un aviso). La API guarda `terms_accepted_at`. Cupo: 5 por hora por IP → `429 rate_limited`. No inicia sesión.
- **Verificación:** `POST /auth/verify-email` (`token`, `newPassword`) → `204` o `400 invalid_email_verification`. Por RN-22 y HU-01, **al verificar la persona elige su contraseña**: se consume el enlace, se verifica el email del Usuario, se guarda el hash nuevo y se cierran todas las sesiones. Es el mismo endpoint y cuerpo que la bienvenida del dueño. El enlace vence a las 24 h.
- **Reenvío:** `POST /auth/resend-verification` con sesión (`requireRole('customer')`), cuerpo vacío → `202` con el mismo mensaje del registro. Cupos: 3 por hora por email (RN-22) y 10 por IP (docs/sad.md) → `429`.
- **Enlace del mail:** `webPaths.verifyEmail` (`/verificar-email#token=…`).
- **RN-22:** sin verificar, el Usuario puede navegar, editar su perfil, marcar Favoritos y darse de baja, pero no sumar sellos, canjear, reseñar, denunciar ni usar el asistente. Puede ingresar.
- **RNF-09** (docs/prd.md): la política informa, según la Ley 25.326, qué datos se tratan y para qué; destinatarios y transferencia internacional (Supabase, Render, Vercel, Groq, Mailjet); cómo pedir acceso, rectificación y supresión; que la AAIP es la autoridad de control; que la ubicación no se guarda ni viaja en las URL; que las consultas al asistente se borran a los 30 días; y que la baja anonimiza y deja elegir qué pasa con las reseñas (RN-23).

Queda **fuera:** perfil y baja (#74); el inicio real y la navegación (#75 y siguientes); cambios en la API o en `packages/shared`.

## Decisiones (para objetar al revisar)
1. **Rutas nuevas en `routes.ts`:** `routes.register = '/registrarse'` y `routes.terms = '/terminos-y-privacidad'`. `/verificar-email` ya está por `webPaths`. Alternativas descartadas: `/crear-cuenta` (GLOSSARY.md marca "cuenta" como término a evitar para Usuario) y dos páginas separadas para términos y privacidad (RNF-09 las trata juntas y el registro acepta las dos en una casilla).
2. **Formulario de registro con `registerRequestSchema` tal cual**, por `zodResolver`, con mensajes en español puestos por el formulario (como el login). Campos: nombre (`autocomplete="name"`), email (`type="email"`, `autocomplete="email"`), contraseña (`PasswordInput`, `autocomplete="new-password"`, con la descripción "Al menos 10 caracteres") y la casilla de términos. **Sin campo de confirmación:** la contraseña se vuelve a elegir al verificar (RN-22), y el botón de mostrar contraseña cubre el error de tipeo.
3. **La casilla de términos es un `<input type="checkbox">` nativo** registrado con RHF, dentro de un `<label>` que llega a 44 px de alto, con el texto "Acepto los [términos y la política de privacidad]", con el enlace a `/terminos-y-privacidad` (decisión 4). Se estiliza con `accent-color` y el foco del sistema de diseño. Si falta, el error "Tenés que aceptar los términos para registrarte" se anuncia con `Field`. Alternativa descartada: el `Checkbox` de shadcn sobre `radix-ui` (ya instalado), porque es un `button role="checkbox"` que con RHF necesita `Controller` y no aporta nada a una sola casilla. Si en specs siguientes hacen falta más casillas, se agrega ahí.
4. **El enlace a términos no hace perder lo escrito:** se abre en una pestaña nueva (`target="_blank"` con `rel="noopener"` y el aviso "(se abre en otra pestaña)" para lectores de pantalla). Es más simple que guardar el borrador, y la contraseña no se persiste en ningún lado.
5. **Después del `202`, la pantalla cambia de estado sin navegar** (como la recuperación de #73): título "Revisá tu email" con foco (`ScreenHeading focusOnMount`), el email al que se mandó, el **aviso de spam** ("Si no lo ves en unos minutos, revisá la carpeta de spam o correo no deseado") y que el enlace vence a las 24 h. Botones: "Ingresar" (a `/ingresar`; RN-22 permite ingresar sin verificar) y "Usar otro email" (vuelve al formulario vacío). El mensaje es el mismo para un email nuevo o ya registrado: la web no puede distinguirlos y no lo intenta.
6. **No hay reenvío sin sesión.** La API solo reenvía con sesión. La pantalla de "Revisá tu email" dice que, si el enlace no llega o vence, puede ingresar y pedir otro desde el aviso de verificación (decisión 8). No se agrega un endpoint público.
7. **`/verificar-email` reusa `SetPasswordForm`** con un endpoint nuevo `emailVerificationEndpoint` (mismo `path`, `request` y `invalidLinkCode` que `ownerWelcomeEndpoint`, pero con nombre propio para que la bienvenida y la verificación puedan divergir). Textos: "Verificá tu email" y "Elegí tu contraseña para terminar. Puede ser la misma que usaste al registrarte." Estados, igual que la bienvenida:
   - `reading` → esqueleto con `aria-busy`;
   - `valid` → formulario; `204` → "Listo, tu email está verificado" y botón "Ingresar" (la API cerró todas las sesiones y `SetPasswordForm` ya limpia la local, decisión 5 de #73);
   - `absent`, `invalid` o `400 invalid_email_verification` → "El enlace de verificación no es válido o venció", con la explicación (un solo uso, 24 h) y el camino: ingresar y pedir otro desde el aviso. Botón "Ingresar".
8. **Aviso de "verificá tu email" (`EmailVerificationNotice`):** un componente que se muestra cuando hay sesión, `useCurrentUser().data.emailVerified === false` y el rol global es `customer`, el único al que la API le reenvía (docs/roles.md; dueños y empleados también lo tienen). Va debajo de `UserNav` (el único lugar con sesión hasta #75), en una `Card` con una región `role="status"` para la confirmación, el texto "Verificá tu email para sumar sellos, canjear, dejar reseñas y usar el asistente" y el botón "Reenviar el enlace" → `POST /auth/resend-verification` con `auth: true`. Con `202`, confirma "Te mandamos un enlace nuevo a {email}. Revisá también el spam." y deshabilita el botón por 60 s (el cupo real es de la API: 3 por hora). `429` usa su mensaje con `FormAlert`. El componente queda exportado para que la navegación de specs siguientes lo mueva.
9. **Con sesión, `/registrarse` redirige al inicio** con `router.replace` (como `/ingresar`), para no crear un segundo Usuario desde una sesión abierta.
10. **Enlace al registro en el login.** #73 lo dejó pendiente: se agrega en `LoginForm` el enlace "¿No tenés usuario? Registrate" a `/registrarse`. Y en `/registrarse`, "¿Ya te registraste? Ingresá".
11. **La página de términos es un Server Component estático**, sin datos de la API, indexable, con `metadata` propia, encabezados por sección (`h2`) y un índice con anclas. Contenido según RNF-09, escrito en español rioplatense (ver Fase 3). Tiene fecha de "Última actualización" visible. Es la única pantalla que pasa el ancho de 480 px: usa `max-w-180` (720 px), un largo de línea cómodo para leer un texto largo, y en el celular ocupa el ancho como las demás. La excepción quedó escrita en docs/design.md › Espaciado y layout. Se enlaza desde el registro y desde el pie del inicio provisorio.
12. **Sin dependencias nuevas ni cambios en la API ni en `packages/shared`.** Los mensajes de los errores siguen saliendo del `code` (`errorMessage`); no hay códigos nuevos.

## Diseño
```
apps/web/
├── app/
│   ├── page.tsx                              # + pie con enlace a términos
│   ├── registrarse/page.tsx                  # metadata + <RegisterScreen/>
│   ├── verificar-email/page.tsx              # metadata noindex + <EmailVerification/>
│   └── terminos-y-privacidad/page.tsx        # Server Component estático (decisión 11)
└── src/
    ├── lib/routes.ts                         # + register, terms
    └── components/auth/
        ├── register-form.tsx                 # decisiones 2 a 4
        ├── register-screen.tsx               # formulario ↔ "Revisá tu email" (decisiones 5, 6 y 9)
        ├── email-verification.tsx            # decisión 7
        ├── email-verification-notice.tsx     # decisión 8
        ├── set-password-form.tsx             # + emailVerificationEndpoint
        ├── login-form.tsx                    # + enlace a /registrarse (decisión 10)
        └── user-nav.tsx                      # + <EmailVerificationNotice/>
```
Cada componente nuevo con su `*.test.tsx` al lado.

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, y se detiene para revisión)

### Fase 1 — Registro
- `routes.ts` con `register` y `terms`; `register-form.tsx`, `register-screen.tsx` y la página `/registrarse` (decisiones 1 a 6, 9 y 10). La página de términos todavía no existe: el enlace apunta a la ruta y la página llega en la Fase 3.
- Enlaces cruzados entre `/ingresar` y `/registrarse`.
- **Tests (Testing Library + MSW con respuestas de `packages/shared`, y axe):**
  - envío correcto: manda `{ name, email normalizado, password, termsAccepted: true }`, el foco va al título "Revisá tu email", se ve el email, el aviso de spam y los botones "Ingresar" y "Usar otro email";
  - sin aceptar los términos: error anunciado en la casilla y ningún pedido a la red;
  - nombre vacío, email inválido y contraseña de menos de 10 caracteres: errores en sus campos, foco en el primero, sin pedido;
  - `429 rate_limited`: su mensaje en `FormAlert` con foco;
  - "Usar otro email" vuelve al formulario vacío;
  - con sesión abierta, redirige al inicio;
  - el enlace de términos abre en otra pestaña y lo anuncia;
  - el login tiene el enlace a `/registrarse`;
  - axe sin violaciones en el formulario vacío, con errores y en "Revisá tu email".

### Fase 2 — Verificación y reenvío
- `emailVerificationEndpoint` en `set-password-form.tsx`, `email-verification.tsx` y la página `/verificar-email` con `robots: { index: false }` (decisión 7).
- `email-verification-notice.tsx` y su lugar en `UserNav` (decisión 8).
- **Tests:**
  - con token válido: contraseña corta y confirmación distinta se anuncian sin red; envío correcto manda `{ token, newPassword }` a `/auth/verify-email`, limpia la sesión local y muestra el éxito con "Ingresar";
  - `400 invalid_email_verification`: el aviso de enlace vencido con el camino para pedir otro;
  - sin token y con token mal formado: el mismo aviso, sin pedido a la red;
  - el aviso de `UserNav` aparece con `emailVerified: false` y no aparece con `true` ni sin sesión;
  - "Reenviar el enlace": `202` muestra la confirmación y deshabilita el botón; `429` muestra su mensaje; el pedido lleva el access token;
  - axe en los estados de `/verificar-email` y en el inicio con el aviso.

### Fase 3 — Términos y privacidad
- La página `/terminos-y-privacidad` (decisión 11) con estas secciones:
  1. **Quién es responsable** de los datos y cómo contactarlo (el email sigue en Preguntas abiertas).
  2. **Qué datos tratamos y para qué:** nombre, email y contraseña (guardada como hash) para el Usuario y la sesión; foto de perfil opcional; visitas y Sellos para el programa de fidelidad; Canjes; Reseñas y sus fotos, publicadas con el nombre; Favoritos; consultas al asistente, que **se borran a los 30 días**. La ubicación se usa solo para ordenar por cercanía y para validar la visita al escanear el QR del Comercio: **no se guarda ni viaja en las URL**.
  3. **Cookies y almacenamiento:** la cookie de sesión `HttpOnly` y la marca de sesión de `localStorage` (sin secretos, plan #73); sin cookies de publicidad ni de seguimiento.
  4. **Con quién los compartimos y dónde se guardan:** Supabase (base y fotos), Render (API), Vercel (web), Groq (consultas al asistente) y Mailjet (mails del Usuario), con la aclaración de que hay **transferencia internacional** fuera de Argentina.
  5. **Tus derechos:** acceso, rectificación y supresión (Ley 25.326, arts. 14 a 16), cómo pedirlos y en qué plazo; la AAIP como autoridad de control, con su sitio.
  6. **Baja:** desde el perfil, con la contraseña; es irreversible, anonimiza nombre y email, se pierden los Sellos, se borran Favoritos y consultas, se cancelan los Canjes pendientes y el empleado pierde sus membresías; se conservan las visitas y los Canjes, anonimizados; deja elegir si las Reseñas se conservan como "Usuario dado de baja" o se borran, y un dueño no puede darse de baja hasta que transfieran su Comercio (RN-23).
  7. **Términos de uso:** reseñas solo de visitas registradas y no anuladas, por cualquiera de los dos caminos de RN-01 (RN-10), denuncias de clientes, empleados y dueños verificados (RN-16), contenido que se puede ocultar por denuncias, y que Cartio es un proyecto de curso sin garantía de servicio.
- Enlace a la página desde el pie del inicio provisorio.
- **Tests:** renderiza los encabezados de las siete secciones y nombra a los cinco proveedores y a la AAIP (el test protege que no se pierda lo que exige RNF-09); axe sin violaciones.

### Fase 4 — Documentación y cierre
- `apps/web/README.md`: las rutas nuevas en el árbol y el aviso de verificación.
- `docs/plans/2026-11-30_project-foundation.md` › Fase 5: tildar registro, verificación y términos.
- `CHANGELOG.md` › `[Sin publicar]`: las pantallas nuevas.
- `docs/design.md`: la excepción de 720 px para los textos largos (decisión 11) y la casilla nativa en "Campo de formulario" (decisión 3).
- Sin ADR nuevo.
- `/evaluate` antes del PR; commit, push y PR con permiso, `Closes #72` y `Refs: HU-01, RN-22, RNF-09`.

## Verificación
- `npm test`, `npm run lint` y `npm run typecheck` en verde desde la raíz; `npm run build -w apps/web` compila.
- A mano con `npm run dev`, la API y Mailpit levantados:
  - registrarse, ver "Revisá tu email", abrir el enlace en Mailpit, ver que el fragmento desaparece de la barra, elegir la contraseña e ingresar con ella;
  - registrarse de nuevo con el mismo email: el mismo mensaje en la web y el mail de aviso en Mailpit;
  - ingresar sin verificar, ver el aviso en el inicio, reenviar el enlace y verlo en Mailpit;
  - abrir un enlace ya usado y ver el aviso de enlace vencido;
  - recorrer `/registrarse` y `/verificar-email` con el teclado y a 320 px de ancho.

## Preguntas abiertas
- **Email de contacto para los derechos (secciones 1 y 5 de términos).** El responsable es "Equipo Cartio" (como en docs/prd.md), pero el email del equipo todavía no está. Para no frenar el ticket, `privacyContactEmail` en `src/lib/contact.ts` vale `correo-temporal@example.com`: `example.com` está reservado y no entrega mails, así que ningún pedido de datos llega a un tercero (por eso no se usa un dominio que no es del proyecto, como `cartio.com`). **Hay que reemplazarlo por el email real del equipo antes de publicar**; es una línea, y el test de términos usa la constante.

## Preguntas resueltas
- **Rama:** se renombró a `feat/72-registro-verificacion-y-terminos` antes de implementar (ADR 0010).
- **Página 404 (fuera del ticket, pedida durante la implementación):** la de Next estaba en inglés y la CSP bloqueaba sus estilos en línea. Va en `app/not-found.tsx`, en un commit `fix(web)` aparte.

## Riesgos
- **Elegir la contraseña dos veces** (al registrarse y al verificar) puede confundir. Es el contrato de RN-22 y HU-01; el texto de `/verificar-email` aclara que puede ser la misma. Cambiarlo es una decisión de producto fuera de este ticket.
- **El reenvío no revisa si el email ya está verificado** (la API manda un enlace igual, que después falla). La web solo ofrece el botón con `emailVerified: false`; si otra pestaña verificó, la sesión de esta ya no sirve (RN-22 rechaza los tokens previos) y el `401` la cierra.
- **Mails en spam** (Mailjet sin dominio propio, docs/stack.md): por eso el aviso está en "Revisá tu email" y en la confirmación del reenvío.
- **El texto legal** lo escribe el equipo para un proyecto de curso; no es asesoramiento legal. La página lo dice en la sección 7.

## Archivos
- **Nuevos:** `app/registrarse/page.tsx`, `app/verificar-email/page.tsx`, `app/terminos-y-privacidad/page.tsx` (con su test), `app/not-found.tsx` (con su test), `src/lib/contact.ts`, `src/components/auth/register-form.tsx`, `register-screen.tsx`, `email-verification.tsx` y `email-verification-notice.tsx`, con sus tests (los del registro y la verificación prueban también las páginas; el del aviso lo prueba en el inicio); este plan.
- **Se modifican:** `src/lib/routes.ts` (y su test), `src/components/auth/set-password-form.tsx`, `login-form.tsx` (y su test), `user-nav.tsx`, `owner-welcome.tsx` (un comentario), `app/page.tsx` (y su test), `apps/web/README.md`, `CHANGELOG.md`, `docs/design.md`, `docs/plans/2026-11-30_project-foundation.md`.
