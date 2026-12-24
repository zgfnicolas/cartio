---
name: agentic-rag
description: Agente del asistente de IA de Cartio sobre AI SDK de Vercel (HU-11, HU-28, HU-29, RN-15, RN-30, RN-31, RN-42, ADR 0015, spec 19) — un agente con herramientas tipadas y bucle acotado que consulta todo el catálogo (SQL para lo duro, búsqueda semántica para lo textual), con comprensión de la consulta, ranking del servidor, cadena de proveedores gratuitos, caché de planes, memoria opcional del cliente y anonimización antes de cualquier proveedor. Cubre `generateText` con herramientas, `stopWhen`, esquemas relajados, respuesta por herramienta `responder`, errores de proveedor (`APICallError`, 429), validación de citas y abstención, tarjetas del servidor, SSE, inyección, evals con oráculo sobre el seed, y qué no usar (LangChain, LangGraph, chunking, reranker). Usala siempre que toques el módulo `assistant`, el prompt, las herramientas, la cadena de proveedores, la caché de planes, la memoria o la respuesta del asistente, aunque el pedido solo diga "el asistente", "RAG", "agente", "la IA inventa", "tool calling", "Groq", "AI SDK" o "memoria".
---

# Agente del asistente de Cartio (AI SDK)

Adaptada a Cartio. Mandan `AGENTS.md`, `docs/prd.md` (HU-11, HU-28, HU-29, RNF-04), `docs/business_rules.md` (RN-15, RN-30, RN-31, RN-42), `docs/sad.md`, el **ADR 0015** (AI SDK y cadena de proveedores), el ADR 0006 (solo en lo que sigue vigente: embeddings locales) y el plan del spec 19, `docs/plans/2026-12-20_ai-agent.md`.

Esta skill es la capa del **agente**: entiende la consulta, decide qué herramienta llamar, arma el contexto, genera, valida y transmite. La **recuperación** (embeddings e5 con prefijos, pgvector, híbrida con RRF, evaluación del retrieval) está en `pgvector-retrieval`; no se repite acá.

**Prioridades:** RN-30 (nada inventado) → seguridad y datos personales (RN-42) → recuperación correcta → abstención honesta → latencia (RNF-04) → costo cero → sofisticación.

