# 435 — Cambiar la contraseña desde el perfil

- **Issue:** `#435` (Spec 20, `#432`) · Plan general: `docs/plans/2026-12-30_account-and-mail-flows.md`
- **Rama:** `feat/435-cambiar-contrasena-desde-perfil`
- **Bloqueado por:** `#433`, que trae la plantilla `password_changed` y `PRIORITY_KINDS`.
- **Alcance:** `packages/shared`, `apps/api/src/modules/auth/` (archivos nuevos `auth-password.*`), `apps/web` (pantalla `/perfil/seguridad`, destino "Contraseña" y el campo `sharedAccount` de `GET /me`) y documentación. **Sin migración.**
- **Reglas:** RN-46 (nueva), RN-22, RN-23 (la verificación de la contraseña actual sigue el patrón de la baja), RNF-08 y RNF-09.

## Objetivo

Un usuario con la sesión iniciada, de cualquier rol, cambia su contraseña confirmando la actual. Su sesión sigue abierta, puede cerrar las de los otros dispositivos y recibe el aviso por mail.

## Regla nueva: RN-46, cambio de contraseña con sesión

Va en `docs/business_rules.md`:

- **Quién:** cualquier usuario activo con sesión (cliente, dueño, empleado o administrador), verificado o no.
- **Qué pide:**
  - la contraseña actual;
  - una nueva de 10 caracteres o más, distinta de la actual;
  - la opción "Cerrar sesión en los otros dispositivos", marcada por defecto.
- **Efectos, en una sola operación:**
  - cambia el hash;
  - anula los enlaces de recuperación pendientes;
  - si se eligió, revoca las otras familias de sesión. La sesión desde la que se cambia sigue abierta.
