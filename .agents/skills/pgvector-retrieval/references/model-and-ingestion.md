# Modelo, esquema e ingesta

## Cargar el modelo una sola vez
```ts
// apps/api/src/modules/assistant/assistant-embeddings.ts
import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

let extractor: Promise<FeatureExtractionPipeline> | undefined;

/** Carga única y compartida: el modelo vive en memoria todo el proceso (ADR 0006). */
function getExtractor(): Promise<FeatureExtractionPipeline> {
  extractor ??= pipeline("feature-extraction", EMBEDDINGS_MODEL);   // constante de assistant-embeddings.ts: Xenova/multilingual-e5-small
  return extractor;
}

async function embed(text: string): Promise<number[]> {
  const output = await (await getExtractor())(text, { pooling: "mean", normalize: true });
  return Array.from(output.data as Float32Array);                        // 384 dimensiones
}

export const embedQuery = (question: string) => embed(`query: ${question.trim()}`);
export const embedPasaje = (text: string) => embed(`passage: ${text.trim()}`);
```
- Se carga al arrancar, en segundo plano y después de `listen` (`preload()`, #266); si falla, el primer uso reintenta la carga, y con `EMBEDDINGS_PRELOAD=false` queda solo la carga en la primera consulta. Nunca por request. Al terminar, la API reconcilia por tandas los embeddings en NULL (`assistant-embeddings-reconcile.ts`). Si medís que embeber muchos textos traba el event loop, eso va a un worker (`node-backend-engineering`).
- El texto de entrada se recorta: e5-small admite hasta 512 tokens y lo que sobra se pierde.

## Qué texto se embebe
Una función por entidad, en un solo lugar, para que el texto siempre se arme igual:
```ts
export const menuItemText = (p: { name: string; description: string | null; category: string; tags: string[] }) =>
  [p.name, p.category, p.description ?? "", p.tags.join(", ")].filter(Boolean).join(". ");

export const reviewText = (r: { title: string | null; text: string }) =>
  [r.title ?? "", r.text].filter(Boolean).join(". ");
```
Si cambia esta función, todos los vectores de esa columna quedan desactualizados: hay que recalcularlos (§Cambio de modelo).

## Esquema e índices
```ts
// productos (extracto): embedding nullable mientras se calcula
embedding: vector("embedding", { dimensions: 384 }),
// …
index("ix_menu_items_embedding").using("hnsw", t.embedding.op("vector_cosine_ops")),   // db.md
```
- La dimensión es fija (384). Un vector de otra dimensión es un error de modelo, no algo para adaptar.
- Los filtros de la búsqueda necesitan sus propios índices B-tree (`reviews (status, merchant_id)`, `menuItems (available)`): el índice vectorial no los reemplaza.
- Verificá la versión de pgvector en local y en Supabase (`SELECT extversion FROM pg_extension WHERE extname = 'vector'`). Los iterative scans necesitan 0.8.0 o más.

## Ingesta
- **Crear o editar** un producto o una reseña:
  1. armar el texto;
  2. embeber (CPU, fuera de la transacción);
  3. guardar el embedding en la misma escritura.

  Si el embedding falla, la fila se guarda igual con `embedding` NULL y queda para la reconciliación: una reseña no se pierde porque falló el modelo.
- **Editar el texto** recalcula el embedding. Editar solo el puntaje, no.
- **El seed** calcula los embeddings de los datos de demo, para que el asistente funcione recién instalado.

## Reconciliación (tarea idempotente, disparada desde afuera)
```sql
-- pendientes de embedding
SELECT id FROM reviews WHERE embedding IS NULL AND status = 'published';
SELECT id FROM menuItems WHERE embedding IS NULL;
```
La tarea procesa por lotes chicos, con `pg_try_advisory_xact_lock` para no correr dos veces a la vez, y registra cuántos completó y cuántos fallaron.

## Cambio de modelo o del armado de texto
Con el volumen de Cartio, el camino simple es:
1. Probar el modelo nuevo contra el set de evaluación (busqueda-y-evaluacion.md) en local.
2. Si mejora y la dimensión es la misma: recalcular todos los vectores con un script, en una ventana sin tráfico (la demo o el seed).
3. Si la dimensión cambia: es una migración (columna `vector(n)` nueva + índice nuevo) y requiere confirmación. Se llena en paralelo, se cambia la consulta y después se borra la vieja.

Nunca mezclar vectores de dos modelos en la misma columna, ni dejar la consulta con un modelo y los datos con otro.
