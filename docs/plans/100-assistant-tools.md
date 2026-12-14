# Plan de implementación: #100 · Herramientas del asistente

Rama: `feat/100-herramientas-del-asistente` desde `origin/develop` (`8fdd33f`,
que incluye #99). Spec: #26 (13). PR futuro a `develop` con `Closes #100`.

## Objetivo y alcance

Entregar cuatro herramientas internas, tipadas y de solo lectura:
`search_menu_items`, `search_merchants`, `search_reviews` y `get_merchant`.
Reciben argumentos desconocidos validados con Zod y devuelven datos mínimos
con ids. Las búsquedas semánticas consultan los vectores de productos y
reseñas creados en #99; precios, horarios, disponibilidad, ubicación y
puntajes salen de SQL, nunca del embedding ni de un modelo generativo.

Fuente: issue #100, spec #26, RN-15/RN-30, ADR 0006/0008, `docs/sad.md` y
`docs/data_model.md`. Ya existen las columnas `vector(384)`, los índices
HNSW, PostGIS, el modelo `q8` preparado para uso local y los servicios
públicos de comercios, menú y reseñas. No se agregan rutas HTTP, migraciones,
dependencias ni variables de entorno en este ticket.

## Decisiones para revisar

1. **Una sola instancia del modelo.** Extender el embedder de #99 para
   exponer `embedQuery(text)` con `query: `, reutilizando la misma promesa de
   carga que `embedMenuItem` y `embedReview` (`passage: `). Conservar la
   validación de 384 valores finitos, el modo offline y los hooks existentes.
   Nunca cargar dos copias del modelo ni embeber dentro de una transacción.
2. **Límite entre módulos.** `assistant.tools.ts` define un catálogo cerrado
   de nombres, esquemas Zod estrictos y una función de ejecución que recibe
   servicios inyectados. Las consultas nuevas con Drizzle viven en los
   repositorios de `menu`, `merchants` y `reviews`; sus servicios exponen
   lecturas acotadas al asistente. El módulo `assistant` no importa
   repositorios ajenos ni conoce Drizzle. La composición de esos servicios
   corresponde a `server.ts` cuando el endpoint del ticket siguiente los
   consuma; aquí se pueden probar con dobles sin montar una ruta.
3. **Búsqueda semántica y orden.** Producto y reseña: `embedding IS NOT NULL`,
   distancia coseno `ORDER BY embedding <=> vector LIMIT k`, con filtros de
   visibilidad dentro del SQL. Para recomendar productos, tomar hasta 40
   candidatos relevantes y ordenarlos por Puntaje ajustado de **productos**
   (RN-15, con C de productos; desempate por similitud e id). Las reseñas se
   devuelven por similitud para aportar evidencia, no se convierten en un
   ranking de comercios. `search_merchants` no tiene embeddings de comercio:
   usa filtros estructurados y, si hay texto, coincidencia parametrizada
   sobre nombre/descripción; ordena por Puntaje ajustado de **comercios**.
   No sumar búsqueda híbrida, `tsvector`, reranker ni umbrales arbitrarios
   sin evidencia del set de evaluación.
4. **Visibilidad y disponibilidad.** En toda lectura, exigir
   `merchants.active = true`. Productos: `archived_at IS NULL` y
   `available = true` para recomendar solo platos disponibles; reseñas:
   `status = 'published' AND deleted_at IS NULL`, también al filtrar por
   comercio (mismo predicado que el índice parcial). `get_merchant` devuelve
   solo la ficha activa y un menú disponible y acotado. No leer el vector
   de `review_menu_items`, que #99 no puebla. Si faltan vectores, devolver
   menos resultados o una lista vacía, sin inventar sustitutos.
5. **Datos mínimos y privacidad.** Proyección explícita con `merchantId`,
   `menuItemId` o `reviewId` según corresponda; nombre, precio en centavos,
   puntuación/cantidad, horario o estado de apertura solo desde SQL. Las
   reseñas aportan título y un extracto de hasta 300 caracteres, sin
   `customerId`, `visitId`, nombre, email, fotos ni campos de moderación.
   No loguear preguntas, textos, vectores ni coordenadas. La validación
   final de citas y el tratamiento de las reseñas como datos del prompt
   pertenecen al ticket del bucle, no a estas herramientas.
6. **Cercanía sin exponer ubicación.** `near: true` en las búsquedas de
   productos/comercios usa solo la ubicación opcional provista por el
   contexto confiable del pedido futuro, nunca coordenadas generadas por el
   LLM. Reutilizar el redondeo a ~100 m, el radio por defecto de 10 km y
   `ST_DWithin(location::geography, ...)` del módulo de cercanía; devolver
   distancia redondeada, no coordenadas. Las búsquedas cercanas usan KNN
   para acotar hasta 40 candidatos y RN-15 para el orden final. Sin ubicación,
   devolver un error tipado `location_unavailable` en lugar de ignorar `near`.
   Este ticket no solicita permiso GPS ni crea el endpoint que recibirá esa
   ubicación.

## Contrato interno propuesto

- `search_menu_items`: texto de 2..200 caracteres, `maxPriceCents` opcional
  (entero no negativo, como permite el esquema de `menu_items`),
  `near` opcional y `limit` por defecto 5, máximo 10. Devuelve productos
  disponibles con ids, comercio, nombre, precio y puntuación/cantidad,
  ordenados entre candidatos pertinentes según RN-15.
- `search_merchants`: texto opcional de 2..200 caracteres, tipo del catálogo
  existente, `openNow`, `near` y `limit` por defecto 5, máximo 10. Devuelve
  ids, nombre, tipo, puntuación/cantidad, apertura y distancia redondeada
  solo si se pidió cercanía. El horario usa `BUSINESS_TZ` (RN-40).
- `search_reviews`: texto de 2..200 caracteres, `merchantId` UUID opcional y
  `limit` por defecto 5, máximo 8. Devuelve ids de reseña/comercio, extracto
  acotado y puntuación, sin ningún dato del autor.
- `get_merchant`: `merchantId` UUID. Devuelve ficha y horarios públicos
  vigentes, y hasta 50 productos disponibles con precio; si no existe o
  está desactivado, devuelve `result: null`, nunca datos privados.
- Cada herramienta devuelve un resultado vacío explícito cuando no hay
  coincidencias. Argumentos inválidos o falta de ubicación generan códigos
  internos acotados para el futuro ejecutor, sin SQL ni stack. Los esquemas
  quedan listos para convertirse a JSON Schema en el ticket del bucle.

## Fases propuestas

### Fase 1 — Contratos y embedding de consulta

- Definir los cuatro esquemas Zod y las proyecciones internas en
  `assistant.tools.ts`, con límites y catálogo de tipos cerrados. Exponer
  una interfaz pequeña que valide argumentos desconocidos antes de llamar
  a los servicios, sin importar el SDK de Groq. Reexportar
  `merchantTypeSchema` desde `packages/shared` para usar el catálogo
  existente sin duplicarlo.
- Extender el embedder de #99 para `query: ` con carga diferida compartida.
  Tests de prefijos, dimensiones, carga única entre consulta/pasaje,
  argumentos inválidos, respuestas vacías y ausencia de datos personales
  en las proyecciones.

### Fase 2 — Lecturas de los módulos dueños

- En `menu`: candidatos vectoriales con filtro SQL de comercio activo,
  producto no archivado/disponible, precio y cercanía opcionales. Calcular
  Puntaje ajustado de producto con sus propios acumulados, no con los del
  comercio; limitar candidatos antes de ordenar la selección final.
- En `reviews`: búsqueda vectorial con el predicado del índice parcial,
  filtro opcional por comercio activo y proyección sin autor; cero N+1.
- En `merchants`: búsqueda por filtros, nombre y cercanía, y ficha pública
  por id. En `menu`: lectura pública acotada por id de comercio para la ficha.
  Reusar las reglas de apertura y puntaje existentes sin copiar la fórmula
  ni pasar la ubicación al modelo. `assistant.tools.ts` compone ambos
  servicios para `get_merchant`, sin hacer que uno importe al otro.
- Para cercanía de comercios, el repositorio toma candidatos con KNN
  (`location <-> point`) y limita por radio mediante `ST_DWithin` en metros;
  el servicio los reordena por RN-15. Sin ubicación, el repositorio ordena
  directamente por RN-15.
- Consultas parametrizadas y `LIMIT` en SQL; no SQL crudo construido con
  texto del usuario. Revisar `EXPLAIN` sobre datos de prueba para confirmar
  el plan; con cientos de filas, un scan exacto puede ser mejor que HNSW.

### Fase 3 — Integración, documentación y corte

- Tests con PostgreSQL/pgvector/PostGIS reales de Testcontainers y vectores
  fijos de 384 dimensiones (sin descargar modelo): prefijo `query: `,
  ranking RN-15 de producto frente a comercio, filtros combinados,
  archivado/agotado, comercio desactivado, reseña oculta/borrada,
  extractos sin autor, precios/horarios actuales, cercanía con y sin
  ubicación y límites de filas. Comparar resultados exactos frente al
  índice donde el tamaño de la muestra lo permita.
- Antes de ejecutar una suite que opere sobre PostgreSQL, pedir permiso
  específico: destino efímero de Testcontainers, migraciones existentes y
  `TRUNCATE` solo de esa base; sin tocar Docker Compose ni Supabase.
- Actualizar `docs/sad.md` y `CHANGELOG.md` con lo implementado.
  `docs/data_model.md` solo si cambiara una regla documentada (no se prevé).
  Correr `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` y
  `npm run format:check`, con `shared` compilado antes de tests que importan
  sus exports nuevos. Parar antes del commit para revisión.

## Fuera de alcance y riesgos

- No se implementan llamada a Groq, bucle de tool calling, prompt, SSE,
  respuesta final, tarjetas, validación final de citas, límite RN-31,
  historial, web ni golden set de 20 preguntas. Son otros tickets de #26.
- No correr seed ni backfill contra ninguna base. Los vectores `NULL`
  pueden reducir el recall hasta que se ejecute el backfill de #99 con
  autorización específica. El primer embedding de una consulta puede
  tardar por la carga fría del modelo; el primer evento SSE < 3 s lo
  resuelve el ticket que agrega la ruta, no este.
- Si la búsqueda vectorial omite demasiados candidatos por los filtros
  con HNSW, medir contra la búsqueda exacta antes de agregar índices,
  `SET LOCAL` o búsqueda híbrida. Si un comercio cambia de estado después
  de recuperar candidatos, el futuro armado de respuesta debe volver a
  validar la visibilidad antes de citarlo.

## Estado

- [x] Rama creada desde `origin/develop` con #99 ya integrado.
- [x] Fases 1 y 2 implementadas; integración con vectores fijos y documentación
  actualizadas.
- [x] `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` y
  `npm run format:check` completados. Integración en Testcontainers sobre una
  base efímera; sin tocar Docker Compose ni Supabase.
- [x] Detenido para revisión antes del commit; no se hizo commit ni push.
