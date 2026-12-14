# Logs y errores

## Eventos de negocio
Un evento por hecho importante, con un nombre estable (`domain.action`) en `event` y el mensaje para humanos aparte.

| Evento | Nivel | Campos |
|---|---|---|
| `visit.registered` | info | `visitId`, `merchantId`, `method` (`qr_customer` / `qr_local`) |
| `visit.rejected` | info | `merchantId`, `reason` (`already_today`, `token_used`, `token_expired`, `out_de_range`) |
| `redemption.requested` / `redemption.delivered` | info | `redemptionId`, `merchantId` |
| `review.published` | info | `reviewId`, `merchantId` |
| `assistant.responded` | info | `durationMs`, `tools` (nombres), `results` (cantidad) |
| `assistant.no_results` | info | `tools`, sin el texto de la pregunta |
| `auth.refresh_reused` | warn | `userId`, sesiones revocadas (cantidad) |
| `dependencia.fallo` | warn | `dependencia` (`groq`, `storage`, `mail`), `type` (`timeout`, `5xx`, `429`), `attempt` |
| `breaker.open` | warn | `dependencia` |
| `tripwire` | warn | `case`, `owner` (`pragmatic-engineering`) |

```ts
logger.info({ event: "visit.registered", visitId, merchantId, method: "qr_local" }, "Visita registrada");
```
- IDs sí, datos personales no. Un `userId` alcanza para investigar; el email, la ubicación y el texto de la reseña no van al log.
- El texto de la pregunta al asistente no se loguea: puede tener datos personales.
- Nada de logs de "entré a la función" ni de payloads completos.

## Niveles
| Nivel | Uso en Cartio |
|---|---|
| `debug` | Diagnóstico (hit o miss de caché, qué herramienta eligió el asistente); apagado en producción |
| `info` | Eventos de negocio, arranque, y errores esperados (400, 401, 403, 404, 409, 429) |
| `warn` | Anomalía recuperable: reintento, fallback, breaker, refresh reutilizado, tripwire |
| `error` | 500 (bug propio), reintentos agotados en un flujo crítico, invariante rota. Los 502, 503 y 504 son fallas de afuera o de carga: van en `warn` |
| `fatal` | El proceso no puede seguir: config inválida al arrancar, `uncaughtException` |

## Redacción
- `pino-http` redacta `authorization`, `cookie` y `set-cookie` (`express-backend-engineering`).
- El logger base redacta `*.password`, `*.password`, `*.token` y `*.authorization` (`node-backend-engineering`). Si aparece un campo sensible nuevo (`*.refreshToken`, `*.code`, `*.location`), se suma ahí en el mismo cambio.
- `req.body` nunca se loguea entero.
- Al arrancar se loguea un resumen (entorno, puerto, nivel), nunca `process.env`.

## Taxonomía de errores
La jerarquía ya existe: `AppError` con un `ErrorCode` cerrado (`typescript-engineering` › errors) y el middleware que lo traduce a RFC 9457 (`express-backend-engineering`). No se crea otra. Esta tabla fija cómo se loguea y si el cliente reintenta cada código:

| `ErrorCode` | HTTP | Nivel | ¿El cliente reintenta? |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | info | No |
| `UNAUTHENTICATED` | 401 | info | Renueva la sesión una vez |
| `FORBIDDEN` | 403 (404 si revelar la existencia filtra) | info, warn si se repite | No |
| `NOT_FOUND` | 404 | info | No |
| `CONFLICT` (RN-02, RN-03, RN-11) | 409 | info | No |
| `RATE_LIMITED` | 429 + `Retry-After` | info | Sí, respetando el header |
| `DEPENDENCY_FAILED` | 502 | warn | Según el caso |
| `TIMEOUT` | 504 | warn | Sí, si es idempotente |
| `UNAVAILABLE` (`UnavailableError`) | 503 + `Retry-After` | warn, sin stack | Sí, después de `Retry-After` |
| `INVARIANT_VIOLATION`, `UNREACHABLE`, no clasificado | 500 | error con stack | No |

- **El motivo de una RN** va en `details` con un valor estable, por ejemplo `new ConflictError("Ya sumaste el sello de hoy", { motivo: "ya_hoy" })`. La web decide el mensaje por `code` + `reason`, y esos valores se documentan en el contrato OpenAPI (`api-engineering`): no se renombran.
- **503 es `UnavailableError`:** rechazo antes de saturar, base que no responde o cola de embeddings llena. Lleva `retryAfterSeconds`, y el middleware lo manda como `Retry-After`. No es un error interno: el título es el mensaje de la excepción, no "Error interno".
- El cuerpo nunca lleva stack, SQL, nombre de constraint ni host. Lleva `type`, `title`, `status`, `code` y `requestId`.
- Un error de la base se traduce en el repositorio por SQLSTATE (`drizzle-persistence`): un `23505` en `visits` se convierte en un `ConflictError` con `reason: "already_today"`.

## Errores fatales
- `unhandledRejection` y `uncaughtException`: log `fatal`, apagado ordenado y salida. Render reinicia el proceso (`node-backend-engineering`).
- Una configuración inválida al arrancar falla con los nombres de las variables, nunca con sus valores.

## Tests
```ts
// El 500 inesperado responde problem+json con requestId y sin internos
it("500 inesperado: problem+json, requestId y sin stack ni SQL", async () => {
  const app = createApp({ ...testDeps, merchants: { get: () => { throw new Error("boom: SELECT * FROM x"); } } });
  const res = await request(app).get("/api/v1/merchants/abc");
  expect(res.status).toBe(500);
  expect(res.type).toBe("application/problem+json");
  expect(res.body).toMatchObject({ status: 500, code: "INTERNAL_ERROR" });
  expect(res.body.requestId).toBeTruthy();
  expect(JSON.stringify(res.body)).not.toMatch(/stack|SELECT|boom/);
});

// Los logs no tienen secretos
it("el login no deja la contraseña ni el token en los logs", async () => {
  const lines: string[] = [];
  const logger = pino({ /* misma config que producción */ }, { write: (l: string) => { lines.push(l); } });
  await request(createApp({ ...testDeps, logger })).post("/api/v1/auth/login").send({ email: "a@b.c", password: "secreta-123" });
  expect(lines.join("\n")).not.toMatch(/secreta-123|eyJ/);
});
```
- Rutas de error a cubrir: base caída, timeout de Groq, token inválido, body malformado, duplicado (RN-02), rate limit.
- Los tests de RN también verifican el `code` del error, no solo el status.