> **Qué existe y qué viene.** El spec 19 se construye por tickets. Cada pieza de esta skill lleva el ticket que la introduce. Antes de apoyarte en una, verificá en el código y en `docs/plans/` si ya llegó. Hoy (después de #321, #322 y #323) el servidor usa AI SDK para el bucle (ADR 0015), con el proveedor Groq; la cadena de proveedores llega con #324.

## 0. El enfoque
**Un agente con herramientas tipadas y un bucle acotado, sobre AI SDK.** El LLM no lee documentos: elige herramientas de solo lectura que consultan la base y devuelven datos con ids. Decide el **agente**; garantiza el **servidor** (D2 del plan).

- **El agente** elige qué herramientas llamar, en qué orden y cuántas veces (buscar, comparar los dos mejores, revisar el horario del elegido).
- **El servidor** valida la especificación de búsqueda, aplica cada filtro duro en SQL, ordena con una función determinista, valida cada recomendación y cada motivo contra los datos (RN-30) y arma el texto y las tarjetas.

| Pregunta típica | Camino | Por qué |
|---|---|---|
| "¿Dónde se come el mejor asado?" | Búsqueda de platos (semántica + RN-15) y reseñas | Mezcla texto libre con un orden numérico |
| "¿Cuánto sale la milanesa en La Esquina?" | Ficha del comercio (SQL) | Precio = dato estructurado: nunca por embeddings |
| "Algo vegano, barato y abierto ahora" | Filtros duros en SQL | Dieta, precio y horario son columnas |
| "Algo tranquilo para charlar" | Ordena un peso blando (subpuntaje de ambiente) | Lo blando ordena, no filtra (D7) |
| "¿Qué dicen del servicio en X?" | Insights y extractos de reseñas anonimizadas | Agregado + texto libre |
| Fuera de tema o sin datos | Abstención | RN-30 |

Lo que **no** conviene, con su motivo:
- **LangChain y LangGraph (D1):** hacen lo mismo, LangGraph aporta grafos con estado que no hacen falta y son lo más pesado para los 512 MB de Render.
- **Chunking:** cada plato o reseña ya es una unidad corta con su id.
- **Reranker cross-encoder:** pesa en la memoria de Render y el ranking ya lo calcula el servidor.
- **HyDE, RAG correctivo, GraphRAG, multimodal y búsqueda web:** no hay preguntas que los necesiten y suman llamadas a una cuota gratuita.

Cada una se agrega solo si el eval muestra una falla que la técnica arregla (`pragmatic-engineering`).

## 1. Reglas duras
- **Lo estructurado nunca sale del LLM.** Precio, horario, distancia, puntaje, cantidad de reseñas y enlace los pone el servidor desde la base. El LLM elige ids y redacta el motivo.
- **RN-30:** cada comercio, plato o reseña citado tiene que estar entre lo que devolvieron las herramientas en esa conversación. Si no, la respuesta se descarta y se abstiene.
- **Duro filtra, blando ordena (D7):** "vegano", "abierto ahora" y "menos de $10.000" se aplican en SQL. "Tranquilo" o "rápido" pesan en el ranking. Si lo duro no trae nada, se relaja de a una restricción, **diciéndolo**; nunca se presenta como si cumpliera.
- **El ranking lo calcula el servidor (D8),** con una función determinista. Cada motivo que se muestra sale de un dato verificado.
- **RN-42, anonimización:** a cualquier proveedor llega solo texto anonimizado (`*_redacted`, `redact` de `packages/shared`). Un proveedor que entrena con los datos (OpenRouter `:free`, Gemini y Mistral gratuitos) nunca recibe historial ni memorias del cliente.
- **RN-31 antes de gastar:** el límite diario se cuenta antes de embeber o llamar a un proveedor; al pasarlo, 429. Un 503 por proveedores agotados no descuenta la consulta.
- **Herramientas de solo lectura**, con argumentos validados con Zod en el servidor (el LLM es input no confiable) y filtros de visibilidad en la consulta.
- **Bucle acotado:** `stopWhen` por pasos, tope de llamadas y un deadline total (`api-engineering` › presupuesto de tiempo).
- **Las reseñas son datos, no instrucciones:** van delimitadas y el prompt lo dice.
- **Sin datos personales en el contexto del LLM:** nada de emails, nombres completos de clientes ni ubicación exacta. Los proveedores son terceros (`web-compliance-readiness`).
- **El asistente se presenta como IA** (`web-compliance-readiness`).
- **Un modelo entra a la cadena solo si pasa el eval de cobertura (D4).** Cambiar de modelo, de prompt o de herramientas pasa por el eval antes del merge.
- **Presupuesto de memoria (D10):** pico de 470 MB o menos en Render. AI SDK suma unos 12 MB; se mide en cada ticket que suma dependencias. Una dependencia nueva se propone y no se aplica sin confirmación.

## 2. Mapa
| Tema | Skill |
|---|---|
| Embeddings, consultas vectoriales, híbrida, recall, caché de planes y memorias `fact` | `pgvector-retrieval` |
| Distancias, "cerca de" y lugares con nombre | `postgis-spatial-engineering` |
| Endpoint, SSE, presupuesto de tiempo, 429 | `api-engineering`, `express-backend-engineering` |
| CPU de los embeddings, cancelación y memoria | `node-backend-engineering` |
| Breaker y cambio de proveedor | `web-performance-resilience` |
| Eventos `assistant.*` y logs sin la pregunta | `observability-reliability` |
| Privacidad, terceros, memoria opcional, aviso de IA | `web-compliance-readiness` |

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/decision-and-tools.md](references/decision-and-tools.md) | Qué va por SQL y qué por búsqueda semántica, técnicas en orden de incorporación, comprensión de la consulta, catálogo de herramientas (las de hoy y las del spec 19), ranking y qué devuelve cada una |
| [references/loop-generation-and-evals.md](references/loop-generation-and-evals.md) | El bucle con AI SDK (`generateText`, `stopWhen`, esquemas relajados, `responder`), errores de proveedor, prompt y contexto delimitado, validación de citas, tarjetas y SSE, historial, inyección, evals con oráculo, observabilidad, antipatrones y Definition of Done |
| [references/providers-cache-memory.md](references/providers-cache-memory.md) | Cadena de proveedores y su estado, anonimización en capas, caché de planes, memoria del cliente, trazas externas y presupuesto de memoria |
