---
name: system-design
description: Diseño de sistemas aplicado a Cartio — método para diseñar una feature o un cambio de arquitectura y defender la decisión (requisitos funcionales y no funcionales con números, estimación con la escala real, API, modelo de datos, diagrama, puntos difíciles, qué se rompe y qué pasa si cae cada pieza, trade-offs) y ADR con la plantilla del repo; los bloques que usa (Vercel, Render, Supabase con PostGIS y pgvector, Storage, SSE, Groq) y cuándo harían falta los demás (Redis, colas, réplicas, microservicios); consistencia por operación según las RN; idempotencia, outbox y efectos después del commit; etapas de evolución con disparadores medidos; y casos resueltos de Cartio (QR rotativo, asistente, cerca tuyo, fotos de reseñas, canje). Usala siempre que se diseñe una feature que cruza módulos o servicios, se evalúe una tecnología o una pieza nueva de infraestructura, se escriba un ADR o se pregunte "¿cómo lo armamos?", "¿esto escala?" o "¿qué pasa si se cae X?".
---

# Diseño de sistemas en Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `docs/prd.md`, `docs/sad.md`, `docs/business_rules.md`, los ADR en `docs/adr/` y el plan activo en `docs/plans/`.

Esta skill da el método y las decisiones; la implementación se deriva:
- cuánta complejidad vale la pena: `pragmatic-engineering`;
- caché y resiliencia: `web-performance-resilience`;
- capas y transacciones: `layered-architecture`;
- tablas, índices y concurrencia: `postgresql-engineering`;
- contrato HTTP: `api-engineering`;
- logs y operación: `observability-reliability`.

**Prioridades:** requisitos correctos → integridad de sellos, canjes y reseñas → seguridad → disponibilidad para la demo → rendimiento → costo cero → simplicidad operativa.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Forma | Monolito modular: una API Express con módulos en capas (ADR 0008) y una PWA React. Etapa 1 de la evolución |
| Infraestructura | Vercel (web), Render (API de prueba y de producción, gratuitas), Supabase (PostgreSQL 17 con PostGIS y pgvector, Storage), Groq, Mailjet (ADR 0005: Render gratuito bloquea SMTP) |
| Sin | Tareas en segundo plano: lo que vence se calcula al consultar (docs/sad.md). Sin Redis, colas ni réplicas |
| Escala | La demo: 15 comercios, 20 clientes, unas 200 reseñas (docs/prd.md). Equipo de 4 personas, 3 semanas |

## 1. Reglas duras
- No se diseña sin requisitos no funcionales con números, aunque sean supuestos explícitos.
- Toda decisión nombra el trade-off que acepta y la señal que haría revisarla.
- Cada operación declara su consistencia. Las RN de sellos, canjes y reseñas exigen consistencia fuerte en PostgreSQL; un listado puede tolerar datos de hace un minuto.
- Toda llamada de red tiene timeout; todo reintento tiene backoff y tope; todo lo reintentable es idempotente.
- Nada de "escribir en la base y además avisar afuera" sin pensar qué pasa si falla lo segundo: los efectos externos van después del commit, y si no pueden perderse, con outbox.
- La API no guarda estado entre requests fuera de PostgreSQL (Render la duerme y la reinicia).
- La autorización se hace en la API, por objeto, en cada servicio (docs/roles.md).
- Se empieza por lo más simple que cumple y se planifica la etapa siguiente con su disparador. Una pieza nueva de infraestructura es un ADR y requiere confirmación.

## 2. Método
| Paso | Salida |
|---|---|
| 1. Requisitos | Funcionales (historias del PRD), no funcionales con números, fuera de alcance |
| 2. Estimación | Pedidos por minuto en el pico, filas al final del curso, tamaño de lo que se guarda. Con la cuenta visible |
| 3. API | Endpoints con request y response, paginación, idempotencia y errores (`api-engineering`) |
| 4. Modelo de datos | Tablas, claves, constraints que imponen las RN, índices desde las consultas |
| 5. Diagrama | Quién llama a quién: navegador → Vercel → Render → Supabase / Groq / Mailjet |
| 6. Puntos difíciles | Los 2 o 3 que deciden si funciona: concurrencia, consistencia, latencia de una dependencia |
| 7. Fallos | Qué pasa si cae cada pieza y qué se rompe primero a 10× |
| 8. Cierre | Trade-offs, alternativas descartadas, ADR y disparador de la siguiente etapa |

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/method-and-building-blocks.md](references/method-and-building-blocks.md) | Estimaciones con la escala de Cartio, disponibilidad compuesta de los servicios gratuitos, bloques que se usan y cuándo harían falta los demás, comunicación, consistencia, IDs, idempotencia y outbox, etapas de evolución, plantilla de ADR |
| [references/cartio-cases.md](references/cartio-cases.md) | Diseños resueltos (QR rotativo, asistente, cerca tuyo, fotos de reseñas, canje), antipatrones y Definition of Done |
