# Plan de implementación: #99 · Embeddings de productos y reseñas

Rama: `feat/99-embeddings-de-productos-y-resenas` desde `origin/develop`.
Spec: #26 (13). Dependencia #33 cerrada. PR futuro a `develop` con `Closes #99`.

## Objetivo y límites

Mantener vectores de 384 dimensiones de productos y reseñas para la búsqueda
del asistente: altas, ediciones y filas existentes. Usar
`Xenova/multilingual-e5-small` cuantizado en `q8`, con `passage: ` y
normalización. Las búsquedas con `query: ` corresponden al siguiente ticket
del asistente, no a este.

Ya existen `menu_items.embedding` y `reviews.embedding` nullable y sus índices
HNSW en el esquema/migraciones; también existe
`@huggingface/transformers@4.3.2`. `reviews` ya ofrece
`onReviewPublished`/`onReviewEdited` post-commit, hoy sin conectar en
`server.ts`. El menú no tiene hooks. El seed vigente (#104) genera 280
productos y unas 390 reseñas; este ticket no altera su generación. Después de
recargar datos de demo se pueden poblar sus vectores con el backfill manual.
No se propone migración, cambio de contrato HTTP ni dependencia nueva.
`review_menu_items.embedding` existe, pero no es un producto ni una reseña:
queda fuera de #99 y no se escribirá ni se borrará aquí.

Fuente de decisiones: issue #99, `docs/adr/0006-groq-and-local-embeddings.md`,
`docs/sad.md` y `docs/data_model.md`. La búsqueda pública debe seguir
excluyendo filas no visibles (RN-30); este ticket no implementa el retrieval.

## Decisiones a validar al aprobar este plan

1. **Texto canónico:** producto = nombre + descripción + etiquetas, en ese
   orden; reseña = título + cuerpo. No se embeben precio, Puntuación, datos de
   autor ni texto de otras tablas. No incluir el nombre de categoría evita que
   renombrar una categoría obligue a regenerar todos sus productos; si la
   evaluación posterior detecta baja calidad, se cambia el armado y se
   recalculan todos los vectores juntos.
2. **Ingesta post-commit, no bloquear la escritura:** conectar los hooks
   existentes de reseñas y agregar el equivalente en el servicio de menú.
   Encolar en memoria con concurrencia acotada, sin bloquear el `201` ni una
   edición con la primera carga del modelo (~38 s en la medición de #31).
   Procesar con errores capturados; la fila queda en `NULL` para el backfill
   si el modelo falla o Render reinicia. El `NULL` es el registro durable de
   trabajo pendiente; no agregar una cola externa. El trade-off es
   **consistencia eventual** del vector, sin afectar la escritura del dato
   principal.
3. **Evitar vectores obsoletos:** al editar nombre/descripción/etiquetas o
   título/cuerpo, invalidar el vector (`NULL`) en la misma transacción que
   confirma el texto. Al guardar el resultado del cálculo, usar un `UPDATE`
   condicional contra el texto que se embebió y la visibilidad vigente; una
   edición o borrado posterior nunca debe recibir un vector viejo. El
   backfill podrá completar cualquier `NULL` perdido por reinicio. Ediciones
   solo de precio, puntaje o disponibilidad no recalculan.
4. **Artefactos del modelo:** descarga explícita durante el build para el
   runtime de Node (solo `q8`, tokenizer y archivos necesarios), cache en una
   ruta estable del artefacto que viaja al proceso, y carga perezosa
   *single-flight* en la primera tarea; no cargar el modelo al iniciar la API.
   Verificar sin red que el runtime puede leer el artefacto y que no intenta
   bajar pesos `fp32`. No commitear binarios ni copiar el caché del usuario.
   El build falla si la descarga falla. La implementación tocará scripts de
   build/configuración: **pedir confirmación específica antes de editarlos**,
   además del OK para avanzar con el plan.
5. **Plan B medido, no automático:** #31 midió 436,2 MB pico y 422,6 MB
   estables en Render Free (512 MB), con margen reducido. Medir de nuevo RSS,
   tiempo de carga y reinicios con la API real. Si no entra, no cambiar el
   modelo a escondidas: documentar resultado y pedir decisión para calcular
   vectores fuera de la API y usar búsqueda de texto completo de PostgreSQL,
   como dispone `docs/sad.md`.

## Fases propuestas

### Fase 1 — Modelo y pruebas puras

- Crear módulo de embeddings interno y pequeño: texto canónico determinista,
  `passage: `, una única carga diferida de `q8`, `pooling: 'mean'`,
  `normalize: true` y comprobación de 384 valores finitos. Manejar rechazo de
  carga para permitir reintento y no loguear contenido ni vectores. La cola
  acotada post-commit se implementa en la Fase 2 junto con su consumidor.
- Incorporar el prefetch al build y comprobar dónde queda el caché entre
  build y arranque de Render; distinguir `npm run dev` de producción sin
  descargar en cada request. No modificar el despliegue o scripts sin la
  confirmación específica indicada arriba.
- Tests de armado de texto, prefijos, carga única/reintento y normalización
  con extractor doble y vectores fijos; un smoke test real del modelo queda
  separado de CI si exige red o muchos recursos.

### Fase 2 — Escrituras y reconciliación

- Repositorios de `menu` y `reviews`: proyección mínima para leer texto e id,
  invalidación en la escritura transaccional si cambia texto y actualización
  condicional del embedding. Usar repositorios para Drizzle, servicios para
  orquestar y conectar las dependencias en `server.ts`. Conectar hooks
  post-commit solo después de comprobar que la escritura tuvo éxito, mediante
  una cola en memoria con concurrencia acotada y errores capturados.
- Backfill idempotente en lotes pequeños para productos activos y reseñas
  publicadas/no borradas con vector `NULL`. El script acepta límite de lote,
  informa ids/contadores sin texto personal, permite reanudar y no usa el
  seed destructivo; también sirve para reparar fallos de tareas en memoria.
  No ejecutarlo contra ninguna base sin pedir autorización explícita con el
  destino, efectos y comando exactos.
- Tests unitarios con embeddings fijos y tests de integración en PostgreSQL
  con la infraestructura de #33: alta/edición/no cambio de texto, edición
  rápida o concurrente, fallo de inferencia, reinicio simulado + backfill,
  borrado/ocultación y límite de 384 dimensiones. No depender de descargar
  el modelo en la suite normal.

### Fase 3 — Verificación y documentación

- Documentar ingesta, recuperación de `NULL`, forma de ejecutar el backfill
  y resultado de la medición de memoria en `docs/sad.md`; actualizar
  `docs/data_model.md` solo si cambia alguna regla documentada y registrar
  la entrega en `CHANGELOG.md`.
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` y
  `npm run format:check`. Comprobar el artefacto sin red y que el modelo no
  se carga durante el arranque normal. Detenerse antes del commit para
  revisión; commit, push y PR se solicitan por separado.

## Riesgos y alcance excluido

- La primera inferencia es lenta y el margen de RAM de Render es pequeño:
  límite de concurrencia y medición obligatorios. No hacer inferencia dentro
  de una transacción ni esperar el modelo en la respuesta de alta/edición.
- El índice de `review_menu_items`, la búsqueda vectorial, Groq, SSE, prompts,
  `query: ` y el golden set pertenecen a los tickets posteriores de la spec.
- No modificar migraciones, datos reales ni seed por el solo hecho de aprobar
  este plan. Para backfill real habrá que acordar previamente destino,
  reversibilidad (vectores derivados regenerables) y comando exacto.

## Estado

- [x] Fase 1 — módulo de texto/embeddings, prefetch `q8` en `prebuild`, carga
  de runtime `local_files_only`, caché local ignorada por Git y 8 tests con
  extractor fijo.
- [x] Validación de Fase 1: el primer build descargó 130 MB en
  `apps/api/.cache/huggingface`; el siguiente detectó los cuatro archivos
  requeridos y omitió la carga. Una inferencia desde `dist` sin descarga de
  runtime produjo 384 valores finitos, con norma aproximada 1. Typecheck,
  lint, Prettier y build de API pasaron.
- [x] Fase 2 — escrituras, cola acotada, invalidación condicional y backfill.
- [x] Fase 2: los productos y reseñas invalidan su vector en la misma
  transacción cuando cambia el texto canónico; el guardado condicional evita
  escribir resultados obsoletos. Los hooks post-commit usan una única cola
  acotada (una tarea activa, hasta 100 pendientes, coalescida por entidad).
- [x] Fase 2: backfill de solo `NULL`, en lotes limitados por entidad, con
  `--apply` obligatorio y salida resumida sin texto de usuario. No se ejecutó.
- [x] Tests unitarios de la cola, hooks y cambios textuales: 42 pasan; API
  typecheck pasó.
- [x] Suite de integración (Testcontainers): 33 archivos pasan; 279 tests
  pasan y 1 queda skipped. Incluye la invalidación de menú/reseñas y el
  rechazo de embeddings obsoletos.
- [x] Fase 3 — `docs/sad.md` y `CHANGELOG.md` actualizados; `docs/data_model.md`
  no requería cambios de esquema.
- [x] Verificación completa en Node 26: `npm test`, `npm run lint`,
  `npm run typecheck`, `npm run build` y `npm run format:check` pasaron. Lint
  conserva 6 warnings preexistentes de `<img>` en la web.
- [x] La primera corrida completa tuvo un timeout aislado en
  `useVisitHistory`; pasó al correr el archivo solo y en la repetición de la
  suite completa. Sin cambios fuera del ticket para ocultar esa intermitencia.
- [ ] Detenerse antes del commit para revisión del usuario.
