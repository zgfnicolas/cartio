# Método, bloques y evolución

## Estimar con la escala real
```ts
// La cuenta visible es parte del diseño. Supuestos de la demo; cambialos si cambia el alcance.
const customers = 20;
const visitsPerCustomerPerDay = 2;      // supuesto
const assistantQueriesPerDay = 20;    // límite por usuario (docs/sad.md), en el peor caso
const peakFactor = 10;                  // todos prueban a la vez en la demo

const visitsPerDay = customers * visitsPerCustomerPerDay;                  // 40
const peakAssistantRequests = (customers * assistantQueriesPerDay) / (24 * 60) * peakFactor; // ~2,8 por minuto
const bytesPerEmbedding = 384 * 4;                                        // ~1,5 kB por producto o reseña
const embeddings = 15 * 30 + 200;                                         // productos + reseñas ≈ 650 → ~1 MB
```
Conclusión típica: la base, la CPU y la red sobran. Lo que limita son las cuotas gratuitas (pedidos y tokens por minuto de Groq, envíos de Mailjet, conexiones del pooler de Supabase) y que Render duerme la API. Por eso el diseño se concentra en esos límites, no en "escalar".

### Disponibilidad compuesta
- En serie (todo tiene que andar): Vercel × Render × Supabase. Tres servicios al 99,9 % dan cerca de 99,7 %, y el plan gratuito no promete ni eso.
- Lo que se puede degradar no se encadena: si Groq cae, el asistente falla pero el sello se suma igual. Diseñá para que las dependencias secundarias no estén en el camino de los flujos críticos.

## Bloques que usa Cartio
| Bloque | Para qué | Decisiones clave |
|---|---|---|
| Vercel | Estáticos de la PWA y rewrite de `/api/*` hacia Render | Mismo dominio: cookie propia sin CORS (docs/sad.md) |
| Render | La API, una instancia | Sin estado en memoria que importe; duerme; `SIGTERM` al redeployar |
| PostgreSQL (Supabase) | Fuente de verdad, constraints de las RN | Pooler en modo transacción para la API, conexión directa para migraciones |
| PostGIS | Distancias, geocerca de 150 m (RN-04), viewport del mapa | Cast a `geography` con su índice (`postgis-spatial-engineering`) |
| pgvector | Búsqueda semántica del asistente | HNSW coseno, prefijos e5 (`pgvector-retrieval`) |
| Supabase Storage | Logos, portadas, fotos de reseñas | Subida directa desde el navegador con URL firmada |
| SSE | La respuesta del asistente en vivo | Más simple que WebSockets; la desconexión corta la llamada a Groq |
| Groq | LLM del asistente | Proveedor intercambiable por variables de entorno; cuota gratuita |
| Mailjet (API HTTPS) | Verificación, recuperación de contraseña y bienvenida del dueño | 200 envíos por día; sin dominio propio puede caer en spam |

## Bloques que no usa, y cuándo harían falta
| Bloque | Haría falta cuando… |
|---|---|
| Redis o Valkey | Hay varias instancias de la API y un límite de intentos o una caché tienen que ser compartidos |
| Cola o worker | Una tarea tarda más de lo que un request puede esperar y no se puede calcular al consultar (por ejemplo, reindexar embeddings de todo el catálogo) |
| Réplicas de lectura | Las lecturas saturan la base con índices y consultas ya revisadas |
| WebSockets | Hace falta comunicación bidireccional en tiempo real (hoy SSE alcanza) |
| CDN para la API | Respuestas públicas con mucho tráfico y una medición que lo justifique |
| Microservicios | Equipos que se pisan con deploys o perfiles de carga muy distintos. Con 4 personas, no |
| Búsqueda dedicada (OpenSearch) | Full-text con facetas que PostgreSQL ya no resuelve |

Cada uno de estos es una puerta que se abre con un ADR, una medición y confirmación (`pragmatic-engineering`).

## Comunicación
- **REST** con contrato OpenAPI para todo lo que pide la web (`api-engineering`).
- **SSE** para la respuesta del asistente.
- **Síncrono vs diferido:** en Cartio todo es síncrono dentro del request, salvo los correos, que se mandan después del commit. Si algo necesita más tiempo del que un request soporta, se responde `202` con un recurso de estado (`api-engineering`) antes de pensar en una cola.
- **Webhooks:** Cartio no recibe ninguno hoy. Si llegara uno (de un proveedor de pagos, por ejemplo), va con firma HMAC, ventana anti-replay, idempotencia por id de evento y respuesta rápida.

## Consistencia por operación
| Operación | Consistencia | Cómo |
|---|---|---|
| Sumar un sello (RN-01 a RN-04) | Fuerte | Una transacción; constraint de visita del día; token consumido con `UPDATE ... WHERE used_at IS NULL` |
| Canjear (RN-07, RN-09) | Fuerte | Transacción con `FOR UPDATE` sobre los sellos que vencen antes |
| Publicar una reseña (RN-10, RN-11) | Fuerte | FK a la visita + `UNIQUE` |
| Puntaje bayesiano de un comercio (RN-15) | Puede estar algo viejo | Se calcula al consultar; si se precalcula, con la tolerancia escrita |
| Listado y mapa | Puede tener un minuto | Caché del cliente (TanStack Query) |
| Embeddings de productos y reseñas | Eventual | Se generan al guardar; una reconciliación los completa si faltan (`pgvector-retrieval`) |

## IDs
UUID en todas las tablas (`db.md`). Si un ID aparece en una URL pública (la ficha de un comercio), se prefiere un slug estable (`semantic-html-seo-a11y`). Los IDs no revelan volumen ni orden si son aleatorios; si algún día se usan UUIDv7 por rendimiento de índices, revelan el momento de creación.

## Efectos externos: después del commit
```ts
// El correo sale después de confirmar; si falla, el usuario puede pedir otro
const { user, token } = await deps.db.transaction(async (tx) => deps.repo.register(tx, data));
await deps.email.sendVerification(user.email, token).catch((e) => {
  deps.logger.warn({ event: "mail.failed", kind: "email_verification", errorName: e.name }, "No se envió la verificación");
});
```
- Si el efecto **no puede perderse** (un aviso a un sistema externo del que depende dinero), se escribe en una tabla outbox dentro de la misma transacción y otro proceso lo publica con reintentos. En Cartio no hay un caso así hoy: el correo se puede reenviar.
- Nunca se manda el correo dentro de la transacción: si la transacción se revierte, el correo ya salió.

## Etapas de evolución
| Etapa | Forma | Disparador para pasar |
|---|---|---|
| 1 (hoy) | Monolito modular + PostgreSQL + Storage + servicios gratuitos | Cartio sale del curso con usuarios reales, o una cuota gratuita queda chica de verdad |
| 2 | Plan pago con más de una instancia + Redis para límites y caché compartida + jobs programados | Varias instancias, o tareas que no se pueden calcular al consultar |
| 3 | Réplicas de lectura, worker para embeddings y correos | Lecturas o tareas que saturan, medidas |
| 4 | Extraer un servicio (por ejemplo, el asistente) | Deploy o escalado independientes necesarios, medidos |

Monolito modular bien hecho (módulos que se hablan por sus servicios, nunca por tablas ajenas) es lo que hace barata una extracción futura.

## ADR
Plantilla del repo: `docs/adr/0000-template.md` (Contexto, Opciones consideradas, Decisión, Motivos, Consecuencias). Para una decisión de diseño, el contexto lleva los números del paso 2 y las consecuencias nombran la señal que reabriría la decisión. Si la decisión suma complejidad, sumá las secciones del ADR de complejidad de `pragmatic-engineering`.
