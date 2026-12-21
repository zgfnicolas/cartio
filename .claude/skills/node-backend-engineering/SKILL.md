---
name: node-backend-engineering
description: Usar bien el runtime de Node.js 26 en la API de Cartio — event loop y worker pool de libuv, orden de microtareas, callbacks vs promesas vs async/await, promesas flotantes y callbacks async que nadie espera, iteradores async, I/O vs CPU (embeddings locales, argon2), concurrencia acotada, cancelación con AbortSignal y desconexión del cliente, timeouts de fetch (Groq, Supabase), streams con pipeline y backpressure, memoria acotada en el plan gratuito de Render, AsyncLocalStorage para el requestId, métricas de event-loop delay y ELU, errores fatales, apagado ordenado, Permission Model y lint de promesas. Usala siempre que escribas código async, llames a servicios externos, proceses colecciones o archivos grandes, toques el arranque o el apagado del proceso, o investigues lentitud, fugas de memoria o procesos que se cuelgan.
---

# Runtime de Node.js en el backend

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `docs/sad.md` o `docs/adr/`, mandan esos. Esta skill cubre el runtime y el proceso. HTTP y Express están en `express-backend-engineering`, y npm, entorno y CI en `js-project-configuration`.

**Prioridades:** correctitud → seguridad → resiliencia → observabilidad → rendimiento → escalabilidad → simplicidad.

## 0. Contexto fijo
| Tema | Valor en Cartio |
|---|---|
| Node | 26 LTS (`.nvmrc`), ESM, TypeScript estricto |
| Framework | Express 5 |
| Carga | API REST + agente de IA (AI SDK y cadena de proveedores, ADR 0015) + embeddings locales en memoria (ADR 0006) |
| Despliegue | Render gratuito: una instancia, memoria y CPU chicas; duerme tras 15 min sin tráfico; `SIGTERM` al redeployar |
| Dependencias remotas | PostgreSQL (Supabase), proveedores de IA (Groq y de respaldo), Supabase Storage, Mailjet (API HTTPS; SMTP a Mailpit solo en local) |

## 1. Reglas duras
- Nada pesado de CPU ni APIs `*Sync` en el camino de una request. Si es CPU de verdad, va a un worker thread.
- Ninguna promesa flotante: toda promesa se espera, se devuelve o se maneja de forma explícita (lint en [references/async.md](references/async.md)).
- Nunca funciones `async` en callbacks que nadie espera (`forEach`, `EventEmitter.on`, `setInterval`) sin manejar el rechazo.
- Toda colección de promesas que depende del input va con concurrencia acotada.
- Toda dependencia remota lleva timeout y `AbortSignal`. Si el cliente se desconecta, se cancela el trabajo caro (sobre todo las llamadas a la IA).
- Todo buffer, caché, `Map`, `Set` o lista de listeners que crece con el tráfico tiene límite y política de expulsión.
- Servidor HTTP con `requestTimeout`/`headersTimeout`, `keepAliveTimeout` mayor que el idle del proxy y límite de body.
- Configuración validada antes de aceptar tráfico.
- `uncaughtException` y `unhandledRejection` terminan el proceso después de loguear. Nunca "loguear y seguir".
- `SIGTERM` y `SIGINT` con apagado ordenado y un timeout que fuerza la salida.
- Contexto por request con `AsyncLocalStorage.run()`, nunca `enterWith()`.
- Logs JSON con `pino`, correlación por `X-Request-Id` y sin secretos.

## 2. Clasificar el trabajo
| Trabajo | Ejemplos en Cartio | Estrategia |
|---|---|---|
| I/O | PostgreSQL, proveedor de IA, Storage, Mailjet | async + timeout + concurrencia acotada |
| CPU liviano (< 1–2 ms) | Validación Zod, mapeos, cálculo de sellos | En el event loop |
| CPU pesado | Embeddings de muchos textos, redimensionar imágenes | Worker thread, o hacerlo en otro lado (el cliente redimensiona y Storage guarda) |
| Bloqueante prohibido | `fs.*Sync`, `crypto.*Sync`, `execSync`, regex con backtracking, `JSON.parse` de MB | Versión async, streaming o worker |

`argon2` es async y corre en el worker pool de libuv (4 hilos por defecto, compartidos con `fs`, `dns.lookup` y `zlib`). `UV_THREADPOOL_SIZE` se toca solo si medís saturación.

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/async.md](references/async.md) | Orden de ejecución, callbacks, promesas, async/await, iteradores async, tipos async, reglas de lint |
| [references/concurrency-cpu-memory.md](references/concurrency-cpu-memory.md) | `mapLimit`, cancelación de punta a punta, fetch con timeout, workers, streams, memoria |
| [references/process-and-observability.md](references/process-and-observability.md) | AsyncLocalStorage, métricas del runtime, errores fatales, apagado ordenado, Permission Model, seguridad, tests, antipatrones, Definition of Done |

## 4. Protocolo antes de implementar
¿Es I/O o CPU? · ¿Puede bloquear el event loop o saturar el worker pool? · ¿Qué promesas crea y quién espera cada una? · ¿Secuencial o en paralelo, y con qué límite? · ¿Cuánta memoria como máximo? · ¿Qué timeout tiene? · ¿Se cancela si el cliente se va? · ¿Qué pasa si la dependencia falla? ¿Se puede reintentar sin duplicar? · ¿Qué pasa si corre dos veces, o si el proceso muere después del commit? · ¿Qué estado vive en RAM y se pierde cuando Render duerme la API? · ¿Cómo se observa y cómo se apaga? · ¿Cómo se prueba la falla?
