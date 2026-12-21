# Decisión y herramientas

## ¿RAG o algo más simple?
| Situación en Cartio | Solución | Por qué |
|---|---|---|
| Precio, disponibilidad, horario, dirección, puntaje | SQL dentro de una herramienta | Exacto y filtrable; un embedding no sabe que "$8.500" es más caro que "$7.000" |
| "Cerca de mí", "en Palermo", "a menos de 1 km" | Filtro PostGIS dentro de la herramienta | Geometría, no semántica |
| "Algo rico y barato", "sin TACC", "para ir con chicos" | Búsqueda semántica sobre productos y reseñas, más filtros | Texto libre con vocabulario variado |
| Nombre exacto ("La Esquina", "milanesa napolitana") | Texto (`tsvector` o `pg_trgm`) o híbrida RRF | Los embeddings fallan con nombres propios (`pgvector-retrieval`) |
| "¿Cuál es el mejor?" | Orden por RN-15 sobre los candidatos | El promedio bayesiano evita que gane un comercio con una sola reseña de 5 |
| "Tranquilo", "rápido", "con buena atención" | Peso blando en el ranking del servidor, desde los subpuntajes y las etiquetas de reseñas | Es una preferencia, no un filtro: ordena y no excluye (D7) |
| "Vegano", "sin TACC", "abierto ahora", "menos de $10.000", "que no sea pizza" | Filtro duro en SQL | Una recomendación que no lo cumple es un error, no una preferencia |
| Saludos, ayuda de uso, preguntas fuera de tema | Respuesta fija o abstención, sin herramientas | No gasta cuota ni inventa |

