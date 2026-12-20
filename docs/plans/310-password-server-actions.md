# Plan #310: Server Actions en la recuperación y definición de contraseña

Ticket #310 (fase 2 del plan de la devolución del curso, sigue a #302). Rama `feat/310-server-actions-contrasena`. PR hacia `develop` con `Closes #310`.

## Decisiones

- **Formularios públicos sin sesión:** pedir el enlace (`ForgotPasswordForm`) y definir la contraseña (`SetPasswordForm`, que usan `/recuperar-contrasena`, `/definir-contrasena` y `/verificar-email`). Autoriza el token del mail, no una sesión: el servidor de Next no necesita el access token (ADR 0004 no cambia).
- **Validación en dos lados:** React Hook Form sigue validando en el navegador (mismos mensajes y foco); cuando pasa, el formulario envía con `useActionState`. El Server Action vuelve a validar con los esquemas de `@cartio/shared` y, si algo no cumple, no llama a la API (`validation_failed`).
- **Sin JavaScript no hay envío:** el token viaja en el fragmento de la URL (`#token=…`), que el servidor nunca ve. No se busca la mejora progresiva que sí tiene `/sumar-comercio`.
- **Endpoint cerrado:** el navegador manda `kind` (`password_recovery` o `email_verification`) y el servidor elige la ruta. Nunca recibe una ruta de la API desde el formulario.
- **Errores como código:** el Server Action devuelve `{ code, httpStatus }` y el cliente arma el `ApiError` con el mensaje de `error-messages.ts` (que es `'use client'` y no se puede usar en el servidor). Si la API no contesta, el código es `server_waking`.
- **Cookies de sesión:** la API borraba `__Host-cartio-session` y `__Secure-refresh` con `Set-Cookie` al guardar la contraseña (RN-20, RN-22). Ahora esa respuesta llega al servidor de Next, así que el Server Action las borra con `cookies()`, con los mismos atributos. El cliente sigue limpiando la sesión de la pestaña (`clearLocalSession`).
- **IP del cliente:** `clientIp()` pasa a `src/lib/api/client-ip.ts`, compartido con `/sumar-comercio`, para el límite de 10 pedidos por hora por IP de la recuperación (RNF-08).

## Fases

1. **Servidor.** `src/lib/api/client-ip.ts`, `src/lib/auth/password-form-state.ts`, `src/lib/auth/password-actions.ts` (`requestPasswordRecovery`, `setPassword`) y su test. `server-api.guard.test.ts` suma los módulos nuevos.
2. **Formularios.** `forgot-password-form.tsx` y `set-password-form.tsx` con `useActionState`; los tests de pantalla mockean `next/headers` y apuntan `API_ORIGIN` a MSW.
3. **Documentación y reglas.** ADR 0014, `.agents/rules/web.md` (con `npm run agents:sync`) y `CHANGELOG.md`.
4. **Cierre.** Lint, typecheck, tests de la web y `/evaluate`.

## Aceptación en `cartio-dev`

- Pedir el enlace desde `/recuperar-contrasena` muestra el mensaje neutro y llega el mail.
- Con el enlace del mail, guardar la contraseña cierra la sesión: después, `/mis-sellos` redirige al login.
- Un enlace vencido ofrece pedir otro.
- **Límite por IP (RNF-08):** con emails distintos, el 11.º pedido del enlace en una hora desde un dispositivo da "Hiciste demasiados intentos" y uno desde otro dispositivo pasa (ver `docs/deployment.md`, `TRUST_PROXY_HOPS`).

## Fuera de alcance

- Formularios con sesión (reseñas, perfil, panel): el access token vive en el navegador. Van en otro ticket con su decisión.
- Login y registro: manejan la cookie de refresh y el candado entre pestañas.
