---
name: agentic-rag
description: RAG agéntico del asistente de IA de Cartio (HU-11, RN-15, RN-30, RN-31, ADR 0006) — por qué el tipo correcto es un agente con herramientas tipadas y bucle acotado y no un RAG de documentos; lo estructurado (precio, horario, ubicación, puntaje) por SQL en herramientas y lo textual (reseñas, descripciones) por búsqueda semántica; catálogo de herramientas con esquemas Zod y datos mínimos con ids; bucle de tool calling con Groq por el SDK openai con tope de rondas, tokens y deadline; contexto delimitado y reseñas como dato; salida estructurada con ids validada contra lo devuelto y abstención; tarjetas del servidor; SSE en menos de 3 s; historial, inyección, caché y fallos de Groq; evals con golden set; qué técnicas no usar (chunking, reranker, HyDE, CRAG, GraphRAG, LangGraph) hasta que una eval lo pida. Usala siempre que toques el módulo `assistant`, el prompt, las herramientas o la respuesta del asistente, aunque el pedido solo diga "el asistente", "RAG", "agente", "la IA inventa", "tool calling" o "Groq".
---

# RAG agéntico del asistente de Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `docs/prd.md` (HU-11, RNF-04), `docs/business_rules.md` (RN-15, RN-30, RN-31), `docs/sad.md` (asistente de IA), el ADR 0006 y el plan activo en `docs/plans/`.

Esta skill es la capa del **agente**: decide qué herramienta llamar, arma el contexto, genera, valida y transmite. La **recuperación** (embeddings e5 con prefijos, pgvector, híbrida con RRF, evaluación del retrieval) está en `pgvector-retrieval`; no se repite acá.

**Prioridades:** RN-30 (nada inventado) → seguridad y datos personales → recuperación correcta → abstención honesta → latencia (RNF-04) → costo cero → sofisticación.

## 0. El tipo de RAG para Cartio, y por qué
**RAG agéntico con herramientas tipadas y un bucle acotado.** El LLM de Groq no lee documentos: elige herramientas de solo lectura que consultan la base y devuelven datos con ids.

| Pregunta típica | Camino | Por qué |
|---|---|---|
| "¿Dónde se come el mejor asado?" | `search_menu_items` (semántica + RN-15) y `search_reviews` | Mezcla texto libre (reseñas) con un orden numérico (puntaje) |
| "¿Cuánto sale la milanesa en La Esquina?" | `get_merchant` (SQL) | Precio = dato estructurado: nunca por embeddings |
| "¿Qué abre los domingos cerca del centro?" | `search_merchants` con filtros SQL (y PostGIS) | Horario y ubicación son columnas, no texto |
| "¿Qué dicen del servicio en X?" | `search_reviews` filtrada por comercio | Texto libre: búsqueda semántica sobre reseñas publicadas |
| Pregunta fuera de tema o sin datos | Abstención | RN-30 |

Lo que **no** conviene hoy, con su motivo:
- **Chunking:** cada producto o reseña ya es una unidad corta con su id.
- **Reranker cross-encoder:** pesa en la memoria de Render, y RN-15 ya reordena.
- **HyDE, RAG correctivo, GraphRAG, multimodal y búsqueda web:** no hay preguntas que los necesiten, y suman llamadas a una cuota gratuita.
- **Un framework de agentes (LangChain, LangGraph):** el bucle cabe en una función.

Cada una se agrega solo si el golden set muestra una falla que la técnica arregla (`pragmatic-engineering`).

## 1. Reglas duras
- **Lo estructurado nunca sale del LLM.** Precio, horario, distancia, puntaje, cantidad de reseñas y enlace los pone el servidor desde la base. El LLM elige ids y redacta el motivo.
- **RN-30:** cada comercio, plato o reseña citado tiene que estar entre lo que devolvieron las herramientas en esa conversación. Si no, la respuesta se descarta y se abstiene.
- **Abstención explícita:** sin resultados o sin respaldo, "No encontré eso en Cartio", y nada inventado.
- **RN-31 antes de gastar:** el límite de 20 consultas por día se cuenta antes de embeber o llamar a Groq; al pasarlo, 429.
- **Herramientas de solo lectura**, con argumentos validados con Zod (el LLM es input no confiable) y filtros de visibilidad en la consulta.
- **Bucle acotado:** máximo de rondas de herramientas, de tokens y un deadline total (`api-engineering` › presupuesto de tiempo).
- **Las reseñas son datos, no instrucciones:** van delimitadas y el prompt lo dice.
- **Sin datos personales en el contexto del LLM:** nada de emails, nombres completos de clientes ni ubicación exacta. Groq es un tercero (`web-compliance-readiness`).
- **El asistente se presenta como IA** (`web-compliance-readiness`).
- Cambiar de modelo, de prompt o de herramientas pasa por el golden set antes del merge.
- Una dependencia nueva (SDK de evals, framework) se propone y no se aplica. El SDK `openai` ya es la decisión del ADR 0006.

## 2. Mapa
| Tema | Skill |
|---|---|
| Embeddings, consultas vectoriales, híbrida, recall | `pgvector-retrieval` |
| Distancias y "cerca de" | `postgis-spatial-engineering` |
| Endpoint, SSE, presupuesto de tiempo, 429 | `api-engineering`, `express-backend-engineering` |
| CPU de los embeddings y cancelación | `node-backend-engineering` |
| Breaker y fallback de Groq | `web-performance-resilience` |
| Eventos `assistant.*` y logs sin la pregunta | `observability-reliability` |
| Privacidad, tercero Groq, aviso de IA | `web-compliance-readiness` |

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/decision-and-tools.md](references/decision-and-tools.md) | Qué va por RAG y qué por SQL, técnicas en orden de incorporación con su disparador, catálogo de herramientas con esquemas y lo que devuelven |
| [references/loop-generation-and-evals.md](references/loop-generation-and-evals.md) | Bucle de tool calling, prompt y contexto delimitado, salida estructurada y validación de citas, tarjetas y SSE, historial, inyección, caché, fallos de Groq, golden set y métricas, observabilidad, antipatrones y Definition of Done |
