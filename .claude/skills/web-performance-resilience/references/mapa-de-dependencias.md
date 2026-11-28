# Mapa de dependencias, carga y medición

## Composición
```
deadline del request (lo que el usuario puede esperar)
└── concurrencia acotada por dependencia (si se llena, rechazo rápido)
    └── reintento (solo transitorio e idempotente, máx. 2, backoff + jitter)
        └── breaker (si la dependencia viene fallando, ni intentar por un rato)
            └── timeout por intento (≤ lo que queda del deadline)
                └── llamada
```
La función `llamarExterno` de `api-engineering` ya implementa deadline, timeout por intento y reintentos con `Retry-After`. Acá se decide qué valores lleva cada dependencia.

## Por dependencia
| Dependencia | Deadline / timeout | Reintento | Si falla | Nunca |
|---|---|---|---|---|
| PostgreSQL (pooler de Supabase) | `statement_timeout` y timeout de conexión del pool (`drizzle-persistence`) | Solo 40001/40P01 en transacciones idempotentes, máx. 2 | 503 con `Retry-After`; el front muestra "reintentá" | Sumar un sello o entregar un canje sin la base |
| Groq (asistente) | ~15 s dentro de un total de ~20 s (presupuesto de `api-engineering`) | 429/502/503/504 respetando `Retry-After`, máx. 2 | Mensaje "el asistente no está disponible"; el resto de la app sigue | Inventar una respuesta (RN-30) |
| Embeddings locales | CPU en un worker; cola acotada | No aplica | Si la cola está llena, 503 | Bloquear el event loop |
| Supabase Storage (URLs firmadas) | 5 s para firmar | Idempotente: máx. 2 | La reseña se publica sin foto o se pide reintentar | Perder el texto de la reseña |
| Gmail SMTP (verificación, recuperación) | 10 s | Máx. 2 con backoff; el token no se reemite por cada intento | "No pudimos enviar el correo, reintentá"; el usuario puede pedir otro | Dar por verificado algo que no se envió |
| Tiles de OpenStreetMap (navegador) | Las maneja Leaflet | — | La lista sigue funcionando sin el mapa | Que el mapa sea el único camino |

## Breaker mínimo (sin dependencias)
Solo vale para Groq, que es lo que se cae seguido con cuota gratuita. Para el resto, timeout + reintento alcanza.
```ts
// apps/api/src/lib/breaker.ts — por proceso; con una sola instancia es suficiente
export function crearBreaker(o: { fallasParaAbrir: number; abiertoMs: number; reloj?: () => number }) {
  const ahora = o.reloj ?? Date.now;
  let fallas = 0;
  let abiertoHasta = 0;
  return {
    async ejecutar<T>(fn: () => Promise<T>): Promise<T> {
      if (ahora() < abiertoHasta) throw new DependencyError("Dependencia no disponible (breaker abierto)");
      try {
        const r = await fn();
        fallas = 0;
        return r;
      } catch (e) {
        if (++fallas >= o.fallasParaAbrir) { abiertoHasta = ahora() + o.abiertoMs; fallas = 0; }
        throw e;
      }
    },
  };
}
// Uso: const groq = crearBreaker({ fallasParaAbrir: 5, abiertoMs: 30_000 }); await groq.ejecutar(() => llamarExterno(...))
```
- Cuenta solo fallas transitorias (timeouts, 5xx, 429). Un 400 por un pedido mal armado es un bug, no una caída.
- Cada apertura se loguea con `warn` (`event: "breaker.abierto"`).
- Con el reloj inyectado se testea sin esperas.

## Concurrencia acotada y rechazo antes de saturar
- Por dependencia: un semáforo simple (ver `node-backend-engineering` › concurrencia acotada) para Groq y los embeddings. Si se llena, 503 inmediato con `Retry-After`, sin cola infinita.
- Por instancia: el plan gratuito de Render es chico. Si las mediciones muestran saturación (event-loop delay alto, memoria al límite), un contador de requests en vuelo que responde 503 a lo no crítico (el asistente) antes que a lo crítico (sumar sello, canjear).
```ts
let enVuelo = 0;
const MAX_EN_VUELO = 100;                     // calibrar con una prueba de carga, no a ojo
app.use((req, res, next) => {
  const critico = req.path.startsWith("/api/v1/visitas") || req.path.startsWith("/api/v1/canjes");
  if (enVuelo >= MAX_EN_VUELO && !critico) {
    return next(new UnavailableError("El servicio está ocupado", 2));   // → 503 + Retry-After: 2
  }
  enVuelo++;
  res.once("close", () => { enVuelo--; });
  next();
});
```
No se agrega mientras no haya una medición que lo pida (`pragmatic-engineering`).

## Payloads
- Listas siempre paginadas por cursor y con límite (`api-engineering`); proyección explícita de columnas (`drizzle-persistence`).
- Las imágenes no pasan por la API: el navegador sube y descarga de Storage con URL firmada.
- Compresión: la hacen Render y Vercel en el borde. Verificá el header `content-encoding` antes de agregar `compression` (sería una dependencia).
- La respuesta del asistente va por SSE: se ve progreso y la desconexión corta la llamada a Groq.

## Orden para optimizar
1. Medir: duración del request y de cada consulta en el log, con el `requestId`.
2. Query e índice: `EXPLAIN (ANALYZE, BUFFERS)` (`postgresql-engineering`).
3. N+1: una consulta con `inArray` en lugar de una por fila.
4. Llamadas externas: en paralelo si son independientes, con el deadline compartido.
5. Payload: menos columnas y páginas más chicas.
6. Caché, según el mapa.
7. Concurrencia y CPU: workers para embeddings y argon2.
8. Infraestructura (otro plan): fuera del alcance de un proyecto gratuito.

## Pruebas de carga
- Siempre contra la API **local** (`npm run dev` + Docker), nunca contra Render, Supabase o Groq: los planes gratuitos tienen cuotas, y una prueba de carga contra Groq gasta la cuota de la demo.
- Herramienta: autocannon (npm) o k6 (binario). Las dos son una dependencia o herramienta nueva: proponela.
- Escenario realista: la mezcla de la demo (listado, ficha, sumar sello, canje), datos variados del seed y tanto la caché fría como la caliente.
- Se reporta p50, p95 y p99, tasa de error y dónde satura (event-loop delay, pool de conexiones).
- Para fallas: simular Groq lento o caído con un fake que demora o tira 503, y comprobar el breaker, el timeout y el mensaje al usuario.

## Antipatrones
- Cachear algo que decide una RN.
- `no-store` olvidado en respuestas con datos de un usuario.
- Caché sin límite, o con una clave que mezcla usuarios.
- Invalidar antes del commit.
- Caché sin medir el hit ratio.
- Llamadas sin timeout, o timeouts sin deadline total.
- Reintentar un `POST` sin `Idempotency-Key`, o reintentar en dos niveles.
- Colas sin límite en lugar de rechazar.
- Un fallback que inventa éxito.
- CPU pesado en el event loop.
- Optimizar sin medir; promedios en lugar de p95.
- Pruebas de carga contra los servicios gratuitos.
- Un keep-alive para que Render no duerma.
- Redis o una CDN "para escalar" sin un problema medido.

## Definition of Done
- Cada recurso nuevo figura en el mapa de caché, con capa, TTL, invalidación y qué pasa si falta; lo de un usuario va con `no-store`.
- Cada dependencia nueva figura en el mapa con deadline, timeout, reintento y fallback, y tiene test de timeout y de caída.
- Ningún fallback finge el éxito de un sello, un canje o un permiso.
- Las mejoras de rendimiento tienen su medición antes y después.