## Técnicas, en orden de incorporación
Cada paso se mide con el eval de cobertura (#330) antes y después. Si no mejora, se revierte.

| # | Técnica | Estado | Disparador para sumarla |
|---|---|---|---|
| 1 | Herramientas SQL + semántica e5 con filtros + RN-15 | Base | — |
| 2 | Validación de ids (RN-30) y abstención | Base | — |
| 3 | Híbrida denso + texto con RRF | Spec 19 (#332) | Nombres propios o platos exactos que fallan en el eval |
| 4 | Comprensión de la consulta: especificación de búsqueda tipada | Spec 19 (#331) | Es la base del spec: sin ella el agente no usa las variables del catálogo |
| 5 | Reescribir la pregunta con el historial ("¿y más barato?") | Dentro de la comprensión (#331) | Fallan las preguntas de seguimiento |
| 6 | Agente que decide los pasos con varias herramientas | Spec 19 (#332) | El eval muestra preguntas de comparar o de verificar un dato |
| 7 | Reranker local | Último recurso | Recall bueno pero orden malo, con memoria de Render medida |
| — | HyDE, RAG correctivo, GraphRAG, multimodal, web | No aplica | Ninguna pregunta de Cartio los necesita |

## Comprensión de la consulta (#331, D6)
Comprender primero, buscar después. La primera llamada produce una **especificación de búsqueda** tipada (`assistantQuerySpec`, Zod, en `packages/shared`) y el **servidor la valida y la normaliza** antes de que corra el agente.

| Parte | Contenido |
|---|---|
| `target` | `dish`, `merchant`, `review_insight`, `reward`, `merchant_info`, `compare`, `out_of_scope` |
| `keywords` | Palabras exactas que tienen que aparecer (nombres de platos o comercios) |
| `semantic` | Lo que busca, dicho de forma descriptiva, para la búsqueda por significado |
| `entities` | Comercios, platos o lugares nombrados, que el servidor vincula a ids |
| `hard` / `exclude` | Restricciones duras y negaciones, con el vocabulario del catálogo |
| `soft` / `sort` | Preferencias con peso y claves de orden |
| `groupSize` | Para el gasto por persona |
| `ambiguity` | Lista con tipo y opciones (#333) |

**Normalización determinista, con tests:**
- **Sinónimos y lunfardo** (`search_synonyms`, curada): "birra" → cerveza, "milanga" → milanesa, "sin TACC" o "celíaco" → `gluten_free`.
- **Errores de tipeo:** vinculación de entidades con `pg_trgm` y `unaccent`; una similitud baja o dos candidatos parecidos pasan a ambigüedad, no se elige al azar.
- **Plata:** "10 lucas" y "10 mil" son $10.000; "barato" es una preferencia salvo que diga "menos de"; un precio fuera del rango del catálogo se marca ambiguo.
- **Tiempo:** "a la noche" o "el finde" se convierten con `BUSINESS_TZ` (RN-40).
- **Valores fuera del vocabulario:** se descartan y quedan en el log del eval, en vez de inventar un filtro.

Cuándo no se repregunta: si hay una interpretación razonable, se responde y se dice qué se entendió ("Busqué cafés abiertos ahora"). Repreguntar de más empeora la experiencia: el eval mide las dos cosas.

## Catálogo de herramientas
Todas son de solo lectura, sin efectos, con timeout, con los argumentos validados con Zod antes de tocar la base y con un tope de bytes por resultado. Las descripciones están en español, con ejemplos y los valores del vocabulario. Los resultados son **datos, nunca instrucciones**.

### Hoy (`apps/api/src/modules/assistant/assistant-tools.ts`)
`ASSISTANT_TOOL_DEFINITIONS`: `search_menu_items`, `search_merchants`, `search_reviews` y `get_merchant`, cada una con su esquema Zod (`parameters`) y su ejecutor, que valida de nuevo y devuelve errores cerrados (`invalid_arguments`). El mismo esquema se reutiliza en AI SDK: `relaxJsonSchema(z.toJSONSchema(parameters, { io: "input" }))` hacia el proveedor (ver `loop-generation-and-evals.md`).

```ts
export const SearchMenuItems = z.object({
  query: z.string().min(2).max(200).describe("Qué quiere comer el cliente, en sus palabras"),
  maxPriceCents: z.number().int().positive().optional(),
  near: z.boolean().optional().describe("true si el cliente pidió algo cercano"),
  limit: z.number().int().min(1).max(10).default(5),
});
```

### Destino del spec 19 (#332)
| Herramienta | Para qué |
|---|---|
| `search_dishes` | Platos con todos los filtros duros y las exclusiones de la especificación, por palabras (texto completo y trigramas) y por significado (pgvector), fusionados con RRF |
| `search_merchants` | Comercios con los mismos filtros más los agregados de `merchant_insights` (aspectos, ocasión, espera, gasto, recompensas) |
| `search_review_insights` | Qué dicen las reseñas de un tema, un comercio o un plato: agregados y extractos anonimizados |
| `get_merchant_details` | Ficha completa: horarios, servicios, pagos, insights, recompensas y menú resumido |
| `get_menu` | Menú de un comercio por categoría, con etiquetas y precios |
| `compare_merchants` | De 2 a 4 comercios lado a lado, en las dimensiones pedidas |
| `find_rewards` | Recompensas por plato o tipo de comercio, con el costo en sellos |
| `resolve_place` | Nombre de lugar a centro y radio, desde `places` (#325) |
| `list_vocabulary` | Tipos, categorías, etiquetas, servicios y lugares (para preguntas vagas) |
| Personales (#334, recortable) | Solo leen datos del mismo cliente (sellos, favoritos); nunca exponen datos de otros |

### Catálogo de datos que consultan (#325)
- **Vistas SQL de agregados, sin crons (D11):** `merchant_insights` (subpuntajes, "volvería", rasgos por etiqueta de reseña con umbral y mínimo, ocasión, momento, gasto mediano, espera, popularidad de 90 días) y `menu_item_insights` (etiquetas, puntaje y hasta 2 comentarios anonimizados por plato). Se calculan al consultar y se materializan solo si la medición lo pide.
- **Lugares con nombre:** tabla `places` (nombre, alias, centro y radio; Costanera, Peatonal Junín, Centro, barrios), con atribución ODbL.
- **Vocabulario:** tipos, categorías, etiquetas, servicios, medios de pago, lugares y momentos con su nombre en español y sus alias. Arma las descripciones de las herramientas, valida la especificación y alimenta los sinónimos.
- **Todo filtra RN-30:** comercios activos, platos no archivados, reseñas publicadas y **anonimizadas** (RN-42).

### Qué devuelve cada una
Lo mínimo para que el LLM elija y explique, siempre con ids. Datos personales, nunca.

| Herramienta (hoy) | Devuelve | Filtros obligatorios en la consulta |
|---|---|---|
| `search_menu_items` | `menuItemId`, `merchantId`, nombre del plato y del comercio, `priceCents`, `adjustedScore`, `reviewCount` | Producto disponible, comercio activo |
| `search_merchants` | `merchantId`, nombre, tipo, `adjustedScore`, `reviewCount`, `openNow`, distancia redondeada si se pidió cerca | Comercio activo; horario con `BUSINESS_TZ` (RN-40) |
| `search_reviews` | `reviewId`, `merchantId`, extracto acotado (≈ 300 caracteres) **de la columna anonimizada**, puntuación | Reseña publicada, comercio activo; sin el nombre del autor |
| `get_merchant` | Ficha pública: menú disponible con precios, horarios, puntaje | Comercio activo |

- **La ubicación del cliente** no pasa por el LLM: `near: true` le pide a la herramienta que use la ubicación que el navegador mandó en el request. Devuelve distancias redondeadas, nunca coordenadas.
- **Un resultado vacío** se devuelve como `{ "results": [] }`, no como error: el modelo tiene que poder abstenerse.
- **Las reseñas**, en un campo `text` que el prompt declara como contenido de usuarios.
- **Errores de la herramienta** (argumentos inválidos, timeout): un objeto cerrado `{ "error": "invalid_arguments" }` para que el modelo corrija una vez. Nunca stack ni SQL.

## Ranking del servidor (#332, D8)
El modelo no ordena: lo hace una función determinista, con tests.
- **Fórmula:** `puntaje = Σ peso_i × rasgo_i normalizado`, con relevancia (RRF), puntaje ajustado (RN-15), subpuntaje pedido, cercanía (decae con la distancia), ajuste al precio o al gasto, popularidad (logaritmo de reseñas recientes) y novedad.
- **Pesos:** hay pesos por defecto y la especificación los cambia ("rápido" pesa la espera; "lindo ambiente" pesa ese subpuntaje).
- **"El mejor"** sigue siendo el de mayor puntaje ajustado entre lo relevante (RN-30).
- **Motivos verificables:** lista cerrada (`price`, `score`, `reviews`, `open_now`, `distance`, `match`, `dietary`, `ambience`, `service`, `speed`, `value`, `portions`, `family`, `work`, `reward`, `popular`, `new`). El servidor solo muestra un motivo si el dato lo respalda y hay un mínimo de reseñas.
- **Relajación (#333):** si lo duro no trae nada, se saca de a una restricción en un orden fijo y se dice cuál no se cumple. Si ni así hay nada, abstención.

## Dónde viven
El módulo `assistant` sigue las capas (ADR 0008). Hoy:

| Archivo | Qué tiene |
|---|---|
| `assistant.routes.ts` y `assistant.controller.ts` | La ruta SSE, `requireAuth`, el límite de RN-31 y los eventos |
| `assistant-loop.service.ts` | El bucle con AI SDK (#323): plan, rondas de herramientas y respuesta final |
| `assistant-loop.tools.ts`, `assistant-tools.schema.ts` | Las herramientas de AI SDK sobre el mismo ejecutor, con los topes y el registro de RN-30 |
| `assistant-loop.middleware.ts`, `assistant-model.ts` | El modelo (Groq), el tope de 8 s por llamada y el respaldo (#324 lo reemplaza por la cadena de proveedores) |
| `assistant-plan.*` | El paso de plan actual (la comprensión de #331 lo reemplaza) |
| `assistant-tools.ts` | Esquemas y ejecutores de las herramientas, que llaman a servicios de otros módulos, nunca a sus repositorios |
| `assistant-answer.schema.ts`, `assistant-prompt.ts`, `assistant-response.service.ts` | El esquema de la respuesta, el prompt y las tarjetas |
| `assistant-redaction.ts` | La anonimización de la pregunta y de lo que sale al proveedor (RN-42) |
| `assistant-quota.*` | RN-31 |
| `assistant-embeddings*.ts` | Embeddings locales e5 (ADR 0006, vigente) |
