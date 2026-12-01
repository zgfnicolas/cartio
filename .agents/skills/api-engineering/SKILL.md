---
name: api-engineering
description: Diseño e implementación senior de la API REST de Cartio (/api/v1) — contrato OpenAPI 3.1 generado desde Zod, semántica HTTP y códigos correctos, errores RFC 9457 con code estable, OWASP API Top 10 (BOLA, BOPLA, BFLA, consumo de recursos, SSRF), paginación por cursor, concurrencia optimista con ETag/If-Match, caché HTTP, idempotencia, timeouts, reintentos con jitter, fallbacks hacia Groq y Supabase, SSE para la IA, compatibilidad y deprecación, observabilidad y tests de contrato, seguridad y concurrencia. Usala siempre que diseñes o revises un endpoint, una respuesta, un código de estado, un listado paginado, una edición concurrente, una integración con un servicio externo o el contrato OpenAPI, aunque el pedido solo hable de "la ruta" o "lo que devuelve".
---

# Ingeniería de APIs REST

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/api.md`, `docs/roles.md`, `docs/business_rules.md` o `docs/adr/`, mandan esos. La implementación en Express está en `express-backend-engineering`, y el paso a paso para un endpoint nuevo, en `new-endpoint`.

**Prioridades:** correctitud → seguridad → contrato → resiliencia → observabilidad → rendimiento → simplicidad.

## 0. Contexto fijo
| Tema | Valor en Cartio |
|---|---|
| Estilo | REST + JSON en `/api/v1`. SSE solo si la IA transmite la respuesta en vivo. Sin GraphQL, gRPC ni WebSocket |
| Consumidor | La PWA propia, que tipa sus llamadas con los mismos esquemas de `packages/shared` (ADR 0011); el OpenAPI documenta y sirve para probar |
| Contrato | OpenAPI 3.1 generado desde los esquemas Zod, publicado en `/api/docs` como JSON, sin visor (docs/stack.md) |
| Auth | Bearer JWT de 15 min + refresh rotativo en cookie (ADR 0004) |
| Tenancy | El "tenant" es el comercio: dueño y empleados ven solo lo de sus comercios; el cliente, solo lo suyo |
| Datos | PostgreSQL con Drizzle; transacciones en el servicio |

## 1. Reglas duras
- El contrato se deriva de los esquemas Zod. Cada ruta registra sus esquemas, sus códigos de respuesta (errores incluidos) y un ejemplo.
- Cada método con su semántica: GET seguro; PUT y DELETE idempotentes; POST no idempotente salvo que tenga clave. Nunca un `200` con `"ok": false`.
- Errores en `application/problem+json` (RFC 9457) con un `code` estable. Sin stack, SQL ni rutas internas.
- Autorización por operación, objeto y propiedad en cada endpoint. El usuario y el comercio salen del token y del path validado, nunca del body.
- Entrada validada con allowlist (`z.strictObject`) y salida por DTO explícito: nunca la fila de la base tal cual (sin `passwordHash`, `tokenHash` ni campos internos).
- Límites en todo: tamaño de body, `limit` máximo de página, rate limit por usuario y por operación.
- Toda llamada remota con timeout. Reintentos solo en fallas transitorias, acotados, con backoff + jitter, y nunca sobre escrituras sin idempotencia.
- Escritura en varias tablas → una transacción. Un evento que tiene que salir sí o sí → outbox en la misma transacción.
- Respuestas con datos de un usuario: `Cache-Control: no-store`.
- Las reglas inviolables de AGENTS.md (RN-01, 02, 03, 10, 11, 30) se garantizan en el servidor y, cuando se puede, también con restricciones de la base.

## 2. Códigos de estado (resumen)
| Caso | Respuesta |
|---|---|
| Creación | `201` + `Location` |
| Aceptado para procesar después | `202` + `Location` al recurso de estado |
| Sin contenido | `204` |
| Validación (body, query, params) | `400` (regla api.md) |
| Sin credenciales válidas | `401` |
| Autenticado sin permiso para la operación | `403` |
| No existe, o es de otro usuario o comercio | `404` (no revela que existe) |
| Conflicto con una regla de negocio | `409` |
| `If-Match` desactualizado / falta `If-Match` | `412` / `428` |
| Rate limit | `429` + `Retry-After` |
| Error inesperado | `500` sin detalle |
| El proveedor externo falla o tarda | `502` / `503` + `Retry-After` / `504` |

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/contract-and-http.md](references/contract-and-http.md) | Convenciones de rutas y JSON, OpenAPI, Problem Details, compatibilidad y deprecación |
| [references/security.md](references/security.md) | OWASP API Top 10 aplicado: BOLA, BOPLA, BFLA, recursos, flujos sensibles, SSRF, configuración |
| [references/resources-and-resilience.md](references/resources-and-resilience.md) | Paginación por cursor, ETag, caché, idempotencia, operaciones largas, timeouts, reintentos, SSE |
| [references/testing-and-dod.md](references/testing-and-dod.md) | Tests de contrato, seguridad, concurrencia y resiliencia; observabilidad; antipatrones; Definition of Done |

Skills relacionadas: `express-backend-engineering`, `identity-sessions-authorization`, `node-backend-engineering`, `typescript-engineering`.
