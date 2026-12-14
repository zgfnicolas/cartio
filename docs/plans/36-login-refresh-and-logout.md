# Plan: inicio, renovación y cierre de sesión

Fecha: 2026-12-04 · Issue: #36 (spec #15) · Rama: `feat/36-inicio-renovacion-y-cierre-de-sesion` · Estado: Implementado y verificado localmente

El ticket reutiliza el módulo `auth` del #35, la firma JWT y el hashing del #39, y los tests de integración del #33. La tabla `sessions` ya representa una familia por inicio de sesión y una fila por rotación.

## Fases

1. Publicar en OpenAPI los contratos Zod de login, refresh y logout. El login verifica credenciales con Argon2id, usa un único 401 para credenciales inválidas, y emite un access JWT de 15 min y un refresh opaco. La cookie `__Secure-refresh` es `HttpOnly`, `Secure`, `SameSite=Strict` y usa `Path=/api/v1/auth`.
2. Rotar el refresh en una transacción y conservar el vencimiento absoluto de su familia (`REFRESH_TOKEN_TTL_DAYS`, 7 días por defecto). Reutilizar un refresh consumido y vigente revoca su familia. Confirmar la revocación antes de responder 401. Serializar las operaciones por usuario con el mismo orden de bloqueo que la verificación de email del #35.
3. Revocar la familia del dispositivo al cerrar sesión y limpiar la cookie con los mismos atributos. Logout responde 204 también sin cookie. Refresh y logout comprueban el origen. `requireAuth` mantiene los controles de usuario vigente y de estado de verificación. Los access JWT ya emitidos vencen a los 15 min, sujetos a esos controles.
4. Cubrir los flujos y la concurrencia con Supertest, PostgreSQL efímero y reloj controlado. Correr `npm run build`, `npm test`, `npm run lint` y `npm run typecheck`.

## Alcance

- La reutilización revoca solo la familia del refresh presentado. Las otras familias del usuario siguen activas. La verificación de email y la baja conservan sus reglas de revocación (RN-22 y RN-23).
- Los límites de login y las pruebas de anti-enumeración corresponden al #37. La recuperación y bienvenida del dueño corresponden al #38. El cliente HTTP de la web comparte una sola renovación en curso para evitar reutilizaciones y descarta el access JWT al salir.

## Verificación local

- `npm run build`, `npm run lint` y `npm run typecheck` en verde.
- `npm test` en verde con 252 pruebas, incluidas las de integración con PostgreSQL efímero. En Windows se usó `DOCKER_AUTH_CONFIG={}` en el proceso de pruebas para acceder a imágenes públicas.