- **Aviso:** después del commit se manda `password_changed` con la fecha, el dispositivo y el alcance del cierre de sesiones.
- **Límite:** 5 intentos cada 15 minutos por usuario (RNF-08).
- **Cuentas de demo:** con el modo demo activo, no se puede cambiar la contraseña de una cuenta de demo (`403 demo_account_locked`). Las comparten varias personas (#290).

## Cambios

### `packages/shared`

- En `profile.ts` o `auth.ts`:

```ts
export const changePasswordRequestSchema = z.strictObject({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
  signOutOtherSessions: z.boolean(),
});
```

- `passwordSchema` se exporta. Hoy es local de `auth.ts`.
- Tests: rechaza una `newPassword` corta y campos de más.

### API: archivos nuevos `apps/api/src/modules/auth/auth-password.*`

Siguen el patrón de `auth-deactivation.*` (ADR 0008):

| Archivo | Qué hace |
|---|---|
| `auth-password.routes.ts` | `POST /api/v1/me/password` con `authenticate` (sin `checkOrigin`: se autoriza con el bearer), `consumePasswordChange` (clave `password-change:user:<id>`, 5 cada 15 minutos) y `changePasswordRequestSchema.parse(req.body)`. Pasa `req.user.id`, `req.user.familyId` (el `sid`) y `req.get('user-agent')` |
| `auth-password.controller.ts` | Traduce los errores (`invalid_password` a `403` "La contraseña actual es incorrecta"; `PasswordUnchangedError` a `400 password_unchanged` "Elegí una contraseña distinta de la actual"; `DemoAccountLockedError` a `403 demo_account_locked` "Las cuentas de demo no pueden cambiar la contraseña"). Responde `204` y después `mailer.sendInBackground(renderMail({ kind: 'password_changed', … }))` |
| `auth-password.service.ts` | `changePassword({ userId, familyId, currentPassword, newPassword, signOutOtherSessions, now })`, en dos pasos (ver abajo) |
| `auth-password.repository.ts` | `findActiveUserCredentials(userId)` devuelve `{ email, name, passwordHash }`; `lockActiveUser(userId)` devuelve el hash con `FOR UPDATE`; `changePassword`; `invalidatePasswordRecoveries`; `revokeOtherSessions(userId, keepFamilyId, now)`. La revocación de familias se reimplementa acá (ADR 0008: no se importa el repositorio de otro servicio) |

**Pasos de `changePassword`:**
1. Lee las credenciales. Si el modo demo está activo y `isDemoAccountEmail(email)`, falla con `DemoAccountLockedError`. Verifica `currentPassword` con `verifyPassword`; si no coincide, falla con `InvalidPasswordError`. Si `newPassword` coincide con el hash actual, falla con `PasswordUnchangedError`. Hashea la nueva fuera de la transacción, porque Argon2 es caro.
2. Transacción: `lockActiveUser`, que revalida que el hash no cambió entre medio. Si cambió, falla con `invalid_password` para que la persona reintente. Revalida también que la sesión actual siga activa (`hasActiveFamily`); si no, falla con `unauthenticated`. Después, `changePassword`, `invalidatePasswordRecoveries` y, si se pidió, `revokeOtherSessions` conservando `familyId`.
3. Devuelve `{ email, name, sessionsClosed: signOutOtherSessions ? 'others' : 'none' }`.

**Otros cambios en la API:**
- **Access tokens:** las sesiones revocadas dejan de validar sus access tokens por `sid`, con el mismo mecanismo que usa "cerrar las demás sesiones" de HU-30 (`auth-account-sessions`). Se reusa ese helper si existe.
- **Composition root:** se registra en `app.ts` con el `mailer`, `webOrigin` y `demoMode`, como los otros routers de `auth`.
- **`password_changed`:** suma el caso `'others'` ("Cerramos tus otras sesiones") y `'none'` ("Tus otras sesiones siguen abiertas. Podés cerrarlas desde Mis sesiones", con un enlace a `/perfil/sesiones`).

### Web (`apps/web`)

- **Ruta y pantalla:**
  - ruta `apps/web/app/perfil/seguridad/page.tsx`, con el mismo `ProfileWorkspaceShell` que las otras de `/perfil`;
  - `src/lib/routes.ts` y `destinations.ts` suman el destino "Contraseña" (ícono `KeyRound`, grupo Seguridad), entre "Perfil" y "Sesiones", en el sidebar y en el celular. El administrador también lo ve;
  - `src/components/profile/change-password-screen.tsx`, con React Hook Form, `changePasswordRequestSchema` y "Repetí la contraseña nueva", que se valida solo en la web como en el plan #73.
- **Campos:**
  - "Contraseña actual" (`autocomplete="current-password"`);
  - "Contraseña nueva" (`new-password`, de 10 caracteres o más);
  - "Repetí la contraseña nueva";
  - la casilla "Cerrar sesión en los otros dispositivos", marcada.
- **Estados:**
  - mientras se envía, el botón "Guardar contraseña" queda en espera y deshabilitado;
  - con `403 invalid_password`, el error en el campo actual;
  - con `400 password_unchanged`, el error en el campo nuevo;
  - con `429`, un banner con el tiempo de espera;
  - si sale bien, se vacía el formulario y aparece el banner `success`: "Cambiaste tu contraseña. Te mandamos un aviso por mail."
- **Demo:** si `GET /me` trae `sharedAccount: true`, en lugar del formulario aparece "Las cuentas de demo no pueden cambiar la contraseña."
- **Cliente HTTP:** la mutación va con TanStack Query y el cliente tipado de `src/lib/profile/`. Después de cambiar la contraseña con `signOutOtherSessions`, se invalida la consulta de sesiones (`use-account-sessions`).
- **Accesibilidad:** etiquetas visibles, inputs de 16 px, áreas de 44 px y foco en el primer campo con error.

## Tests

- **API, unitarios** (`auth-password.service.test.ts`):
  - `rn46 cambia la contraseña con la actual correcta y anula las recuperaciones`
  - `rn46 rechaza la contraseña actual incorrecta sin cambiar nada`
  - `rn46 rechaza una contraseña nueva igual a la actual`
  - `rn46 cierra las otras sesiones y conserva la actual cuando se pide`
  - `rn46 no cierra sesiones cuando no se pide`
  - `rn46 bloquea las cuentas de demo con el modo demo activo`
  - `rn46 falla si la contraseña cambió entre la verificación y la transacción`
- **API, integración** (rutas, con Testcontainers):
  - `204` y luego el login funciona con la nueva y falla con la vieja;
  - el access token de otra sesión deja de servir cuando se pidió cerrarlas;
  - `403`, `400` y `429` como en la tabla;
  - sin sesión, `401`;
  - el mail simulado recibe `password_changed` y su log no incluye el destinatario.
- **Web:**
  - validación y envío;
  - mensajes por cada código;
  - el banner de éxito;
  - la cuenta de demo no ve el formulario;
  - el destino "Contraseña" en la navegación del perfil (`destinations` y `profile-workspace-shell`).

## Documentación

- `docs/business_rules.md`: RN-46.
- `docs/prd.md`: HU-31 en la tabla y sus criterios.
- `docs/roles.md`: fila "Cambiar mi contraseña (RN-46)" para todos los roles con sesión.
- `docs/sad.md`: el endpoint `POST /api/v1/me/password` y sus errores.
- `docs/screens.md`: la pantalla `/perfil/seguridad` y la navegación del perfil.
- `GLOSSARY.md`: no hace falta un término nuevo.
- `CHANGELOG.md`.

## Verificación acotada

- `npm run lint:changed`
- `npm run typecheck -w @cartio/shared`, `-w apps/api` y `-w apps/web`
- `npm run build -w @cartio/shared`
- Tests puntuales de `packages/shared`
- `npx vitest run --project unit src/modules/auth/auth-password.service.test.ts` y el test de integración de la ruta, en `apps/api`
- `npm run test:web:changed`
- Prueba manual: cambiar la contraseña con dos navegadores abiertos y ver que el otro se cierra, que llega el aviso a Mailpit y que la cuenta de demo queda bloqueada.
