# Plan de implementación: #101 · Bucle del asistente, límite y SSE

Rama: `feat/101-bucle-limite-y-sse` desde `origin/develop` (`3671d83`,
que incluye #100). Spec: #26 (13). PR futuro a `develop` con `Closes #101`.

## Objetivo y alcance

Un Cliente verificado envía una pregunta independiente y recibe eventos SSE
con hasta tres recomendaciones de comercios reales, o una abstención segura.
El servidor reserva la cuota antes de consultar herramientas o Groq (RN-31),
limita el bucle y valida los ids antes de transmitir datos (RN-30). El
endpoint se prueba con Groq reemplazado por un doble; la web (#102) y la
evaluación con 20 preguntas reales (#103) quedan para otros tickets.

Fuentes: issue #101, spec #26 (HU-11), RN-15/RN-22/RN-30/RN-31/RN-40,
RNF-04/RNF-08, ADR 0006/0008/0011/0013, `docs/sad.md`, `docs/roles.md`,
`docs/data_model.md`, `docs/stack.md` y el plan de #100.

## Estado actual

- #99 y #100 están en `develop`: embeddings locales `q8`, cuatro
  herramientas Zod de solo lectura, búsquedas con filtros de visibilidad y
  servicios de menú, comercios y reseñas. No hay todavía endpoint del
  asistente ni cliente de Groq.
- `assistant_queries` ya tiene `customer_id`, `question` (1..500), `answer`
  nullable, `tools_used`, `created_at` e índice `(customer_id, created_at
  DESC)`. `answer IS NULL` puede representar una reserva en curso y una
  respuesta no nula una consulta completada. No se prevé migración.
- `apps/api/.env.example` y `docs/stack.md` nombran el proveedor y los
  modelos. Ya se agregó `openai@7.52.0` con autorización, y `loadEnv`
  valida la URL HTTPS, la clave, los identificadores de modelo y la
  diferencia entre el principal y el respaldo. La compatibilidad se
  contrastó con la documentación vigente y tests del SDK con `fetch`
  reemplazado; no se hicieron llamadas reales a Groq.
- `apps/web/vercel.json` ya reescribe `/api/*` hacia Render. #205 comprobó
  el rewrite con el preset Next.js, pero dejó la prueba de SSE real para
  este ticket.

## Decisiones para revisar antes de implementar

1. **Contrato HTTP y permisos.** `POST /api/v1/assistant/queries` devuelve
   `200 text/event-stream` cuando se inicia el stream. El body Zod estricto
   contiene `question` recortada (2..500 caracteres) y `location` opcional,
   validada y usada solo como contexto confiable de las herramientas
   cercanas; no entra en los argumentos visibles para Groq ni se persiste.
   La ruta exige `requireAuth`, `requireRole('customer')` y
   `requireVerified()` antes de reservar. No hay historial ni GET de las
   preguntas guardadas. Registrar el contrato y errores en OpenAPI 3.1.
2. **Reserva persistente y serializada (RN-31).** En una transacción corta,
   bloquear la fila del cliente activo/verificado con `FOR UPDATE`, purgar
   consultas de más de 30 días y reservas vencidas (más de 2 min, frente
   a un deadline de 20 s), contar respuestas del
   día de negocio argentino y de los últimos 60 s, y rechazar si ya hay
   una reserva activa. Solo entonces insertar `answer = NULL`. El conteo
   incluye la nueva reserva para impedir el pedido simultáneo número 21
   o 4; nunca hay llamadas a Groq dentro de la transacción. `complete(id)`
   marca la respuesta antes del evento final; `release(id)` borra la
   reserva ante error o desconexión previa a completar. Una abstención
   entregada **sí** es respuesta y cuenta; un fallo no. `Retry-After` y
   códigos estables distinguen tope diario, por minuto y pedido en curso.
   Un límite adicional de 10/min por IP con `express-rate-limit` protege ante abuso
   aun cuando fallen consultas; no es la cuota diaria del cliente.
3. **Bucle finito.** Una pregunta sin historial; máximo **dos rondas de
   herramientas**, dos llamadas por ronda (cuatro en total), una generación
   final, salida/tokenización acotada y deadline global de 20 s. El
   adaptador `openai` usa `LLM_BASE_URL`, `LLM_MODEL`,
   `LLM_FALLBACK_MODEL` y `LLM_API_KEY` validados al arrancar, timeout/AbortSignal
   y `maxRetries: 0` para evitar reintentos ocultos. Convertir las Zod de
   #100 a JSON Schema; parsear JSON/argumentos como datos no confiables y
   responder a **cada** `tool_call_id`, incluso si se excedió el tope.
   Acotar argumentos, resultados visibles al modelo y tamaño acumulado
   del contexto. No se mandan coordenadas, ids de clientes ni datos de
   autores. Ante un error transitorio no-429 del modelo principal, intentar
   una vez el modelo de respaldo dentro del mismo deadline; un 429 de
   Groq no cambia de modelo ni se reintenta (cuota compartida). El comentario
   actual de `.env.example` sugiere respaldo ante saturación: corregirlo
   solo con el permiso requerido para tocar configuración de entorno.
4. **Salida que el servidor puede comprobar (RN-30).** Pedir JSON con
   `answerable` y hasta tres selecciones `{ merchantId, menuItemId?,
   reviewIds? }`; validarlo con Zod. Cada id debe figurar en los resultados
   que se pasaron al modelo y corresponder al mismo comercio; rechazar la
   respuesta entera si hay ids inventados, duplicados o asociaciones
   inválidas. Para "el mejor", ordenar los comercios/productos elegidos
   por su Puntaje ajustado (RN-15), no por el orden del LLM. Tarjetas,
   precio, Puntuación, cantidad de reseñas y enlace `/comercios/:slug`
   salen de la evidencia del servidor, nunca de texto generado. Mensajes
   de presentación y abstención son plantillas breves del servidor: no
   mostrar razones libres con hechos imposibles de validar. Si no hay
   evidencia válida, abstenerse; si una herramienta falla, no disfrazar
   la caída de la base como "no encontré".
5. **SSE y el límite de HTTP.** Validar permiso/body/cuota **antes** de
   enviar headers; un 429 propio devuelve `application/problem+json`. Para
   poder responder HTTP 503 a un 429 inicial de Groq, proponer abrir el SSE
   recién después de que la primera llamada al proveedor haya sido
   aceptada. Luego enviar `status` sin demora, otros `status` de progreso
   y un evento terminal `reply`, `abstention` o `error`, con `id` por
   evento, `Cache-Control: no-store, no-transform`, heartbeat y cierre
   antes de los 120 s del proxy. **Limitación inevitable:** si Groq
   devuelve 429 *después* del primer evento, HTTP ya es 200; enviar un
   evento `error` con `status: 503`, mensaje de saturación y liberar la
   reserva. No afirmar que ese caso tiene HTTP 503. Requiere aprobación de
   esta semántica, o priorizar HTTP 503 siempre a costa del progreso SSE.
   Un primer `status` no equivale a texto de respuesta: medir ambos
   tiempos; #103 evaluará el primer fragmento en 20 preguntas (RNF-04).
6. **Cancelación, fallos y privacidad.** Desconexión, timeout, error de
   herramienta/Groq o SIGTERM abortan el trabajo pendiente, limpian
   listeners/heartbeats y liberan reservas no completadas. No responder
   con una tarjeta parcialmente validada. Después de enviar el evento
   terminal, una desconexión ya no devuelve una respuesta contada; no hay
   atomicidad entre entrega por red y commit, así que "obtuvo respuesta"
   se define como respuesta finalizada y escrita por el servidor. Logs
   con requestId, duración, rondas, herramientas y tokens, nunca texto de
   preguntas/reseñas, vectores, credenciales o coordenadas. La página de
   términos ya nombra a Groq y el procesamiento de consultas; en Fase 4 se
   precisó el envío de la pregunta, las distancias derivadas para búsquedas
   cercanas y la retención real. No existe un directorio `compliance/`
   separado y esto no implica aprobación legal. Antes de habilitar el flujo en
   la interfaz, revisar esta información con el responsable del producto.

## Contrato SSE propuesto

- `status`: `{ phase: "searching" | "generating" | "validating" }`, sin
  datos personales. Solo progreso, no una respuesta ficticia.
- `reply`: `{ message, recommendations }` con 1..3 tarjetas públicas
  construidas por el servidor y sus ids/citas comprobados.
- `abstention`: `{ message: "No encontré eso en Cartio" }`, sin tarjetas.
- `error`: `{ code, message, status, retryAfterSeconds? }` después de
  abrir el stream; es terminal, sin stack/SQL. Antes de abrirlo, los
  errores usan RFC 9457 y su status HTTP real.

Esquemas de body, evento discriminado y tarjeta en `packages/shared` para
que #102 valide cada evento al leer el stream. OpenAPI registra 200
`text/event-stream`, ejemplos, 400/401/403/429/503 y los headers. El
cliente del #102 usará `fetch` + `ReadableStream` con Bearer, no
`EventSource`; este ticket no implementa la pantalla.

## Fases propuestas (corte para revisión entre fases)

### Fase 1 — Contratos, permisos y cuota

- Esquemas Zod compartidos y documentación OpenAPI del endpoint.
- Servicio de cuotas y repositorio propio del asistente: transacción,
  bloqueo por cliente, reserva/complete/release, día RN-40, minuto móvil,
  una a la vez y purga. Reutilizar la tabla existente, sin migración.
- Tests unitarios con reloj fijo para reglas y HTTP (sin sesión, admin,
  email sin verificar, body extra/inválido, 429 con `Retry-After`), más
  integración concurrente en PostgreSQL efímero para 20/día, 3/min,
  pedidos simultáneos, medianoche argentina, fallo/desconexión y purga.
  **Pedir permiso específico antes de ejecutar Testcontainers.**

### Fase 2 — Groq y bucle acotado

- Verificar `openai` v7 con Groq (tool calling, JSON final, abort y
  `max_completion_tokens`) con la documentación vigente y un adaptador
  probado con `fetch` falso. **Permiso recibido** para agregar la dependencia,
  actualizar lockfile y modificar config de entorno; no se editaron `.env`
  ni secretos reales.
- Config tipada, adaptador Groq inyectable, prompt sin historial y
  catálogo JSON Schema desde las herramientas de #100. Dos rondas
  acotadas, mensajes `tool` para cada llamada, topes de tokens/bytes,
  deadline, abort, fallback no-429 y respuesta estructurada.
- Tests con proveedor/herramientas dobles: demasiadas rondas/llamadas,
  JSON inválido, ausencia de resultados, 429, fallback, timeout,
  cancelación, instrucción maliciosa dentro de reseña y prohibición de
  mandar datos personales/ubicación al proveedor. Sin Groq real en CI.

### Fase 3 — Evidencia, respuesta y streaming

- Validación cruzada de ids y pertenencia, orden RN-15, tarjetas del
  servidor y abstención. Tests de ids inventados, comercio desactivado,
  producto no disponible, reseña oculta, asociaciones cruzadas y
  precios/horarios tomados de herramientas, no del modelo.
- Controlador SSE: cuota antes del trabajo, status/error HTTP antes de
  headers, eventos progresivos, heartbeat, backpressure, desconexión y
  release idempotente. Tests HTTP con un adaptador diferido: el primer
  chunk llega **antes** de resolver la operación final, cada evento
  conserva su framing, solo hay un terminal y se aborta al cortar el
  cliente. Simular 429 antes y después de abrir SSE.

### Fase 4 — Cierre y verificación externa

- Actualizar `docs/sad.md`, `docs/data_model.md` si se explicita la
  semántica de reserva con `answer NULL`, `CHANGELOG.md` y el estado del
  plan. Revisar privacidad y documentación de los errores del stream.
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` y
  `npm run format:check`. Sin seed, backfill, migración ni llamadas
  reales a Groq en las suites.
- Probar manualmente en la vista previa del PR con `curl.exe -N` y un
  Bearer de demo: los eventos deben llegar separados antes de finalizar
  la respuesta. El criterio literal en `cartio-dev.vercel.app` requiere
  que el PR se mergee y despliegue en `develop`: registrarlo como
  verificación **posterior al merge**, no marcarlo cumplido desde la
  rama. No tocar `vercel.json` ni despliegue sin un nuevo permiso si el
  proxy bufferiza. La medición del golden set con Groq real es #103.

## Fuera de alcance y riesgos

- No hay pantalla web (#102), historial, preferencias, caché compartida,
  eval real ni golden set (#103), orquestador ni búsqueda web. No se
  cambian las herramientas/embeddings de #99/#100 salvo un ajuste mínimo
  que exija el adaptador.
- El primer evento después de la llamada inicial a Groq puede superar
  3 s, sobre todo con Render dormida: medirlo, no prometer latencia sin
  evidencia. El servidor nunca emite texto libre de respuesta antes de
  validar citas. Se aprobó responder HTTP 503 si Groq falla antes del
  primer evento; después, cerrar con un evento SSE terminal de error
  `status: 503` y liberar la reserva. La latencia del primer fragmento
  validado se mide en el golden set #103.
- La purga al registrar otra consulta deja datos de más de 30 días si
  no hay tráfico: es la regla documentada, no un vencimiento garantizado
  al segundo. Si se exige retención máxima estricta, hace falta una
  tarea programada u otra política, fuera del alcance y con permiso.
- No se hicieron llamadas a Groq real durante la implementación ni las
  verificaciones de Fase 2.

## Estado

- [x] Rama creada desde `origin/develop`, con #100 mergeado.
- [x] Plan escrito para revisión.
- [x] Fase 1 implementada: contrato, política de ruta, cuota persistente y
  tests unitarios.
- [x] Integración de PostgreSQL con Testcontainers: cuatro casos aprobados.
- [x] Fase 2 implementada: adaptador Groq, loop acotado, salida JSON,
  cancelación, deadline y fallback con proveedor/herramientas dobles.
- [x] Fase 2: los 536 tests unitarios de API pasan; también
  `npm run lint`, `npm run typecheck`, `npm run build` y `npm run format:check`.
  No hubo llamadas reales a Groq ni operaciones de base de datos.
- [x] Fase 3 implementada: evidencia y citas verificadas, tarjetas construidas
  por el servidor, abstención segura y SSE con status, heartbeat, backpressure,
  cancelación por desconexión y error terminal. El apagado por `SIGTERM` aborta
  el trabajo y responde 503 antes del stream o con un evento terminal después.
- [x] Fase 3: pasan los 75 tests unitarios focalizados del asistente, los 79
  tests de `@cartio/shared`, el typecheck de API y ESLint de API. No se usaron
  llamadas reales a Groq ni bases de datos.
- [x] Fase 4: documentación de arquitectura, modelo de datos, changelog y
  política de privacidad actualizados. La política ahora aclara el envío de la
  pregunta y las distancias de búsquedas cercanas a Groq, y que la purga de 30
  días ocurre al siguiente uso, no con una tarea programada.
- [x] Fase 4: `npm test` pasó (API: 853 tests y 1 omitido; web: 1057; shared:
  79; scripts: pasó). La integración se ejecutó con Testcontainers temporal;
  no se tocaron Docker Compose ni Supabase.
- [x] Fase 4: `npm run lint`, `npm run typecheck`, `npm run build` y
  `npm run format:check` pasaron. Lint conserva seis warnings preexistentes de
  `<img>` en la web. Los cinco archivos pendientes se formatearon con permiso
  explícito y el chequeo final quedó limpio.
- [x] No se hicieron llamadas reales a Groq ni se ejecutaron migraciones,
  seed o backfill.
- [ ] Verificación manual de SSE con `curl.exe -N` en la vista previa del PR:
  queda para después de abrir y desplegar el PR; no marcarla cumplida desde
  esta rama.
- [x] Fase 3 revisada y aprobación de Fase 4 recibida.
