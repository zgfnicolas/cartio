---
name: observability-reliability
description: Observabilidad y confiabilidad de Cartio sin servicios pagos — logs JSON con pino y requestId en la consola de Render, eventos de negocio con nombre estable (visit.registered, redemption.delivered, assistant.responded), niveles correctos (validación, 404 y 409 en info; 502, 503 y 504 en warn; 500 en error, una sola vez y en el borde), redacción de contraseñas, tokens, cookies y ubicación, taxonomía de errores de dominio traducida a RFC 9457 con code estable, /api/health y /api/health/ready, objetivos simples para los recorridos de la demo, qué mirar cuando algo falla, runbook de la demo (Render dormida, Supabase pausado, Groq sin cuota), escenarios de falla con su evidencia, tests de logs sin secretos, y OpenTelemetry como decisión opcional. Usala siempre que agregues logs, un error nuevo, un endpoint de salud, una alerta o un monitoreo, investigues un fallo en producción o prepares la operación de la demo, aunque el pedido solo diga "loguear", "no sé qué pasó", "error 500", "monitoreo" o "¿cómo me entero si se cae?".
---

# Observabilidad y confiabilidad en Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `docs/sad.md` (logs, errores y cierre ordenado) y el plan activo en `docs/plans/`. Ya implementan piezas que esta skill no repite:
- `pino-http`, `X-Request-Id`, redacción, `/api/health` y el middleware RFC 9457: `express-backend-engineering`;
- `AsyncLocalStorage`, métricas del event loop y errores fatales: `node-backend-engineering`;
- fallbacks por dependencia: `web-performance-resilience` (el breaker y la cadena de proveedores son destino, #324).

**Prioridades:** que un fallo se pueda reconstruir desde el log → que nada sensible quede en el log → detectar antes de la demo → recuperar rápido → costo cero.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Dónde se ve | Logs JSON en stdout, que se leen en el panel de Render. En local, en la consola de `npm run dev` |
| Correlación | `X-Request-Id` por request, en cada línea por `AsyncLocalStorage`, y en el cuerpo de cada error (`requestId`) |
| Salud | `/api/health` (vida, sin dependencias) y `/api/health/ready` (base disponible; 503 al apagar) |
| Métricas y traces | No hay backend de métricas. OpenTelemetry y cualquier servicio externo (APM, uptime) son decisiones opcionales con dependencias o terceros: proponelas |

## 1. Reglas duras
- Logs JSON con pino, nunca `console.log`. Cada línea lleva `requestId`.
- **Nunca** en un log: contraseñas, tokens (JWT, refresh, QR, verificación), cookies, la cadena de conexión, claves de Groq ni la ubicación exacta del cliente. Emails solo si hace falta, y nunca en `info` masivo.
- Los errores de dominio no conocen HTTP. La traducción a status y `problem+json` se hace en el único middleware de errores.
- Cada excepción inesperada se loguea **una sola vez**, en el borde, con stack. Las capas de adentro la propagan con `cause`.
- Lo esperado no es `error`: validación, 401, 403, 404, 409 y 429 van en `info` (o `warn` si se repite sospechosamente).
- Ningún `catch {}` vacío. Solo se captura para recuperar, traducir, agregar contexto o limpiar.
- `/api/health` no consulta dependencias; `/api/health/ready` sí, con un timeout corto.
- Un servicio de monitoreo o de logs externo es un tercero nuevo: va al inventario de `web-compliance-readiness` y requiere confirmación.

## 2. Antes de instrumentar una feature
1. ¿Qué recorrido de la demo toca y cómo se ve que funcionó en el log?
2. ¿Qué evento de negocio emite, con qué nombre y qué campos (sin datos personales)?
3. ¿Qué errores esperados e inesperados puede producir, y con qué `code`?
4. ¿Qué dependencias llama y cómo queda registrado un timeout o un fallback?
5. ¿Qué dato sensible podría colarse en un log y dónde se redacta?
6. ¿Cómo se prueba la falla y qué se ve en el log cuando pasa?

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/logs-and-errors.md](references/logs-and-errors.md) | Catálogo de eventos, niveles, redacción, taxonomía de errores y su mapeo a HTTP, errores fatales, tests de logs y de contrato de errores |
| [references/health-objectives-and-operations.md](references/health-objectives-and-operations.md) | Health checks, objetivos de los recorridos, qué mirar ante un fallo, runbook de la demo, escenarios de falla, OpenTelemetry opcional, antipatrones y Definition of Done |
