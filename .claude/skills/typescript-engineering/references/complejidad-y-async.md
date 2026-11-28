# Complejidad, estructuras de datos y asincronía

## Elegir la estructura
| Operación | Array | Set | Map |
|---|---|---|---|
| Pertenencia (`includes` / `has`) | O(n) | O(1) | O(1) por clave |
| Buscar por clave | O(n) (`find`) | — | O(1) |
| Insertar o quitar al final | O(1) amortizado | O(1) | O(1) |
| Quitar al inicio (`shift`) | O(n) | — | — |
| Ordenar | O(n log n) (`toSorted`) | — | — |
| Unión, intersección, diferencia | O(n·m) con loops | O(n + m) (`a.union(b)`) | — |

## Patrones O(n²) frecuentes y su reemplazo
```ts
// ✗ O(n·m): búsqueda lineal dentro de un loop
const conComercio = resenas.map((r) => ({ ...r, comercio: comercios.find((c) => c.id === r.comercioId) }));
// ✓ O(n + m): índice previo
const comercioPorId = new Map(comercios.map((c) => [c.id, c]));
const conComercio2 = resenas.map((r) => ({ ...r, comercio: comercioPorId.get(r.comercioId) }));

// ✗ O(n²): el spread copia el acumulador en cada vuelta
const porId = platos.reduce((acc, p) => ({ ...acc, [p.id]: p }), {} as Record<string, Plato>);
// ✓ O(n)
const porId2 = new Map(platos.map((p) => [p.id, p]));

// ✗ O(n·m): includes en un filter
const bloqueados = emails.filter((e) => listaNegra.includes(e));
// ✓ O(n + m)
const negra = new Set(listaNegra);
const bloqueados2 = emails.filter((e) => negra.has(e));

// ✓ O(n): agrupar sin acumuladores manuales
const platosPorCategoria = Map.groupBy(platos, (p) => p.categoriaId);

// ✗ O(n²): shift en una cola
while (cola.length) procesar(cola.shift()!);
// ✓ O(n): índice de lectura
for (let i = 0; i < cola.length; i++) procesar(cola[i]!);

// ✓ Diferencia de conjuntos
const quitados = new Set(idsAnteriores).difference(new Set(idsActuales));
```

Si el dato vive en PostgreSQL, el mejor índice suele ser el de la base: filtrá, paginá y uní en la consulta del repositorio, no en memoria.

## Pasadas, laziness y memoria
- `map().filter().map()` son varias pasadas O(k·n). Está bien para n chico o medio. Para colecciones grandes, iterator helpers lazy:
  ```ts
  const primeros = platos.values().filter((p) => p.disponible).map((p) => p.nombre).take(10).toArray();
  ```
- `flatMap` en lugar de `map().flat()`. `some`, `every` y `find` cortan al encontrar.
- Datasets grandes: cursores o lotes (`for await`) en lugar de cargar todo. Memoria O(lote), no O(n).
- Colección ordenada que se consulta muchas veces: ordenar una vez y buscar con búsqueda binaria.
- Memoizar solo funciones puras y costosas, con caché acotada (LRU o TTL).
- Medí antes de micro-optimizar. Las mejoras grandes vienen de cambiar la complejidad, no de reemplazar `map` por `for`.

## Asincronía
```ts
// Independientes en paralelo, cancelables y con timeout
const signal = AbortSignal.any([req.signal, AbortSignal.timeout(2_000)]);
const [comercio, menu] = await Promise.all([obtenerComercio(id, signal), obtenerMenu(id, signal)]);
```

| Necesidad | API |
|---|---|
| Todas deben completar | `Promise.all` |
| Resultados parciales | `Promise.allSettled` |
| Primer éxito | `Promise.any` (rechaza con `AggregateError` si fallan todas) |
| Timeout o cancelación | `AbortSignal.timeout`, `AbortSignal.any`, y pasar el `signal` hacia abajo |
| Promesa resuelta desde afuera | `Promise.withResolvers()` |
| Pasos dependientes | `await` secuencial |

- Nunca `array.forEach(async …)`: no espera ni propaga errores. Usá `for…of` con `await` (secuencial) o `Promise.all` (paralelo).
- Concurrencia acotada para listas que dependen del input. El helper `mapLimit` sin dependencias está en `node-backend-engineering`; no agregues `p-limit` sin confirmación.
- `@typescript-eslint/no-floating-promises` en error. Fire-and-forget solo como `void p.catch(log)` y nunca para trabajo crítico.
- CPU pesada (hash de contraseñas síncrono, imágenes, parseo masivo) fuera del event loop: usá la versión async de la librería o un worker.
