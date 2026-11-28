# Concurrencia, cancelación, CPU, streams y memoria

## Concurrencia acotada sin dependencias
```ts
// apps/api/src/shared/concurrencia.ts
export async function mapLimit<T, R>(
  items: Iterable<T>,
  limite: number,
  fn: (item: T, signal: AbortSignal) => Promise<R>,
  externo?: AbortSignal,
): Promise<R[]> {
  const parar = new AbortController();
  const signal = externo ? AbortSignal.any([externo, parar.signal]) : parar.signal;
  const it = items[Symbol.iterator]();
  const resultados: R[] = [];
  let siguiente = 0;
  const trabajador = async () => {
    for (let r = it.next(); !r.done; r = it.next()) {
      signal.throwIfAborted();
      const i = siguiente++;
      try { resultados[i] = await fn(r.value, signal); }
      catch (e) { parar.abort(e); throw e; } // ante el primer error cancela al resto
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, limite) }, trabajador));
  return resultados;
}
```
Para volúmenes que no entran en memoria, iteradores async por páginas (ver asincronia.md).

## Cancelación de punta a punta
```ts
// La desconexión del cliente cancela el trabajo pendiente
export function signalDelCliente(res: Response): AbortSignal {
  const ac = new AbortController();
  res.once('close', () => { if (!res.writableFinished) ac.abort(new Error('cliente_desconectado')); });
  return ac.signal;
}

// En el controlador de la IA: cliente + presupuesto de tiempo
const signal = AbortSignal.any([signalDelCliente(res), AbortSignal.timeout(20_000)]);
const respuesta = await servicio.preguntar(req.usuario.id, body.pregunta, signal);
```
- Pasá el `signal` al `fetch`, a los loops largos y a los workers. `Promise.race` con un timer no cancela nada.
- Cada request tiene un presupuesto de tiempo que se reparte entre las dependencias y es más chico que `requestTimeout`.

## Cliente HTTP saliente (Groq, Supabase Storage)
```ts
const res = await fetch(`${env.LLM_BASE_URL}/chat/completions`, {
  method: 'POST',
  headers: { authorization: `Bearer ${env.LLM_API_KEY}`, 'content-type': 'application/json' },
  body: JSON.stringify(payload),
  signal, // siempre: sin timeout propio, undici espera minutos
});
if (res.status === 429) throw new DependencyError('Límite del proveedor de IA', { status: 429 }); // plan gratuito de Groq
if (!res.ok) throw new DependencyError('El proveedor de IA respondió con error', { status: res.status });
const datos = RespuestaLlmSchema.parse(await res.json()); // la respuesta de un tercero es input no confiable
```
- Reintentos solo en fallas transitorias (429, 502, 503, 504, conexión cortada), con backoff + jitter, respetando `Retry-After`, y nunca sobre operaciones que no son idempotentes. Detalle en `api-engineering`.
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

export async function copiarConLimite(origen: Readable, destino: Writable, maxBytes: number, signal: AbortSignal) {
  let vistos = 0;
  const limite = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      vistos += chunk.length;
      cb(vistos > maxBytes ? new PayloadTooLargeError(maxBytes) : null, chunk);
    },
  });
  await pipeline(origen, limite, destino, { signal });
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
