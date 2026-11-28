# Si algún día se agrega MFA, passkeys o login con Google

Nada de esto está decidido. Agregarlo cambia la arquitectura de auth, así que primero va un ADR nuevo en `docs/adr/` y después la confirmación del equipo. Mientras tanto, no lo implementes.

## Passkeys (WebAuthn)
- Son resistentes al phishing. Encajan como método principal o como segundo factor para dueños y admins.
- Librerías: `@simplewebauthn/server` y `@simplewebauthn/browser` (dependencias nuevas).
- Verificar `origin`, `rpID` y un challenge de un solo uso guardado en la base con un TTL de 5 min.
- Guardar `credentialId`, la clave pública, el contador y los transports. Alertar si el contador retrocede.
- El usuario tiene que poder listar y borrar sus passkeys.

## TOTP y códigos de recuperación
- TOTP (`otplib`): el secreto cifrado en reposo; aceptar ±1 paso; rechazar que se reuse el mismo paso.
- Códigos de recuperación: de 8 a 10, aleatorios, mostrados una sola vez, guardados como hash y de un solo uso.
- SMS: no. Es vulnerable al SIM swap y además no es gratuito.
- Si se agrega MFA, el mínimo de la contraseña puede bajar a 8 (NIST 800-63B-4).

## Reautenticación (step-up)
Para cambiar el email o la contraseña, desactivar MFA o borrar la cuenta: pedir la contraseña (o el segundo factor) dentro de los últimos 10 minutos. Guardar `authenticatedAt` y los métodos usados (`amr`).

## Login con Google (OIDC)
- Authorization Code + PKCE S256 + `state` + `nonce`, con un redirect URI registrado con coincidencia exacta. Nunca el flujo implícito.
- `openid-client` hace el discovery y valida la firma, `iss`, `aud`, `exp` y el `nonce`.
- La identidad es el par `(iss, sub)`, no el email.
- Vincular con una cuenta existente por email solo si `email_verified` es verdadero y el usuario lo confirma con su contraseña.
- Después del callback se emiten los mismos access y refresh propios de Cartio. Los tokens de Google no llegan al front.
