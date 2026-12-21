# Modelo asíncrono

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Orden de ejecución
```
Código síncrono current
  ↓ cuando se vacía el stack
queue de process.nextTick   (antes que las promesas, en CommonJS)
  ↓
microtareas (promesas, queueMicrotask)
  ↓
next fase del event loop:
  timers → pending callbacks → poll (I/O) → check (setImmediate) → close callbacks
  (nextTick y microtareas se vacían entre cada callback)
```
```ts
setTimeout(() => log('timeout'), 0);
setImmediate(() => log('immediate'));
Promise.resolve().then(() => log('promise'));
process.nextTick(() => log('nextTick'));
log('sync');
// sync → nextTick → promise → timeout | immediate (en el módulo principal el orden de estos dos no está garantizado)
// En ESM el orden entre nextTick y promesas puede cambiar: nunca escribas lógica que dependa de él.
```
- Una cadena recursiva de promesas o de `nextTick` hambrea al event loop igual que un loop síncrono.
- Para ceder el turno en un loop de CPU largo que no se puede mover a un worker: `await setImmediate()` de `node:timers/promises` cada N iteraciones.
- `queueMicrotask` en código nuevo, en lugar de `process.nextTick`.

## Callbacks
- Convención de Node: callback error-first, llamado una sola vez y siempre de forma asíncrona.
- En código nuevo, APIs con promesas: `node:fs/promises`, `node:timers/promises`, `node:stream/promises`, `events.once`/`events.on`.
- Callbacks heredados: `util.promisify` (con `.bind` si usa `this`) o un wrapper con `new Promise`, y solo en el borde:

```ts
export function whenReady(conn: ConnectionOld, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const clean = () => { conn.off('ready', onReady); conn.off('error', onFail); signal?.removeEventListener('abort', onAbort); };
    const onReady = () => { clean(); resolve(); };
    const onFail = (e: Error) => { clean(); reject(e); };
    const onAbort = () => { clean(); reject(signal!.reason); };
    conn.once('ready', onReady).once('error', onFail);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
```
- Eventos como promesas: `await once(emisor, 'ready', { signal })`.
- Una API es siempre sync o siempre async ("no liberes a Zalgo"): un resultado cacheado también se devuelve como promesa.

## Promesas
- Una promesa se resuelve o se rechaza una sola vez. Los `resolve`/`reject` posteriores se ignoran en silencio, y eso esconde bugs en los wrappers.
- `new Promise(...)` solo para adaptar callbacks o eventos. Nunca `new Promise(async (resolve) => …)`: los errores del executor async no rechazan la promesa.
- Se rechaza siempre con instancias de `Error` (con `cause`), nunca con strings.

| Necesidad | API |
|---|---|
| Todas; falla si una falla | `Promise.all` (+ abortar el resto con `AbortController`) |
| Todas, con el resultado de cada una | `Promise.allSettled` |
| La primera que se cumpla | `Promise.any` + abortar las perdedoras |
| La primera que termine | `Promise.race`, solo cancelando el resto |
| Resolver desde afuera | `Promise.withResolvers()` |
| Normalizar una función sync/async que puede lanzar | `Promise.try(fn)` |
| Recolectar un iterable async acotado | `Array.fromAsync` |

```ts
// ✗ si b rechaza mientras se espera a, ese rechazo queda sin manejar y el proceso termina
const a = getMerchant(id); const b = getMenu(id);
await a; await b;
// ✓
const [merchant, menu] = await Promise.all([getMerchant(id), getMenu(id)]);
```

## async/await
```ts
// ✗ forEach no espera: los errores quedan sin manejar y la función termina antes
menuItems.forEach(async (p) => { await save(p); });
// ✓ secuencial si hay dependencia u orden
for (const p of menuItems) await save(p);
// ✓ paralelo acotado si son independientes
await mapLimit(menuItems, 5, (p, signal) => save(p, { signal }));

// return await dentro de try/catch: sin await, el catch no atrapa el rechazo
async function load(id: UserId): Promise<User> {
  try {
    return await repo.get(id);
  } catch (e) {
    throw new DependencyError('No se pudo cargar el usuario', { id }, { cause: e });
  }
}
```
- Fire-and-forget solo si es intencional, explícito y manejado: `void auditoria.register(e).catch((err) => logger.warn({ err }, 'auditoria_fallida'))`. Nunca para trabajo crítico: un mail de verificación que se pierde es un bug.
- Sin constructores async: una función fábrica que inicializa y devuelve la instancia lista.
- Top-level await solo en el entrypoint (`server.ts`), nunca en módulos que se importan.
- Timers cancelables: `await setTimeout(ms, undefined, { signal })` de `node:timers/promises`.

## Iteradores y generadores async
```ts
// Recorrer comercios por páginas sin cargarlos todos (p. ej., recalcular embeddings)
export async function* allMerchants(signal: AbortSignal): AsyncGenerator<MerchantRow> {
  let cursor: string | undefined;
  do {
    signal.throwIfAborted();
    const page = await repo.listMerchants({ cursor, limit: 200 });
    yield* page.items;
    cursor = page.next;
  } while (cursor);
}
for await (const c of allMerchants(signal)) { /* un break llama a return() y corre los finally */ }
```

## Tipos async
```ts
type Value = Awaited<ReturnType<typeof loadConfig>>;
const results = await Promise.allSettled(ids.map((id) => get(id)));
const ok = results.filter((r): r is PromiseFulfilledResult<Merchant> => r.status === 'fulfilled').map((r) => r.value);
try { await op(); } catch (e: unknown) { if (e instanceof ConflictError) return; throw new DependencyError('Falló', {}, { cause: e }); }
```
- `signal?: AbortSignal` en toda función async que hace I/O.
- `AsyncIterable<T>` en lugar de `Promise<T[]>` cuando el volumen no tiene cota.
- Nada de `any` en `JSON.parse`, en respuestas HTTP ni en la salida del LLM: `unknown` + Zod.

## Lint obligatorio (typescript-eslint con tipos)
```js
rules: {
  '@typescript-eslint/no-floating-promises': 'error',
  '@typescript-eslint/no-misused-promises': 'error',
  '@typescript-eslint/await-thenable': 'error',
  '@typescript-eslint/require-await': 'error',
  '@typescript-eslint/return-await': ['error', 'in-try-catch'],
  '@typescript-eslint/promise-function-async': 'error',
  '@typescript-eslint/only-throw-error': 'error',
  '@typescript-eslint/prefer-promise-reject-errors': 'error',
  '@typescript-eslint/use-unknown-in-catch-callback-variable': 'error',
  'no-async-promise-executor': 'error',
  'no-promise-executor-return': 'error',
}
```
Necesita linting con información de tipos (`projectService`).
