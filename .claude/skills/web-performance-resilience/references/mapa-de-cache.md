# Mapa de caché

## Capas en Cartio
```
Navegador: assets con hash (inmutables) + TanStack Query en memoria   → web-rendering-performance
  → Vercel: sirve los estáticos; /api/* se reescribe hacia Render (no contar con que cachee la API)
    → API en Render: caché HTTP (headers) + caché en memoria acotada
      → PostgreSQL de Supabase: índices; la "caché" de la base es diseñar bien la query
```
- No hay Redis ni caché compartida entre instancias: hay una sola instancia, y cuando Render la duerme, la memoria se pierde.
- Si alguien propone que Vercel cachee respuestas de `/api/*`, antes verificá en su documentación cómo trata los headers de una respuesta reescrita a un origen externo. Y nunca con datos de un usuario.

## Por recurso
| Recurso | Capa y headers | Invalidación | Si no está o falla |
|---|---|---|---|
| Assets de la web (`/assets/*-hash.js`) | `public, max-age=31536000, immutable` (en Vercel) | Cambia el hash en el nombre | — |
| `index.html` | Sin caché o revalidación siempre | Cada deploy | — |
| Ficha pública y menú de un comercio | `public, max-age=60, stale-while-revalidate=300` + `ETag` → `304` | TTL corto; un cambio del dueño se ve en menos de un minuto | Se lee de la base |
| Listado y mapa (filtros, viewport) | Sin caché HTTP compartida (combinaciones infinitas); TanStack Query en el cliente | — | Se lee de la base con índices (PostGIS) |
| Tipos de comercio, catálogos estáticos | Caché en memoria de la API, TTL largo | Deploy o TTL | Se lee de la base |
| Embedding de una consulta del asistente | Opcional: memoria acotada por texto normalizado | TTL | Se recalcula (CPU) |
| Sellos, visitas, canjes, tokens QR, sesiones, perfil | `no-store`. Nunca en caché | — | — |
| Reseñas de un comercio (lista pública) | `public, max-age=60` + `ETag` si no incluyen datos del que mira | TTL corto | Se lee de la base |

Si una respuesta pública cambia según quién mira (por ejemplo, "tu reseña" marcada), deja de ser pública: `private` o `no-store`.

## Caché en memoria acotada, con single-flight
```ts
// apps/api/src/lib/cache-memoria.ts — sin dependencias; acotada por cantidad y TTL
export function crearCache<V>(opciones: { max: number; ttlMs: number; reloj?: () => number }) {
  const ahora = opciones.reloj ?? Date.now;
  const datos = new Map<string, { valor: V; vence: number }>();
  const enVuelo = new Map<string, Promise<V>>();

  return {
    async obtener(clave: string, cargar: () => Promise<V>): Promise<V> {
      const hit = datos.get(clave);
      if (hit && hit.vence > ahora()) return hit.valor;

      const pendiente = enVuelo.get(clave);
      if (pendiente) return pendiente;                         // single-flight: una sola carga por clave

      const p = cargar()
        .then((valor) => {
          if (datos.size >= opciones.max) datos.delete(datos.keys().next().value!); // saca la más vieja
          const jitter = opciones.ttlMs * 0.1 * Math.random();
          datos.set(clave, { valor, vence: ahora() + opciones.ttlMs + jitter });
          return valor;
        })
        .finally(() => enVuelo.delete(clave));
      enVuelo.set(clave, p);
      return p;
    },
    invalidar(clave: string) { datos.delete(clave); },
  };
}
```
- `Map` mantiene el orden de inserción: borrar la primera clave saca la más vieja. Alcanza para un catálogo chico; si se necesita LRU real, `lru-cache` es una dependencia a proponer.
- Si `cargar` falla, no se guarda nada y el error sube: la próxima llamada reintenta.
- La clave nunca mezcla usuarios. Si un dato depende del usuario, no va a esta caché.
- Se mide: un log `debug` con hit o miss mientras se ajusta. Si el hit ratio es bajo, la caché no sirve y se borra.

## Invalidación después del commit
```ts
// En el servicio: primero la transacción, después la invalidación
const actualizado = await deps.db.transaction(async (tx) => deps.repo.actualizarMenu(tx, comercioId, cambios));
deps.cache.invalidar(`menu:${comercioId}`);   // fuera de la transacción: ya se confirmó
return actualizado;
```
Invalidar antes del commit deja una ventana en la que otro request vuelve a cargar el dato viejo y lo guarda.

## Seguridad de la caché
| Riesgo | Cómo se evita en Cartio |
|---|---|
| Datos de un usuario servidos a otro | `no-store` en todo lo autenticado; ninguna caché compartida con datos por usuario |
| La respuesta depende de un header que no está en la clave | La clave usa solo parámetros validados con Zod; `X-Forwarded-*` no cambia el cuerpo |
| Rutas que "parecen" estáticas (`/api/v1/perfil.css`) | Las rutas inválidas devuelven 404; la API no decide caché por extensión |
| Datos sensibles en memoria más de la cuenta | No se cachean tokens, sesiones ni ubicaciones del cliente |
