# Plan · #65 — 6.6 · Denuncias y moderación

Issue: #65 · Spec: #19 · Rama: `feat/65-denuncias-y-moderacion` (desde `origin/develop`, ya incluye #63 y #64) · PR hacia `develop` con `Closes #65`.

## Qué pide el ticket

- Cualquier usuario verificado denuncia una reseña con un motivo; una denuncia por persona y reseña; 10 por día; el admin no denuncia (RN-16, RN-27).
- El admin ve las denuncias abiertas. **Aceptar** oculta la reseña y sus fotos y resuelve todas las denuncias abiertas de esa reseña; **rechazar** no cambia la reseña y también las resuelve todas.
- El admin puede ocultar y restaurar sin denuncia; no se restaura una reseña de visita anulada ni una borrada.
- El autor sigue viendo su reseña marcada como "oculta por moderación". Sin mails.
- Historias del spec 6: 16 a 24. Decisiones del spec: la Puntuación se recalcula al ocultar y restaurar; auditoría `review.hidden` y `review.restored`.

## Lo que ya existe (no se rehace)

- **La tabla `review_flags`**: una denuncia por `(review_id, user_id)` con UNIQUE, `reason` de 5 a 500, `status` `open|accepted|rejected` con `ck_review_flags_resolved_consistency` e índice parcial de abiertas. No hay migraciones.
- **La denuncia automática por anulación (RN-25)** en `reviews-visit-flag.repository.ts` — confirma que la tabla es del módulo `reviews`.
- **Los campos de moderación** en `reviews` (`hidden_at`, `hidden_by`, `hidden_reason` con `ck_reviews_hidden_consistency`).
- **La maquinaria de Puntuación del #63**: `applyMerchantScoreDelta`, `applyMenuItemScoreDeltas`, `lockMenuItems` ordenado por `id` y el orden de bloqueos del alta.
- **La lectura pública (#61)** filtra `status = 'published' AND deleted_at IS NULL`: al ocultar, la reseña **y sus fotos** dejan de verse sin tocar nada más (RN-17 solo pide borrar archivos cuando se borra la reseña).
- **`reviewResponseSchema` ya expone `status`** y las respuestas del dueño (#64) se ocultan con la reseña.
- **El patrón de auditoría** `review.deleted` del #63 y los 429 de los cupos (`auth-rate-limits`).

## Decisiones a confirmar

1. **Todo en el módulo `reviews`** (archivos `reviews-flags.*` y `reviews-moderation.*`). Aceptar/ocultar es una sola transacción sobre `review_flags`, `reviews` y los contadores, y un módulo no puede usar el repositorio de otro. Las rutas de admin igual quedan bajo `/api/v1/admin/…`, montadas desde este módulo.
2. **Rutas:**
   - `POST /api/v1/reviews/:reviewId/flags` — cliente verificado (`requireRole('customer')` + `requireVerified`, cubre a dueños y empleados según [roles.md](../roles.md); admin → 403). Cuerpo `{ reason }` (5–500). Responde `201` con la denuncia y `Cache-Control: no-store`.
   - `GET /api/v1/reviews/:reviewId` — **solo el autor**, para que vea su reseña con `status: 'hidden'` ("oculta por moderación"); cualquier otro → `404`. Es la pieza que falta para el criterio del autor.
   - `GET /api/v1/admin/review-flags` — admin; cola FIFO de abiertas (`created_at ASC`) con la reseña embebida (contenido, comercio, autor sin email) y paginación por cursor.
   - `POST /api/v1/admin/review-flags/:flagId/accept` y `…/reject` — admin.
   - `POST /api/v1/admin/reviews/:reviewId/hide` y `…/restore` — admin, sin denuncia; `hide` acepta `{ reason }` opcional.
3. **Denunciar:** solo reseñas publicadas y no borradas; una oculta, borrada, inexistente o malformada → `404` (coincide con lo que el usuario puede ver). La segunda denuncia de la misma persona → `409 flag_already_exists` (la UNIQUE es la última barrera). El autor puede denunciar su propia reseña: la spec no lo prohíbe y no rompe nada.
4. **Límite de 10 por día:** cuenta las filas de `review_flags` del usuario en las últimas 24 h dentro de la misma transacción (exacto y sobrevive reinicios, a diferencia del cupo en memoria de las fotos) → `429 rate_limited`.
5. **Aceptar y rechazar resuelven todas las abiertas de esa reseña a la vez** (mismo `status`, `resolved_by`, `resolved_at`; RN-16). Resolver una denuncia ya resuelta → `409 flag_already_resolved`; inexistente → `404`.
   - **Aceptar** además oculta la reseña si sigue publicada (si ya está oculta o borrada, las denuncias se resuelven igual: el contenido ya no es visible y la cola no se puede quedar trabada). Al ocultar, `hidden_reason` copia el motivo de la denuncia aceptada.
   - **Rechazar** no toca la reseña.
6. **Ocultar y restaurar directos:**
   - `hide`: solo publicada y no borrada; ya oculta → `409 review_already_hidden`; borrada o inexistente → `404`.
   - `restore`: solo oculta; borrada o inexistente → `404`; visita anulada → `409 review_not_restorable` (RN-16); ya publicada → `409 review_not_hidden`.
   - No se exige que el comercio esté activo: moderar no es operar el comercio.
7. **Puntuación (RN-14):** ocultar resta `overall` y los puntajes de producto (como el borrado del #63) y restaurar los suma de vuelta, con la misma transacción y el mismo orden de bloqueos (`users` no hace falta: no hay autoría; reseña `FOR UPDATE`, comercio y productos ordenados por `id`). Los contadores vuelven exactos: una reseña oculta que se borra ya no resta (comportamiento del #63).
8. **Auditoría:** `review.hidden` y `review.restored` con `reviewId`, `merchantId`, `flagId` cuando viene de una denuncia y `photoCount`/`itemCount` si aplica; sin datos personales. Sin mails (fuera de alcance del spec).
9. **Fotos al ocultar:** no se borra nada del bucket (RN-17 solo lo pide al borrar); dejan de verse porque la lectura pública ya filtra la reseña.

## Fase 1 — Contratos y denunciar · Estado: Completa

- `packages/shared/src/review-flags.ts` (y `index.ts`): `createReviewFlagRequestSchema` (`reason` 5–500, estricto), `reviewFlagResponseSchema`, esquemas de la cola de admin (`adminReviewFlagListQuerySchema`, `adminReviewFlagSchema` con la reseña embebida), `hideReviewRequestSchema` y tests con `node:test`.
- `reviews-flags.repository.ts` y `reviews-flags.service.ts`: crear denuncia en transacción (reseña publicada y no borrada bloqueada `FOR UPDATE`, cupo de 10 en 24 h, insert que traduce el 23505 de la UNIQUE a `flag_already_exists`), con tests unitarios.
- Verificación: tests, typecheck y lint.

## Fase 2 — Moderación, HTTP e integración · Estado: Completa

- `reviews-moderation.repository.ts` y `reviews-moderation.service.ts`: cola FIFO con cursor, aceptar/rechazar, ocultar/restaurar con los deltas de Puntuación y los eventos de auditoría. Tests unitarios.
- Controladores, rutas (la de denunciar y la del autor en `reviews.routes.ts`; las de admin en un router propio del módulo), composición en `server.ts` y `app.ts`, OpenAPI y el test de `/api/docs`.
- `apps/api/test/integration/review-flags.test.ts` con Testcontainers y reloj fijo:
  - denunciar: recorrido completo, motivo corto/largo, segunda denuncia `409`, la número 11 del día `429`, reseña oculta/borrada/ajena `404`, permisos (sin sesión 401, sin verificar 403, admin 403);
  - cola: orden FIFO, paginación, solo admin;
  - aceptar: oculta, resuelve todas las denuncias de esa reseña (incluida la automática de RN-25), descuenta la Puntuación del comercio y productos, y la reseña sale del listado público; rechazar no cambia nada;
  - ocultar/restaurar sin denuncia: restaurar suma la Puntuación de vuelta, visita anulada `409`, borrada `404`, ya oculta/publicada `409`;
  - el autor ve su reseña con `status: 'hidden'` y otro usuario recibe `404`;
  - auditoría `review.hidden`/`review.restored` en el log.
- Verificación: tests, typecheck y lint.

## Fase 3 — Documentación y cierre · Estado: Completa

- `docs/sad.md`: sección de denuncias y moderación (rutas, permisos, resolución en lote, Puntuación, auditoría).
- `docs/data_model.md` solo si hace falta aclarar semántica persistida (no se espera).
- `CHANGELOG.md` en `[Sin publicar]`; este plan con el estado al día.
- `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` en verde. `/evaluate` si hay cuota; si no, revisión manual documentada.
- Commit, push y PR solo con la confirmación del usuario.

## Desviaciones registradas durante la implementación

1. **Orden de bloqueos al aceptar/rechazar.** El plan no lo especificaba y la primera versión bloqueaba primero la denuncia y después la reseña. Como aceptar resuelve *todas* las denuncias abiertas de la reseña, dos aceptaciones concurrentes de denuncias distintas podían interbloquearse (cada una con el bloqueo de su denuncia, esperando la de la otra al resolver en lote). La implementación final lee la denuncia sin bloqueo, bloquea primero la reseña (`FOR UPDATE`, el recurso compartido) y recién después la denuncia, que se revalida abierta; una segunda aceptación concurrente responde `409 flag_already_resolved` en vez de descontar dos veces. Cubierto por el test de integración de aceptaciones concurrentes.
2. **`hideReviewRequestSchema` con motivo opcional.** El motivo del ocultamiento directo es opcional (si falta, `hidden_reason` queda `null`); al aceptar una denuncia siempre se copia el motivo de la denuncia.
3. **Respuesta de aceptar.** `acceptReviewFlagResponseSchema` incluye `hidden: boolean` además de `resolvedCount`, para distinguir en la respuesta si la reseña pasó a oculta en esta operación o ya lo estaba.
