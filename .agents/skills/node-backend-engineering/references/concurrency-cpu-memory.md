# Concurrencia, cancelación, CPU, streams y memoria

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Concurrencia acotada sin dependencias
```ts
// Ejemplo (no existe en el repo): apps/api/src/lib/concurrency.ts
export async function mapLimit<T, R>(
  items: Iterable<T>,
  limit: number,
  fn: (item: T, signal: AbortSignal) => Promise<R>,
  external?: AbortSignal,
): Promise<R[]> {
  const stop = new AbortController();
  const signal = external ? AbortSignal.any([external, stop.signal]) : stop.signal;
  const it = items[Symbol.iterator]();
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    for (let r = it.next(); !r.done; r = it.next()) {
      signal.throwIfAborted();
      const i = next++;
      try { results[i] = await fn(r.value, signal); }
      catch (e) { stop.abort(e); throw e; } // ante el primer error cancela al resto
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, limit) }, worker));
  return results;
}
```
Para volúmenes que no entran en memoria, iteradores async por páginas (ver asincronia.md).

## Cancelación de punta a punta
```ts
// La desconexión del cliente cancela el trabajo pendiente
export function clientSignal(res: Response): AbortSignal {
  const ac = new AbortController();
  res.once('close', () => { if (!res.writableFinished) ac.abort(new Error('customer_desconectado')); });
  return ac.signal;
}

// En el controlador de la IA: cliente + presupuesto de tiempo
const signal = AbortSignal.any([clientSignal(res), AbortSignal.timeout(20_000)]);
const reply = await service.ask(req.user.id, body.question, signal);
```
- Pasá el `signal` al `fetch`, a los loops largos y a los workers. `Promise.race` con un timer no cancela nada.
- Cada request tiene un presupuesto de tiempo que se reparte entre las dependencias y es más chico que `requestTimeout`.

## Clientes salientes (proveedor de IA, Supabase Storage)
**Proveedor de IA:** va por AI SDK (ADR 0015, desde #323), no con un `fetch` a mano. El timeout y la cancelación se pasan con `abortSignal`, y los reintentos los decide la cadena, no el SDK.
```ts
try {
  const result = await generateText({
    model,                         // del registro de proveedores
    tools, stopWhen, prompt,
    maxRetries: 0,                 // un 429 se informa tal cual: la cadena (#324) decide
    abortSignal: AbortSignal.any([signal, AbortSignal.timeout(remainingMs)]), // siempre un timeout propio
  });
} catch (error) {
  // APICallError trae statusCode, responseHeaders (retry-after) y responseBody: se clasifica y
  // el texto del proveedor es input no confiable (se loguea con tope, nunca al cliente)
  throw toDependencyError(error);
}
```
**Storage y el resto:** `fetch` con `signal` (sin timeout propio, undici espera minutos) y la respuesta de un tercero parseada con Zod, que es input no confiable.

- Reintentos solo en fallas transitorias (429, 502, 503, 504, conexión cortada; en la IA, el reintento y el cambio de proveedor son de la cadena), con backoff + jitter, respetando `Retry-After`, y nunca sobre operaciones que no son idempotentes. Detalle en `api-engineering`.
- Fallback seguro por dominio: si la IA no responde, un mensaje de "no disponible", nunca una respuesta inventada (RN-30).

## CPU: worker threads
- Embeddings (ADR 0006): el modelo se carga **una vez** al arrancar y se reutiliza. Nunca por request.
- Si medís que generar embeddings frena el event loop (lag p99 alto mientras se indexa), movelo a un worker thread creado una vez por proceso, con una cola acotada. Si la cola se llena, `503` + `Retry-After`. Nunca `new Worker()` por request.
- `piscina` es una dependencia nueva: proponela solo si `node:worker_threads` directo se vuelve inmanejable.
- `os.availableParallelism()` no refleja la cuota de CPU de Render: fijá el número de workers en una variable de entorno.
- Un trabajo que tarda minutos o que tiene que sobrevivir un reinicio no va en un worker: va en una tabla de trabajos pendientes en la base, procesada por un disparador externo.

## Streams y backpressure
```ts
import { pipeline } from 'node:stream/promises';
import { Transform, type Readable, type Writable } from 'node:stream';

export async function copyWithLimit(origin: Readable, target: Writable, maxBytes: number, signal: AbortSignal) {
  let seen = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      seen += chunk.length;
      cb(seen > maxBytes ? new PayloadTooLargeError(maxBytes) : null, chunk);
    },
  });
  await pipeline(origin, limit, target, { signal });
}
```
- Siempre `pipeline`: propaga errores, cierra recursos y respeta el backpressure. Nunca `.pipe()` sin manejar errores.
- `for await (const chunk of stream)` también respeta el backpressure.
- Las imágenes no pasan por la API si se puede evitar: URL firmada de Supabase Storage y subida directa desde el cliente.

## Memoria
- La instancia gratuita de Render tiene poca RAM y el modelo de embeddings ya ocupa una parte. Fijá `--max-old-space-size` en torno al 75 % del límite.
- Toda estructura que crece con el tráfico tiene `max` + TTL + expulsión. Un `Map` global sin límite es una fuga. Las cachés en memoria se pierden cuando Render duerme la API: nada que deba persistir vive ahí.
- Listeners: `once` cuando corresponde y removerlos al limpiar. `MaxListenersExceededWarning` es un bug.
- Las closures que capturan `req` en timers o cachés retienen todo el objeto: guardá solo lo necesario.
- Las promesas que nunca se resuelven también retienen memoria: siempre con timeout o `signal`.
- Diagnóstico: `--heapsnapshot-signal=SIGUSR2` en local, y comparar snapshots.
