---
name: express-backend-engineering
description: Construir y revisar la API Express 5 + TypeScript de Cartio (apps/api) — app.ts sin listen y server.ts, config validada, orden de middlewares (trust proxy, helmet, pino-http con X-Request-Id, límites de body, CORS), validación con Zod (req.query es getter, req.body undefined), un único middleware de errores RFC 9457, capas routes/controller/service/repository con Drizzle, políticas requireAuth/requireRole/requireMembership, rate limiting, idempotencia en PostgreSQL, timeouts del servidor y apagado ordenado en Render, tests con Vitest + Supertest. Usala siempre que crees o modifiques rutas, controladores, middlewares, el arranque del servidor o tests HTTP de la API, aunque el pedido solo diga "endpoint", "ruta", "middleware" o "error 500".
---

# Backend con Express 5

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/api.md`, `docs/sad.md` o `docs/adr/`, mandan esos. Para crear un endpoint paso a paso, seguí además la skill `new-endpoint`.

**Prioridades:** seguridad → correctitud → disponibilidad (no bloquear el event loop, apagado ordenado) → observabilidad → mantenibilidad → rendimiento.

## 0. Contexto fijo de Cartio
| Tema | Valor |
|---|---|
| Runtime | Express 5 sobre Node 26, ESM, TypeScript estricto |
| Datos | PostgreSQL (PostGIS + pgvector) con Drizzle; solo el repositorio lo usa |
| Clientes | La PWA propia. Vercel reescribe `/api/*` a Render, así que el navegador ve un solo sitio |
| Auth | JWT de acceso de 15 min en `Authorization: Bearer` + refresh opaco en cookie (ADR 0004; ver `identity-sessions-authorization`) |
| Despliegue | Render gratuito: una sola instancia, detrás del proxy de Render, que la apaga tras 15 min sin tráfico |
| Costo | Cero: sin Redis, colas ni servicios pagos |
| Contrato | OpenAPI 3.1 generado desde Zod en `/api/docs` |

## 1. Reglas duras
- Configuración validada al arrancar: el proceso no inicia si falta una variable (`js-project-configuration`).
- `app.ts` arma la app sin `listen`, para testearla con Supertest. `server.ts` escucha, configura timeouts y apaga.
- `trust proxy` con el número exacto de saltos, nunca `true` a ciegas. De eso dependen `req.ip` (rate limit) y `req.protocol`.
- Límite de tamaño en todo body parser.
- Toda entrada (body, params, query) validada con Zod en la ruta. Objetos `strictObject`: rechazan campos de más y evitan el mass assignment.
- Toda ruta declara su política de permisos. Una ruta sin política no se acepta. Lo que no está permitido en `docs/roles.md` se niega.
- Autorización por objeto en el servicio o el repositorio: la consulta filtra por el usuario o comercio del token. Si el recurso es de otro, 404.
- Un único middleware de errores al final, que responde `application/problem+json` con `requestId` y sin stack ni detalles internos.
- Los servicios lanzan errores de dominio y nunca tocan `req` ni `res`. Los controladores nunca tocan la base.
- Nada síncrono ni pesado de CPU en una petición.
- POST con efectos que el cliente puede reintentar (canjes, por ejemplo): idempotentes.
- `SIGTERM` con apagado ordenado y `keepAliveTimeout` mayor que el idle timeout del proxy.
- Express 5 propaga los rechazos de handlers async: sin `try/catch` repetidos en cada handler y sin `asyncHandler`.

## 2. Forma de un módulo
```
apps/api/src/modules/<module>/
  <module>.routes.ts       # método, path, política, esquema Zod; sin lógica
  <module>.controller.ts   # datos validados → servicio → status + body
  <module>.service.ts      # reglas de negocio (RN-xx) y transacciones; sin req/res
  <module>.repository.ts   # único lugar con Drizzle; recibe tx si participa de una transacción
  <module>.schemas.ts      # Zod del módulo (o packages/shared si lo usa la web)
  <module>.service.test.ts # repositorio falso + reloj fijo, un caso por RN
  <module>.routes.test.ts  # Supertest contra la base de test
```

## 3. Orden de middlewares en app.ts
1. `app.disable('x-powered-by')` y `trust proxy`.
2. `pino-http` con `X-Request-Id`, primero para que todo quede trazado.
3. `helmet()`.
4. CORS con allowlist (`WEB_ORIGIN`). En producción no hace falta, porque todo pasa por el mismo sitio.
5. Health (`/api/health`), antes de parsers y rate limit.
6. `express.json({ limit: '100kb' })`. Sin `cookie-parser`: la cookie del refresh la lee una función del módulo `auth` (docs/stack.md › Resuelto sin dependencia).
7. Rate limit general en `/api`.
8. Routers en `/api/v1/<module>`.
9. 404 y middleware de errores, siempre al final.

Código completo en [references/app-errors-validation.md](references/app-errors-validation.md).

## 4. Referencias
| Archivo | Cuándo |
|---|---|
| [references/app-errors-validation.md](references/app-errors-validation.md) | `app.ts`, middleware de errores RFC 9457, middleware de validación, un módulo completo de punta a punta |
| [references/security-and-limits.md](references/security-and-limits.md) | Políticas de permisos, rate limiting, idempotencia, CORS y cookies |
| [references/operations-and-tests.md](references/operations-and-tests.md) | `server.ts`, timeouts, apagado ordenado, event loop, tareas programadas, tests con Supertest, migración desde Express 4, antipatrones y Definition of Done |

Skills relacionadas: `api-engineering` (contrato y semántica HTTP), `identity-sessions-authorization` (tokens y permisos), `node-backend-engineering` (runtime), `typescript-engineering` (tipos y errores).
