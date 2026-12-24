# Proceso, observabilidad, seguridad del runtime y tests

## Contexto por request (AsyncLocalStorage)
```ts
// Ejemplo (no existe en el repo): apps/api/src/lib/request-context.ts
import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestHandler } from 'express';

export type RequestContext = Readonly<{ requestId: string; userId?: string }>;
export const requestContext = new AsyncLocalStorage<RequestContext>();

export const contextMiddleware: RequestHandler = (req, _res, next) => {
  requestContext.run({ requestId: String(req.id) }, next); // run, nunca enterWith
};

// logger: cada línea lleva el requestId sin pasarlo a mano
export const logger = pino({
  mixin: () => requestContext.getStore() ?? {},
  redact: { paths: ['*.password', '*.contrasena', '*.token', '*.authorization', 'req.headers.cookie'], censor: '[redactado]' },
});
```
El contexto no viaja solo a tareas diferidas: si algo se procesa después, guardá el `requestId` en la fila o el mensaje.

## Métricas del runtime
```ts
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

const delay = monitorEventLoopDelay({ resolution: 20 });
delay.enable();
let eluPrevious = performance.eventLoopUtilization();

setInterval(() => {
  const now = performance.eventLoopUtilization();
  const elu = performance.eventLoopUtilization(now, eluPrevious);
  eluPrevious = now;
  logger.info({
    eventLoopP99Ms: delay.percentile(99) / 1e6,
    elu: elu.utilization,
    heapUsed: process.memoryUsage().heapUsed,
  }, 'runtime');
  delay.reset();
}, 60_000).unref(); // unref: no impide que el proceso termine
```

| Métrica | Alerta orientativa | Indica |
|---|---|---|
| Event-loop delay p99 | > 100 ms sostenido | CPU en callbacks, APIs sync, cadenas de microtareas, GC |
| ELU | > 0,8 sostenido | Proceso saturado aunque la CPU media parezca baja |
| Heap usado / límite | > 85 % | Fuga o límite mal dimensionado |
| Latencia p95/p99 por ruta | Según el objetivo del endpoint | — |

Sin servicios pagos de APM: logs JSON en la consola de Render. OpenTelemetry es opcional y requiere confirmar dependencias.

## Errores
| Tipo | Ejemplos | Tratamiento |
|---|---|---|
| Esperado | Validación, no encontrado, conflicto de RN | Error de dominio → RFC 9457 |
| De dependencia | Timeout de Groq, base caída | error con `cause` → `ApiError` 503 (o fallback seguro); `DependencyError` es patrón opcional |
| De programación | `undefined` inesperado, invariante rota | No se oculta: 500, log y fix |
| Fatal | `uncaughtException`, rechazo sin manejar | Log + terminar; Render reinicia el proceso |

Fallback siempre seguro: si falla la verificación de permisos, se niega (fail closed). Nunca se abre la autorización.

## Apagado ordenado
El código está en `express-backend-engineering` (`server.ts`). Lo esencial:
1. Marcar "apagando": `/api/health/ready` responde 503.
2. `server.close()` y esperar las requests en curso; `closeIdleConnections()`.
3. Cerrar el pool de PostgreSQL.
4. Un timeout de salida forzada, menor que el período de gracia de Render.
5. No registrar un `unhandledRejection` que solo loguee: desactiva la terminación por defecto.

## Configuración y seguridad del runtime
- Entorno validado con Zod al arrancar (`js-project-configuration`). `--env-file-if-exists` solo en desarrollo.
- Permission Model (`node --permission --allow-fs-read=… --allow-net`): defensa en profundidad, no sandbox. Probalo primero en local; nada de `--allow-child-process` si no se usa.
- Comandos externos: `spawn(bin, args, { shell: false })` con argumentos validados. Nunca `exec` con input.
- Rutas de archivos derivadas del usuario: preferí IDs lógicos. Si no queda otra, `path.resolve` y verificar que quede dentro de la raíz.
- Prototype pollution: validar con esquema y nunca hacer merge profundo de input. `Object.create(null)` para diccionarios con claves externas.
- Validar no es sanitizar: Zod no evita la inyección SQL (consultas parametrizadas de Drizzle), el SSRF ni el XSS.

## Eventos, tareas y escalado
- `EventEmitter` es para eventos locales y efímeros. Lo que tiene que sobrevivir un reinicio va a la base, en la misma transacción que el cambio (outbox).
- Los listeners async de un `EventEmitter` no propagan el rechazo: manejalo adentro.
- Cron: disparador externo + endpoint autenticado + idempotencia + `pg_try_advisory_lock`. Nunca `setInterval` como cron.
- Procesos stateless: lo que vive en RAM se pierde cuando Render duerme la API.
- Los módulos se llaman por función (su servicio), nunca por HTTP a localhost.

## Tests
| Nivel | Herramienta | Qué cubre |
|---|---|---|
| Servicios y reglas | Vitest | Funciones puras y servicios con repositorio falso y reloj fijo |
| HTTP | Supertest | Validación, límites, errores, headers |
| Integración | Testcontainers | PostgreSQL real (PostGIS + pgvector) |
| Runtime | Vitest | Abort por desconexión, timeout de Groq, `mapLimit` que cancela, apagado con requests en curso |

- Timers falsos (`vi.useFakeTimers()`) para backoff, TTL, el vencimiento de 60 s del QR (RN-03) y timeouts.
- Esperá cada promesa en los tests: un test que no hace `await` pasa aunque la aserción falle después.
- Antes de optimizar, perfilá: `--cpu-prof` y heap snapshots.

## Antipatrones
"Node es single-threaded" · asumir que todo lo async usa el worker pool · CPU pesada en el event loop · `*Sync` en requests · un `Worker` por request · cargar el modelo de embeddings por request · `Promise.all` sin límite · archivos enteros en memoria · cachés sin límite · `.pipe()` sin manejar errores · regex con input externo · `Promise.race` como timeout sin cancelar · no propagar la desconexión del cliente · promesas flotantes · `forEach`/`map` con async sin esperar · dos promesas creadas y esperadas en serie · `return` sin `await` en un try/catch · executor async en `new Promise` · rechazar con strings · funciones a veces sync y a veces async · async en callbacks void · lógica que depende del orden nextTick/promesas/timers · constructores async · top-level await en módulos importados · `catch (e: any)` · `EventEmitter` como cola durable · `setInterval` como cron · reintentar sin idempotencia · fallback que abre la autorización · estado crítico en RAM · `fetch` sin timeout · seguir vivo tras un error fatal · sin apagado ordenado · `console.log` · `AsyncLocalStorage.enterWith()`.

## Definition of Done
- Operaciones críticas clasificadas como I/O o CPU; sin APIs sync ni CPU pesada en requests.
- Concurrencia acotada, cancelación propagada (cliente + deadline) y memoria acotada.
- Sin promesas flotantes (lint en verde) y `signal` en toda función async con I/O.
- Toda dependencia remota con timeout y respuesta validada.
- Configuración validada al arrancar; fatales que terminan el proceso; apagado ordenado probado.
- Logs JSON con `requestId` y redacción; lag del event loop medido.
- Tests de abort, timeout y apagado, además de los funcionales; `npm test`, `lint` y `typecheck` en verde.
