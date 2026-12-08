# Plan · #63 — 6.4 · Edición y borrado de reseñas

Issue: #63 · Spec: #19 · Rama: `feat/63-edicion-y-borrado-de-resenas` (desde `origin/develop`) · PR hacia `develop` con `Closes #63`.

## Qué pide el ticket

- El autor edita todo menos la visita durante 48 h, salvo si la reseña está oculta. Al editar se recalcula la Puntuación.
- Borrado lógico, en cualquier momento: la reseña deja de contar y sus fotos se borran del bucket.
- La visita sigue ocupada después de borrar (RN-11).
- Tests con reloj fijo.

Historias del spec 6: 6 (editar durante 48 h todo menos la visita), 7 (borrar en cualquier momento: deja de verse, de contar y sus fotos se borran), 8 (la visita borrada no habilita otra reseña) y 9 (no se edita una reseña oculta). Decisiones del spec: la Puntuación se recalcula al editar y al borrar; los embeddings quedan como punto de extensión; evento de auditoría `review.deleted`.

## Lo que ya existe (no se rehace)

- **El alta (#60)** en `reviews.{service,repository}.ts`:
  - bloquea en orden `users` (`FOR SHARE`), `visits`, `merchants` y los `menu_items` del catálogo ordenados por `id` (`FOR UPDATE`);
  - actualiza `score_sum` y `review_count` del comercio y de los productos en la misma transacción (RN-14), con CHECK `ck_*_score_sum` en la base.
- **`createReviewRequestSchema`** con todas las validaciones (puntajes, texto de 80 a 2000 caracteres, de 1 a 20 productos sin repetir, aspectos, etiquetas) y **`reviewResponseSchema`**.
- **`isReviewEditable`** (#62) en `reviews.rules.ts`: publicada, no borrada y dentro de las 48 h.
- **Las fotos (#62):** ruta firmada en `review_photos.url` y la limpieza que borra el archivo después del commit y registra `review.photo_cleanup_failed` si Storage falla.
- **RN-11 ya se cumple en la base:** `uq_reviews_visit`, y `hasReviewForVisit` cuenta también las borradas.
- **La lectura pública (#61)** ya filtra `status = 'published' AND deleted_at IS NULL`, así que una reseña borrada deja de verse sin cambios.
- **El hook `onReviewPublished`** como punto de extensión para los embeddings (#99).
- No hay migraciones.

## Decisiones a confirmar

1. **Rutas** en `/api/v1/reviews/:reviewId`, con la cadena del alta (cliente verificado) y `Cache-Control: no-store`:
   - `PATCH` edita y responde `200` con la reseña completa (`reviewResponseSchema`);
   - `DELETE` borra y responde `204`.
2. **La edición es parcial y no se puede cambiar la visita.** El cuerpo es el del alta sin `visitId`: todos los campos son opcionales, se exige al menos uno y es un objeto estricto (mandar `visitId` → `400`).
   - Un campo opcional con `null` se borra (por ejemplo, `food: null`).
   - `items`, si viene, **reemplaza la lista completa** de productos reseñados (de 1 a 20, mismas reglas del alta).
   - Las fotos se manejan con sus rutas propias (#62).
3. **Cuándo se puede editar** (`409 review_not_editable` si no):
   - solo el autor; para cualquier otro → `404`;
   - la reseña está publicada (no oculta), no borrada y dentro de las 48 h desde que se publicó (RN-13, `isReviewEditable`);
   - el comercio sigue activo (`409 merchant_inactive`, RN-24, igual que el alta);
   - el autor no pasó a ser miembro de ese comercio (`403`, RN-08, igual que el alta).

   Se guarda `edited_at`. Las 48 h se cuentan desde la publicación, no desde la última edición.
4. **Productos al editar:** los nuevos del catálogo tienen que ser del comercio y no estar archivados (`400 invalid_menu_item`, como el alta). **Un producto que ya estaba en la reseña se puede conservar aunque después se haya archivado**: si no, la reseña quedaría imposible de editar sin perder ese plato.
5. **Puntuación al editar (RN-14):**
   - **Comercio:** `score_sum += overall nuevo − overall anterior`; la cantidad no cambia.
   - **Productos:** una regla pura `menuItemScoreDeltas(anteriores, nuevos)` calcula, por producto del catálogo, el cambio de suma y de cantidad (sale: −puntaje y −1; entra: +puntaje y +1; sigue: la diferencia de puntaje). Se aplica en un solo `UPDATE`.
   - Los productos con nombre personalizado no tocan `menu_items`, como en el alta.
   - Las funciones del repositorio de #60 (`increment*`) pasan a recibir deltas de suma y de cantidad. El alta las usa con +1, sin cambiar su comportamiento.
6. **Bloqueos al editar**, en el mismo orden que el alta para no generar deadlocks: `users` (`FOR SHARE`), la reseña (`FOR UPDATE`), `merchants` (`FOR UPDATE`) y la unión de los productos anteriores y nuevos, ordenados por `id` (`FOR UPDATE`).
7. **Borrado (RN-13, RN-17):**
   - solo el autor, **en cualquier momento**, también si está oculta, fuera de las 48 h, si el comercio está desactivado o si ahora es miembro. Borrar es un derecho del autor sobre su contenido;
   - en una transacción: se bloquea la reseña, se marca `deleted_at`, se borran sus filas de `review_photos` y, **solo si estaba publicada** (una oculta ya no cuenta), se restan el comercio y sus productos de la Puntuación;
   - después del commit se borran los archivos del bucket con la limpieza de #62, y un fallo de Storage solo se registra;
   - se registra el evento `review.deleted` (`reviewId`, `merchantId`, `photoCount`), sin datos personales;
   - borrar una reseña ya borrada → `404`;
   - la visita queda ocupada: un alta nueva sobre ella responde `409 review_already_exists` (RN-11, ya cubierto por la base y el alta).
8. **Embeddings:** después de una edición confirmada se llama a un hook opcional `onReviewEdited`, gemelo de `onReviewPublished`, con el mismo manejo de errores (se registra y no revierte). No se conecta a nada en este ticket (#99). Al borrar no hace falta hook: el asistente va a filtrar por `deleted_at`.

## Fase 1 — Contratos, reglas y servicio · Estado: Hecha

- `packages/shared/src/reviews.ts` (y `index.ts`): `reviewParamsSchema` y `updateReviewRequestSchema` (el alta sin `visitId`, parcial, estricto y con al menos un campo), con tests (sin `visitId`, vacío, `null` en opcionales, `items` vacío o repetido).
- `reviews.rules.ts`: `menuItemScoreDeltas`, con tests (entra, sale, sigue con otro puntaje, sigue igual, nombres personalizados ignorados).
- `reviews.service.ts`: `updateReview` y `deleteReview`, con tests unitarios y una transacción falsa:
  - edición: ajena, oculta, borrada, fuera de 48 h, comercio desactivado y miembro;
  - producto archivado nuevo rechazado y anterior conservado;
  - deltas del comercio y de los productos;
  - borrado de publicada, que resta, y de oculta, que no resta;
  - limpieza de fotos con fallo de Storage;
  - hook después de editar.
- Verificación: tests, typecheck y lint.

## Fase 2 — Persistencia, HTTP e integración · Estado: Hecha

- `reviews.repository.ts`: bloquear la reseña del autor con sus productos, aplicar deltas (generalizando `increment*`), actualizar la reseña y reemplazar sus productos, marcar `deleted_at`, borrar las fotos y devolver sus rutas.
- `reviews.controller.ts` y `reviews.routes.ts`; composición en `server.ts` (Storage y logger); registro de `PATCH` y `DELETE` en `openapi.ts`, verificado por el test de `/api/docs`.
- `apps/api/test/integration/reviews.test.ts` (se extiende el de #60) con Testcontainers y reloj fijo:
  - editar dentro de las 48 h: cambia los campos, guarda `edited_at` y la lectura pública lo muestra;
  - en las 48 h exactas sí se puede, un milisegundo después no;
  - RN-14: los contadores del comercio y de los productos después de publicar, editar el `overall`, cambiar productos (entra, sale, sigue) y borrar; "Nuevo" vuelve con 2 reseñas tras un borrado;
  - oculta → `409` al editar y `204` al borrar sin restar; comercio desactivado → `409` al editar; miembro → `403` al editar; producto archivado nuevo → `400` y conservado → `200`;
  - borrar: deja de verse en la lectura pública, sus fotos salen de la base y del bucket, `review.deleted` se registra, la visita sigue ocupada (`409` al volver a reseñarla) y un segundo borrado da `404`;
  - concurrencia: una edición y un borrado simultáneos dejan los contadores consistentes (la suma del comercio coincide con las reseñas publicadas);
  - permisos: sin sesión `401`, admin y sin verificar `403`, otro cliente `404`; `visitId` en el `PATCH` → `400`.
- Verificación completa: `npm test`, typecheck, lint y build.

## Fase 3 — Documentación y cierre · Estado: Hecha (docs y verificación; el commit espera la revisión del usuario)

- `docs/sad.md`: edición y borrado en la sección de reseñas (reglas, bloqueos, deltas y limpieza).
- `CHANGELOG.md`: entrada del #63.
- `/evaluate`, o revisión manual con sus checklists si la cuota sigue agotada.
- Commit, push y PR con `Closes #63`, cada uno con confirmación.

## Fuera de alcance

- Ocultar y restaurar por moderación (#65), con su recálculo de la Puntuación.
- Respuestas del dueño (#64): si se borra la reseña, la respuesta deja de verse con ella porque la lectura pública ya filtra la reseña.
- Calcular los embeddings (#99): solo queda el hook.
- Una vista del autor con sus reseñas, incluidas las ocultas (historia 22, de #65 o de la web).

## Desviaciones del plan (anotadas al implementar)

- Los tests de integración quedaron en un archivo nuevo `apps/api/test/integration/reviews-edit.test.ts` en lugar de extender `reviews.test.ts`, para no mezclar fixtures; el armado (reloj, tokens, Storage en memoria) sigue el mismo patrón.
- Editar una reseña ya borrada responde `409 review_not_editable` (igual que una oculta) y no `404`: es del propio autor y el código es más preciso. Borrarla de nuevo sí responde `404`.
- La edición exige al menos un campo (`.refine` del esquema): un `PATCH` vacío responde `400`.
