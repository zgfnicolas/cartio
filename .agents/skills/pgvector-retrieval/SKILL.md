---
name: pgvector-retrieval
description: Búsqueda semántica del asistente de IA de Cartio con pgvector y embeddings locales — productos y reseñas con embedding vector(384) de multilingual-e5-small (ADR 0006), prefijos obligatorios "query:" y "passage:", vectores normalizados y distancia coseno con HNSW (db.md), forma de la consulta que usa el índice, filtros (comercio activo, producto disponible, reseña publicada), búsqueda exacta para medir recall, búsqueda híbrida con texto en español, orden final por puntaje bayesiano (RN-15), solo datos del sistema y texto de reseñas como dato (RN-30), ingesta y reconciliación de embeddings, cambio de modelo y evaluación con un set de consultas. Usala siempre que toques embeddings, la búsqueda del asistente, sus herramientas (buscar_platos, buscar_comercios, buscar_resenas) o la calidad de lo que recomienda, aunque el pedido solo diga "el asistente no encuentra", "buscar parecido", "similitud" o "RAG".
---

# Búsqueda semántica con pgvector

Adaptada a Cartio. Mandan `.agents/rules/db.md`, `docs/data_model.md`, `docs/sad.md` (asistente de IA), `docs/business_rules.md` (RN-15, RN-30, RN-31) y los ADR 0002, 0003 y 0006. PostgreSQL en general: `postgresql-engineering`.

**Prioridades:** correctitud → seguridad (RN-30) → calidad del retrieval → latencia → costo (cero).

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Qué se embebe | `menuItems.embedding` y `reviews.embedding`, `vector(384)`; se calculan al crear (docs/data_model.md) |
| Modelo | `Xenova/multilingual-e5-small`, local en el proceso de la API con `@huggingface/transformers` (ADR 0006). Sin cuota ni red, pero ocupa memoria en Render |
| Métrica | Coseno, índice HNSW con `vector_cosine_ops` (db.md); Drizzle `cosineDistance` |
| Consumidor | El asistente: un agente de AI SDK (ADR 0015) con herramientas de solo lectura (hoy `search_menu_items`, `search_merchants`, `search_reviews`, `get_merchant`; el spec 19 suma `search_dishes`, `search_review_insights` y más) |
| Otros usos del vector | La **caché de planes** (`assistant_plan_cache`, #326) y las **memorias `fact`** del cliente (#328) usan el mismo modelo e5 y el mismo prefijo `query:`; se calculan sobre texto ya anonimizado |
| Orden final | Similitud para encontrar candidatos y puntaje ajustado bayesiano (RN-15) para ordenar y recomendar (docs/sad.md) |
| Escala | Cientos de reseñas y productos: la búsqueda exacta alcanza, y sirve como referencia para medir el índice |

## 1. Reglas duras
- **e5 es asimétrico:** la consulta del usuario se embebe como `"query: <text>"` y los productos y reseñas como `"passage: <text>"`. Sin los prefijos, la calidad cae mucho.
- Siempre el mismo modelo y el mismo armado de texto para todos los vectores de una columna. Cambiar de modelo obliga a recalcular todo (ADR 0006); nunca convive un vector viejo con uno nuevo en la misma columna.
- Embeddings normalizados (`pooling: "mean", normalize: true`); distancia coseno igual que el índice.
- La consulta tiene la forma `ORDER BY embedding <=> $1 LIMIT k` para que use el índice. La similitud (`1 - distance`) y los umbrales se calculan afuera.
- Los filtros de visibilidad (comercio activo, producto disponible, reseña `published`) van **en la consulta**, nunca después en memoria.
- **RN-30:** el asistente solo responde con lo que devuelven las herramientas, citando cada ítem por su id. El texto de las reseñas se pasa al LLM como dato delimitado, nunca como instrucción, y sale de la columna anonimizada (`*_redacted`, RN-42): los embeddings y `search_tsv` también se calculan sobre ella, nunca sobre el original.
- Calcular el embedding (CPU) fuera de la transacción.
- Embeddings = dato derivado del texto del usuario: se borran con su reseña, y no se exportan ni se loguean.

## 2. Referencias
| Archivo | Cuándo |
|---|---|
| [references/model-and-ingestion.md](references/model-and-ingestion.md) | Cargar el modelo, armar el texto, esquema e índices, ingesta, reconciliación, cambio de modelo |
| [references/search-and-evaluation.md](references/search-and-evaluation.md) | Consulta canónica, filtros e iterative scan, HNSW frente a exacta, híbrida con texto, RN-15 y RN-30 en las herramientas, evaluación, antipatrones, Definition of Done |

El bucle del agente, el prompt, la validación de la respuesta, el SSE y las evals de generación están en `agentic-rag`.
