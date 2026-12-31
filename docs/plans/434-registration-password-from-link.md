# 434 — Registro con la contraseña elegida desde el enlace

- **Issue:** `#434` (Spec 20, `#432`) · Plan general: `docs/plans/2026-12-30_account-and-mail-flows.md`
- **Rama:** `feat/434-registro-con-contrasena-desde-enlace`
- **Bloqueado por:** `#433`, que trae el diseño de los mails y `PRIORITY_KINDS`.
- **Alcance:** `packages/shared` (`auth.ts`), `apps/api/src/modules/auth/`, `apps/web` (registro, verificación, aviso de verificación y Server Action de contraseña) y documentación. **Sin migración:** `users.password_hash` sigue `NOT NULL` y la cuenta pendiente guarda el hash de un secreto aleatorio.
- **Reglas:** RN-22, HU-01, HU-23, RNF-08 y RNF-09.

## Objetivo

Que la persona escriba su contraseña una sola vez. El registro pide nombre, email y términos. La contraseña se elige en el enlace de bienvenida, y ese paso verifica el email y deja la sesión iniciada. Se mantiene la protección contra el secuestro de cuenta antes del registro: solo quien recibe el mail define la contraseña.

## Decisión de implementación: inicio de sesión después de elegir la contraseña

Hoy "definir contraseña" es un Server Action (`setPassword`, #310 y ADR 0014) que llama a la API desde el servidor de Next. Si la API abriera la sesión ahí, la cookie de refresh y el access token quedarían en el servidor de Next y no en el navegador. Eso contradice el ADR 0004, porque la sesión vive solo en el navegador.

- **Elegida:** `POST /auth/verify-email` responde `200 { email }`. El Server Action le devuelve el email al formulario, y el formulario llama a `session.login({ email, password })` desde el navegador, con la contraseña que React Hook Form todavía tiene en memoria. La sesión se crea por el camino normal: cookie de refresh, cookie indicadora, `BroadcastChannel` y límites de login. Devolver el email no filtra nada, porque solo lo obtiene quien tiene el token del mail.
- **Descartada:** que el Server Action reenvíe los `Set-Cookie` de la sesión al navegador. Cambia el ADR 0014 y crea sesiones fuera del cliente.

El plan general (D2) se ajusta con esta forma.

## Cambios

### `packages/shared/src/auth.ts`

- `registerRequestSchema`: queda `{ name, email, termsAccepted }`, **sin** `password`.
- `resendVerificationRequestSchema`: `z.strictObject({ email: emailSchema })`. Hoy es un objeto vacío que pide sesión.
- `verifyEmailResponseSchema` (nuevo): `z.strictObject({ email: emailSchema })`.
- `resetPasswordRequestSchema` deja de ser un alias de `verifyEmailRequestSchema` y se declara aparte, con la misma forma. Así un cambio futuro en uno no arrastra al otro.
- Tests de los esquemas (`auth.test.ts`): rechaza `password` en el registro (`strictObject`) y exige `email` en el reenvío.

### API (`apps/api/src/modules/auth/`)

- **`auth.service.ts › register({ name, email })`:**
  - genera `createOpaqueAuthToken()` como secreto descartable y lo hashea con `hashPassword`. El trabajo de Argon2id se mantiene antes de saber si el email existe, igual que ahora (HU-01);
  - después de `insertCustomer`:
    - **inserta:** crea el enlace y devuelve `email_verification`;
    - **conflicto con una cuenta pendiente** (`emailVerifiedAt` nulo y sin baja): consume el cupo de reenvío por email. Si queda cupo, crea un enlace nuevo y devuelve `email_verification`; si no, devuelve `null`, sin mail;
    - **conflicto con una cuenta activa:** devuelve `registration_attempt`, como hoy;
  - la respuesta HTTP es siempre `202` con el mismo cuerpo.
  - **Repositorio:** `findRegisteredName(email)` pasa a `findRegisteredAccount(email)` y devuelve `{ id, name, verified }`.
- **`auth.service.ts › resendVerification(email, consumeQuota)`:** busca una cuenta pendiente y activa por email con bloqueo. Si existe, consume el cupo y crea el enlace. Si no existe, devuelve `null` **sin** revelarlo; la respuesta es la misma. Reemplaza la versión por `userId`.
- **`auth.service.ts › verifyEmail`:** sin cambios en la transacción: consume, verifica, guarda el hash, anula las recuperaciones y revoca las sesiones. Devuelve además el `email` del usuario.
- **`auth.service.ts › resetPassword`:** en la misma transacción, si la cuenta está pendiente, marca `emailVerifiedAt = changedAt` (D5). Agrega `tx.verifyIfUnverified(userId, changedAt)` al repositorio.
- **`auth.controller.ts`:**
  - `verifyEmail` responde `200` con `verifyEmailResponseSchema` en lugar de `204`. Sigue limpiando las cookies del navegador.
  - `resendVerification(input)` deja de pedir `userId`.
- **`auth.routes.ts`:**
  - `POST /auth/resend-verification` sin `authenticate`. Valida `{ email }` con los límites que ya existen (`resend:ip` 10 por hora, `resend:email` 3 por hora, `auth-rate-limits.ts`);
  - el registro con conflicto pendiente usa el mismo `resend:email`.
- **OpenAPI:** se actualiza solo, desde los esquemas Zod. Se revisa en `/api/docs`.

### Web (`apps/web`)

- **`register-form.tsx` y `register-screen.tsx`:**
  - quitan el campo "Contraseña";
  - el éxito muestra "Revisá tu email" con:
    - "Te mandamos un enlace a **{email}** para crear tu contraseña. Vence en 24 horas.";
    - el botón "Reenviar el enlace", con `useResendVerification` adaptado a `{ email }`, 60 s de espera visible y el mensaje del `429`;
    - el enlace "¿Te equivocaste de email? Volver", que vuelve al formulario con los datos.
- **`email-verification.tsx` (`/verificar-email`):**
  - título "Creá tu contraseña" y bajada "Es la que vas a usar para ingresar a Cartio";
  - campos "Contraseña" y "Repetí la contraseña". La confirmación se mantiene (plan #73, decisión 4);
  - botón "Crear mi cuenta";
  - al terminar, `session.login(...)` y redirección a `/` con el aviso "Tu cuenta está lista";
  - con el enlace inválido o vencido: "Este enlace venció o ya se usó", con un campo de email y "Mandar un enlace nuevo" (reenvío público).
- **`password-actions.ts › setPassword`:** para `email_verification`, parsea `200 { email }` y lo devuelve en el estado (`SetPasswordState`) para que el formulario inicie la sesión. Para `password_recovery` sigue con `204`.
- **`set-password-form.tsx`:** recibe un `onSuccess(email, password)` opcional. Lo usa `email-verification.tsx`; la recuperación y la bienvenida del dueño siguen como están.
- **`email-verification-notice.tsx`** (banner de cuentas sin verificar que ya existen): reenvía con el email de la sesión (`useCurrentUser`).
- **`owner-welcome.tsx`** (`/definir-contrasena`): sin cambios funcionales.

### Mails (`apps/api/src/lib/mail/templates.ts`)

`email_verification` pasa a:
- **asunto:** "Te damos la bienvenida a Cartio: creá tu contraseña";
- **título:** "Te damos la bienvenida a Cartio";
- **botón:** "Crear mi contraseña";
- **texto de vista previa:** "Creá tu contraseña para empezar a sumar sellos.";
- vence en 24 h.

## Tests

- **API, unitarios** (`auth.service.test.ts`):
  - `rn22 el registro crea la cuenta pendiente sin contraseña conocida y manda la bienvenida`
  - `rn22 registrarse con un email pendiente reenvía el enlace dentro del cupo`
  - `rn22 registrarse con un email pendiente sin cupo no manda mail y responde igual`
  - `hu01 registrarse con un email activo manda el aviso de intento`
  - `rn22 verificar devuelve el email y deja la cuenta verificada con el hash nuevo`
  - `rn22 el reenvío público no revela si el email existe`
  - `rn22 recuperar la contraseña de una cuenta pendiente también la verifica`
- **API, integración** (rutas de `auth` con Testcontainers):
  - el registro responde `202` y mismo cuerpo en los tres casos;
  - `verify-email` responde `200 { email }`;
  - `resend-verification` funciona sin sesión y responde `429` en el cuarto intento por hora;
  - una cuenta con contraseña creada antes del cambio entra y verifica con el flujo nuevo.
- **Web** (Vitest y Testing Library):
  - el registro no tiene campo de contraseña y envía `{ name, email, termsAccepted }`;
  - "Revisá tu email" reenvía y muestra la espera;
  - la verificación inicia sesión con el email devuelto y redirige;
  - con el enlace vencido se ofrece pedir uno nuevo;
  - `password-actions.test.ts` cubre el `200 { email }`.

## Documentación

- **`docs/business_rules.md` (RN-22):**
  - registro sin contraseña y contraseña elegida desde el enlace, que verifica e inicia sesión;
  - reenvío público por email;
  - registro de nuevo con una cuenta pendiente;
  - recuperación que verifica;
  - cuentas que ya existen.
- **`docs/prd.md`:** criterios de HU-01 y HU-23.
- **`docs/roles.md`:** "Reenviar el enlace de verificación" pasa a la columna del visitante.
- **`docs/sad.md`:** endpoints de registro, verificación y reenvío.
- **`docs/screens.md`:** registro, "Revisá tu email", "Creá tu contraseña" y el enlace vencido. Se actualiza la fila 6 de decisiones ("La cuenta recién creada no lleva 'Reenviar el enlace'…" y "no se ingresa solo").
- **`GLOSSARY.md`:** "Cuenta pendiente" (`pending account`), si el código la nombra.
- **`CHANGELOG.md`.**

## Verificación acotada

- `npm run lint:changed`
- `npm run typecheck -w @cartio/shared`, `-w apps/api` y `-w apps/web`
- `npm run build -w @cartio/shared`
- `node --test` sobre `packages/shared/src/auth.test.ts`
- `npx vitest run --project unit src/modules/auth/` y `--project integration` de los tests de rutas de `auth`, en `apps/api`
- `npm run test:web:changed`
- Prueba manual con Mailpit: registrarse, abrir el enlace, crear la contraseña y quedar con la sesión iniciada; reenviar; abrir un enlace vencido.

## Implementación (alineada con el código)
- **Registro:** `POST /auth/register` ya no recibe contraseña. La cuenta nace con el hash de un secreto aleatorio (`createOpaqueAuthToken()`). Si el email es de una cuenta sin verificar, reenvía el enlace dentro del cupo por email con `tryConsumeResendEmail`, que no lanza el 429 (HU-01). Si es de una cuenta activa, manda `registration_attempt`.
- **Reenvío:** `POST /auth/resend-verification` es público, recibe `{ email }`, gasta el cupo (3 por hora por email, 10 por IP) antes de consultar la cuenta y responde siempre el mismo `202`.
- **Verificación:** `POST /auth/verify-email` responde `200 { email }`; la web inicia sesión con ese email y la contraseña elegida (`session.login`).
- **Recuperación:** `resetPassword` también verifica una cuenta sin verificar (`verifyIfUnverified`).
- **Mail:** el asunto de `email_verification` pasa a "Te damos la bienvenida a Cartio: creá tu contraseña" y el botón, a "Crear mi contraseña".
- **Web:** el formulario de registro sin contraseña, "Revisá tu email" con reenvío y "Volver", `/verificar-email` como "Creá tu contraseña" y el enlace vencido con un campo de email.

## Ajustes después de `/evaluate`
- **Cupo por email en todo registro:** la ruta gasta el cupo de reenvío por email (`tryConsumeResendEmail`) en cada registro, exista o no la cuenta, y le pasa `resendAllowed` al servicio. Así un 429 posterior en `resend-verification` no revela si el email estaba pendiente (HU-01, RNF-08).
- **Pantalla final:** en lugar de redirigir a `/`, `/verificar-email` muestra "Tu cuenta está lista" con "Ir a los comercios" (o "Ingresar" si falló el login).
- **`verifyEmail`:** deja de estar "sin cambios": responde `200 {email}`.
- **Glosario:** no se agrega "Cuenta pendiente": el glosario marca "cuenta" como término a evitar para **Usuario**. El código usa `unverified`.
- **Tests agregados:** token anterior que deja de servir tras el reset, cuenta dada de baja, cuenta con contraseña anterior que verifica, verificar y reenviar a la vez, y registros simultáneos con tope de mails.
- **Aceptado como riesgo:** la diferencia de milisegundos del reenvío entre cuenta pendiente y sin cuenta, y que cualquiera pueda agotar el cupo de reenvío de un email ajeno (igual que `forgot-password`).
