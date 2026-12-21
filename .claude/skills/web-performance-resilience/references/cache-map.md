# Mapa de caché

## Capas en Cartio
```
Browser: assets con hash (inmutables) + TanStack Query en memory   → web-rendering-performance
  → Vercel: sirve los estáticos; /api/* se reescribe hacia Render (no contar con que cachee la API)
    → API en Render: caché HTTP (headers) + caché en memory acotada
      → PostgreSQL de Supabase: índices; la "caché" de la base es diseñar bien la query
```
- No hay Redis ni caché compartida entre instancias: hay una sola instancia, y cuando Render la duerme, la memoria se pierde.
- Si alguien propone que Vercel cachee respuestas de `/api/*`, antes verificá en su documentación cómo trata los headers de una respuesta reescrita a un origen externo. Y nunca con datos de un usuario.

## Por recurso
| Recurso | Capa y headers | Invalidación | Si no está o falla |
|---|---|---|---|
| Assets de la web (`/_next/static/*`) | `public, max-age=31536000, immutable` (lo pone Next en Vercel) | Cambia el hash en el nombre | — |
| HTML de las pantallas y `sw.js` | Sin caché o revalidación siempre | Cada deploy | — |
| Ficha pública y menú de un comercio | `public, max-age=60, stale-while-revalidate=300` + `ETag` → `304` | TTL corto; un cambio del dueño se ve en menos de un minuto | Se lee de la base |
| Listado y mapa (filtros, viewport) | Sin caché HTTP compartida (combinaciones infinitas); TanStack Query en el cliente | — | Se lee de la base con índices (PostGIS) |
| Tipos de comercio, catálogos estáticos | Caché en memoria de la API, TTL largo | Deploy o TTL | Se lee de la base |
| Embedding de una consulta del asistente | Opcional: memoria acotada por texto normalizado | TTL | Se recalcula (CPU) |
| Sellos, visitas, canjes, tokens QR, sesiones, perfil | `no-store`. Nunca en caché | — | — |
| Reseñas de un comercio (lista pública) | `public, max-age=60` + `ETag` si no incluyen datos del que mira | TTL corto | Se lee de la base |

Si una respuesta pública cambia según quién mira (por ejemplo, "tu reseña" marcada), deja de ser pública: `private` o `no-store`.

## Caché en memoria acotada, con single-flight
```ts
// Ejemplo (no existe en el repo): apps/api/src/lib/memory-cache.ts — sin dependencias; acotada por cantidad y TTL
export function createCache<V>(options: { max: number; ttlMs: number; clock?: () => number }) {
  const now = options.clock ?? Date.now;
  const data = new Map<string, { value: V; expires: number }>();
  const inFlight = new Map<string, Promise<V>>();

  return {
    async get(key: string, load: () => Promise<V>): Promise<V> {
      const hit = data.get(key);
      if (hit && hit.expires > now()) return hit.value;

      const pending = inFlight.get(key);
      if (pending) return pending;                         // single-flight: una sola carga por clave

      const p = load()
        .then((value) => {
          if (data.size >= options.max) data.delete(data.keys().next().value!); // saca la más vieja
          const jitter = options.ttlMs * 0.1 * Math.random();
          data.set(key, { value, expires: now() + options.ttlMs + jitter });
          return value;
        })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, p);
      return p;
    },
    invalidate(key: string) { data.delete(key); },
  };
}
```
- `Map` mantiene el orden de inserción: borrar la primera clave saca la más vieja. Alcanza para un catálogo chico; si se necesita LRU real, `lru-cache` es una dependencia a proponer.
- Si `load` falla, no se guarda nada y el error sube: la próxima llamada reintenta.
- La clave nunca mezcla usuarios. Si un dato depende del usuario, no va a esta caché.
- Se mide: un log `debug` con hit o miss mientras se ajusta. Si el hit ratio es bajo, la caché no sirve y se borra.

## Invalidación después del commit
```ts
// En el servicio: primero la transacción, después la invalidación
const updated = await deps.db.transaction(async (tx) => deps.repo.updateMenu(tx, merchantId, changes));
deps.cache.invalidate(`menu:${merchantId}`);   // fuera de la transacción: ya se confirmó
return updated;
```
Invalidar antes del commit deja una ventana en la que otro request vuelve a cargar el dato viejo y lo guarda.

## Seguridad de la caché
| Riesgo | Cómo se evita en Cartio |
|---|---|
| Datos de un usuario servidos a otro | `no-store` en todo lo autenticado; ninguna caché compartida con datos por usuario |
| La respuesta depende de un header que no está en la clave | La clave usa solo parámetros validados con Zod; `X-Forwarded-*` no cambia el cuerpo |
| Rutas que "parecen" estáticas (`/api/v1/perfil.css`) | Las rutas inválidas devuelven 404; la API no decide caché por extensión |
| Datos sensibles en memoria más de la cuenta | No se cachean tokens, sesiones ni ubicaciones del cliente |
