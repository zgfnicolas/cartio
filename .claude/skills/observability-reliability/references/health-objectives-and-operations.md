# Salud, objetivos y operación

## Health checks
| Endpoint | Pregunta | Depende de | Si falla |
|---|---|---|---|
| `/api/health` | ¿El proceso responde? | Nada más que el proceso | Render lo reinicia |
| `/api/health/ready` | ¿Puede atender? | La base, con timeout corto | 503: no recibe tráfico; también al apagar |

- Responden `{ "status": "ok" }` sin versiones, hosts ni topología.
- Se excluyen del log de requests para no llenarlo (`autoLogging.ignore` en `pino-http`).
- En Render, el health check apunta a `/api/health`. `/api/health/ready` sirve para verificar a mano después de un deploy o para el plan de la demo.

## Objetivos de los recorridos
Para un proyecto de curso no hay SLO formales con presupuesto de error. Sí hay objetivos claros para la demo (docs/prd.md › Métricas de éxito):

| Recorrido | Cómo se ve que anda | Objetivo orientativo |
|---|---|---|
| Sumar un sello (los dos métodos) | `visit.registered` en el log, sin 5xx | Respuesta en menos de 1 s con la API despierta |
| Canjear | `redemption.requested` y `redemption.delivered` | Menos de 1 s |
| Buscar locales (lista y mapa) | Sin 5xx; p95 del endpoint en el log | Menos de 500 ms en la API |
| Asistente | `assistant.responded` sin `assistant.failed` | Primera parte de la respuesta (SSE) en menos de 5 s |
| Registro y login | Correo en la bandeja de entrada | Menos de 1 minuto hasta el correo |

- La duración de cada request la registra `pino-http` (`responseTime`). El p95 sale de filtrar los logs por ruta; no hace falta un servicio de métricas.
- Si después del curso Cartio pasa a producción real, ahí sí: SLI medido cerca del usuario, SLO con presupuesto de error y alertas por burn rate. Es un ADR nuevo.

## Qué mirar cuando algo falla
1. El `requestId` que muestra el error en la web (el cuerpo `problem+json` lo trae).
2. Los logs de Render filtrados por ese `requestId`: la secuencia completa del request.
3. Si el fallo es de una dependencia: `assistant.failed`, `assistant.tool_failed` o `mail.failed` (`dependency.failed` y `breaker.open` llegan con #324).
4. Si es la base: el panel de Supabase (pausado, conexiones, consultas lentas).
5. Si coincide con un deploy: el panel de Render muestra el commit; el rollback está en `cicd-github-actions`.

## Runbook de la demo
| Situación | Señal | Qué hacer |
|---|---|---|
| La API dormida | El primer pedido tarda hasta un minuto | Pedir `/api/health` unos minutos antes de empezar |
| Supabase pausado | `/api/health/ready` en 503; errores de conexión | Reanudarlo desde el panel de Supabase el día anterior y confirmar con `/api/health/ready`. **Nunca correr el seed para despertarlo:** vacía la base |
| Groq sin cuota o caído | `assistant.failed` con 429 o 5xx (el breaker llega con #324) | Seguir la demo sin el asistente; el resto anda. Si está previsto, cambiar el proveedor por variable de entorno |
| Correos que no llegan | No llega la verificación | Revisar spam y el límite diario de Mailjet (200 envíos); tener una cuenta de demo ya verificada |
| Un deploy rompió algo | 5xx nuevos después del deploy | Rollback en Render o Vercel (`cicd-github-actions`) |
| Sin señal en el lugar | Todo tarda o falla | Plan B: video corto del flujo o entorno local con el celular por `npm run dev:https` |

## Escenarios de falla (probar antes de la demo, con evidencia)
| Escenario | Resultado esperado |
|---|---|
| Error inesperado en un servicio | 500 `problem+json` con `requestId`, un único log `error` con stack, sin internos en la respuesta |
| Groq lento (fake con demora) | Timeout dentro del presupuesto, `assistant.failed`, mensaje claro en la web |
| Groq caído 5 veces seguidas | Destino (#324): `breaker.open` y las siguientes consultas fallan rápido. Hoy cada consulta falla por su cuenta con `assistant.failed` |
| La base no responde | `/api/health/ready` en 503; los flujos muestran "reintentá"; ningún sello falso |
| Segundo sello el mismo día | 409 con `code` estable, log `info` `visit.rejected` |
| Refresh token reutilizado | Sesiones revocadas, log `warn` `auth.refresh_reused` |

## Monitoreo externo (opcional)
- Un chequeo de uptime gratuito contra `/api/health` avisa si la API cae. Ojo: al pedir `/api/health` periódicamente, también evita que Render la duerma. Eso cambia el comportamiento del plan gratuito y consume sus horas: revisá los términos de Render, decidilo a conciencia y no lo uses como keep-alive.
- Cualquier servicio así es un tercero: va al inventario de `web-compliance-readiness` y requiere confirmación.

## OpenTelemetry: decisión opcional
- **Qué daría:** traces de cada request con sus consultas y llamadas a Groq, y métricas con nombres estándar.
- **Qué cuesta:** varias dependencias (`@opentelemetry/sdk-node` y las instrumentaciones), un backend donde mandar los datos (un tercero con plan gratuito), más memoria en una instancia chica y el SDK cargado antes que la app (`node --import`).
- **Para el curso**, logs con `requestId` y duración alcanzan. Si se adopta, es un ADR con su costo, y los secretos se redactan también en los spans.

## Antipatrones
- `console.log`.
- Texto libre sin estructura, o logs sin `requestId`.
- Secretos, tokens, cookies, ubicación o el texto de la pregunta al asistente en un log.
- La misma excepción logueada en cada capa.
- Un 404 o un 409 como `error`.
- `catch {}` vacío; perder la causa original.
- Status HTTP dentro de un error de dominio.
- `200` con `success: false`.
- Stack o SQL en la respuesta.
- Todo fallo de una dependencia convertido en 500.
- `/api/health` que consulta la base.
- Un ping de uptime usado como keep-alive.
- Alertas o monitoreo que nadie mira.

## Definition of Done
- Cada flujo nuevo emite su evento de negocio con nombre estable y sin datos personales.
- Errores con `code` estable y categoría; el middleware los traduce a RFC 9457 con `requestId`.
- Niveles correctos; una sola entrada por excepción; redacción al día con los campos nuevos.
- Tests del 500 sin internos, de logs sin secretos y de los `code` de las RN.
- Runbook de la demo revisado y los escenarios de falla probados.
