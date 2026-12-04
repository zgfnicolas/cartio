# Plan: registro y verificación de email

Fecha: 2026-12-04 · Issue: #35 (spec #15) · Rama: `feat/35-registro-y-verificacion-de-email` · Estado: Implementado y verificado localmente

El ticket reutiliza la infraestructura de integración (#33), el adaptador de mails (#34) y el hashing y los middlewares de autenticación (#39). Aplica HU-01 y RN-22 con las tablas existentes.

## Fases

1. Definir en `packages/shared` los contratos de `POST /api/v1/auth/register` y `POST /api/v1/auth/verify-email`, y publicarlos en OpenAPI. El registro devuelve el mismo 202 para un email nuevo o existente. La verificación responde 204.
2. Implementar registro en el módulo `auth`. Normalizar el email, hashear la contraseña con Argon2id en ambos caminos y guardar cuenta y token en una transacción. Resolver el email duplicado con su restricción única. Enviar la plantilla correspondiente después de responder.
3. Verificar con el token del correo como credencial de un solo uso, sin requerir sesión, y con la contraseña elegida en esa pantalla. Consumir el token, verificar la cuenta, reemplazar el hash y revocar las sesiones en una transacción. Rechazar access JWT emitidos antes de la verificación. El #72 consume este contrato.
4. Montar `auth` y el adaptador de mails en el arranque de la API. Cubrir los flujos con Supertest y PostgreSQL efímero, usando reloj controlado y transporte falso. Verificar concurrencia, vencimiento, rollback y revocación. Correr `npm run build`, `npm test`, `npm run lint` y `npm run typecheck`.

## Alcance

- Login, refresh y logout quedan en #36. La emisión y renovación de sesiones deben coordinarse con la actualización de la cuenta para respetar la revocación de RN-22.
- El límite de registro, el reenvío y la medición de anti-enumeración por tiempos corresponden a #37. Recuperación y bienvenida del dueño corresponden a #38.
- Antes de mergear, el equipo confirma que `MAIL_TRANSPORT`, `MAIL_FROM`, `WEB_ORIGIN` y las claves de Mailjet estén cargadas en Render. Ver [Despliegue](../deployment.md).

## Verificación local

- `npm run build`, `npm run lint` y `npm run typecheck` en verde.
- `npm test` en verde con 228 pruebas, incluidas las de integración con PostgreSQL efímero. En Windows, la ejecución usó `DOCKER_AUTH_CONFIG={}` solo para el proceso de pruebas, para acceder a imágenes públicas sin el helper de credenciales.
