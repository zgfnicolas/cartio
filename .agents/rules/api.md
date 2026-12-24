---
trigger: glob
globs: "apps/api/src/**/*.ts"
description: "Convenciones de la API: capas por módulo, validación, errores, permisos y transacciones."
---

# Reglas para la API

- Idioma (ADR 0009): módulos, archivos, funciones, rutas (`/api/v1/merchants`), códigos de error y eventos de log en inglés, con los nombres de GLOSSARY.md. Comentarios y mensajes para el usuario (`title` del problem+json) en español rioplatense.
- Respetá las capas de AGENTS.md: las rutas no tienen lógica, los controladores no tocan la base, los servicios no conocen `req` ni `res`, y solo los repositorios usan Drizzle.
- Toda ruta declara su política de permisos (`requireAuth`, `requireRole`, `requireMembership`) según docs/roles.md. Una ruta sin política no se acepta.
- Toda entrada (body, params, query) se valida con un esquema Zod de `packages/shared` o del módulo, registrado en el OpenAPI.
- Cada servicio lanza el error de su módulo (`ReviewError`, `RedemptionError`, `CheckoutError`, `AssistantProviderError`…, con un código); el controlador lo traduce a `ApiError(status, code, title)` (`src/middlewares/problem.ts`, con `RateLimitError` para el 429) y `errorHandler` lo serializa como RFC 9457. Los códigos van en inglés y en minúscula (`not_found`, `rate_limited`). Nunca `res.status(500).json(...)` a mano.
- Códigos: 201 con `Location` al crear, 400 validación, 401 sin sesión, 403 sin permiso, 404 no existe o es de otro, 409 conflicto, 429 límite.
- Los datos propios se filtran por el usuario del token, nunca por un id que mande el cliente.
- Toda operación que escribe en más de una tabla va en `db.transaction(async (tx) => …)` abierta en el servicio.
- Respuestas con datos de un usuario: `Cache-Control: no-store`.
- Fechas de negocio (día de negocio, `businessDate`) con la zona de `BUSINESS_TZ` (RN-40); nunca `new Date().toDateString()` ni el día UTC.
- Citá el ID de la regla de negocio en el código que la aplica (`// RN-02`).
