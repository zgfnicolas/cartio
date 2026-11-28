---
name: web-performance-resilience
description: Rendimiento y resiliencia del backend de Cartio con servicios gratuitos — mapa de caché por recurso (ficha y menú públicos con Cache-Control y ETag, listado y mapa, nunca sellos, canjes ni permisos), caché en memoria acotada que se pierde cuando Render duerme, invalidación después del commit, single-flight contra estampidas; mapa de resiliencia por dependencia (PostgreSQL de Supabase, Groq, Supabase Storage, Gmail SMTP, tiles de OpenStreetMap) con deadline del request, timeout por intento, reintentos solo idempotentes con backoff y jitter, breaker mínimo, concurrencia acotada y fallbacks que nunca mienten; 503 antes de saturar; orden para optimizar y pruebas de carga locales. Usala siempre que algo de la API ande lento, se proponga cachear algo, una dependencia externa falle o tarde, se diseñe un fallback, o se quiera medir cuánto aguanta, aunque el pedido solo diga "tarda", "cacheá esto", "se cayó Groq", "timeout" o "¿cuánto aguanta?".
---

# Rendimiento y resiliencia en Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `docs/sad.md`, los ADR 0005 y 0006 y el plan activo en `docs/plans/`.

Esta skill arma los **mapas** de caché y de dependencias y decide qué se cachea y qué se degrada. El código de cada pieza vive en otras skills:
- caché HTTP, ETag, idempotencia, presupuesto de tiempo y `callExternal`: `api-engineering` (`references/resources-and-resilience.md`);
- event loop, cancelación con `AbortSignal`, worker threads y memoria: `node-backend-engineering`;
- caché del front, TanStack Query y la API dormida: `web-rendering-performance`;
- queries, índices y `EXPLAIN`: `postgresql-engineering`.

**Prioridades:** correctitud de sellos, canjes y permisos → disponibilidad de los flujos de la demo → latencia p95 → costo cero → elegancia.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Infraestructura | Una instancia gratuita de Render (duerme a los 15 min, memoria chica), Vercel para la web, Supabase para PostgreSQL y Storage |
| Sin | Redis, CDN propia para la API, colas ni réplicas. No se agregan sin un ADR y confirmación |
| Dependencias de la API | PostgreSQL (pooler de Supabase), Groq, Supabase Storage, Gmail SMTP. El navegador habla directo con las tiles de OpenStreetMap y con Storage por URL firmada |
| CPU en el proceso | Embeddings locales (multilingual-e5-small, ADR 0006) y argon2 |

## 1. Reglas duras
- **Nunca se cachea ni se sirve viejo** lo que decide una regla: sellos, visitas, canjes, tokens QR, sesiones y permisos. Toda respuesta con datos de un usuario lleva `Cache-Control: no-store` (docs/sad.md).
- Toda entrada de caché define clave, TTL, invalidación y qué pasa si no está. La invalidación va **después del commit**, nunca antes.
- Toda llamada de red tiene timeout, y el request tiene un deadline que se reparte entre sus dependencias.
- Solo se reintenta lo transitorio y lo idempotente (o con `Idempotency-Key`), con backoff, jitter y tope. Hay un solo nivel de reintento en la cadena.
- Los fallbacks degradan sin mentir: nunca un "sello sumado" o un "canje listo" falso. Si falla un permiso, se niega.
- Nada de CPU pesado en el event loop.
- Que algo es "más rápido" se afirma con una medición (p95 en logs, `EXPLAIN ANALYZE`, una prueba de carga), no con intuición.
- Una librería de resiliencia (cockatiel, opossum), de caché (lru-cache) o de carga (k6, autocannon) es una dependencia o herramienta nueva: proponela.

## 2. Antes de cachear u optimizar
1. ¿Dónde se va el tiempo hoy? Mirá el log con la duración por request y por consulta.
2. ¿El dato es público o de un usuario, y cuánto tiempo puede estar viejo?
3. ¿Se arregla con una query o un índice antes que con caché?
4. Si se cachea: ¿en qué capa, con qué clave, cómo se invalida y qué pasa cuando Render duerme y la caché se vacía?
5. ¿Qué dependencias toca el request, con qué deadline, timeout, reintento y fallback?
6. ¿Qué se puede degradar y qué nunca se puede fingir?
7. ¿Cómo se mide que funcionó?

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/cache-map.md](references/cache-map.md) | Qué se cachea en Cartio y en qué capa, headers por recurso, caché en memoria con single-flight, invalidación post-commit, seguridad de la caché |
| [references/dependency-map.md](references/dependency-map.md) | Deadline, timeout, reintentos, breaker y fallback por dependencia; concurrencia acotada; rechazo con 503; payloads; orden de optimización; pruebas de carga; antipatrones y Definition of Done |
