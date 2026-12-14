# Plan · #64 — 6.5 · Respuestas del dueño

Issue: #64 · Spec: #19 · Rama: `feat/64-respuestas-del-dueno` (desde `origin/develop`) · PR hacia `develop` con `Closes #64`.

## Qué pide el ticket

- El dueño responde una vez cada reseña publicada de su comercio, con hasta 1000 caracteres (RN-18).
- Puede editarla o borrarla sin plazo, y después de borrarla puede volver a responder.
- Los empleados no responden; tests.

Historias del spec 6: 13 (responder una reseña publicada del comercio, hasta 1000 caracteres), 14 (editar o borrar sin plazo y volver a responder tras borrarla) y 15 (los empleados no responden). Decisión del spec: una respuesta por reseña, del dueño, validado en el servicio.

## Lo que ya existe (no se rehace)

- **Tabla `review_replies`** en `apps/api/src/db/schema/reviews.ts` (migración `0001`):
  - `pk_review_replies` sobre `review_id` (garantiza a lo sumo una respuesta por reseña);
  - `fk_review_replies_review` (`ON DELETE CASCADE`) y `fk_review_replies_user` (`ON DELETE RESTRICT`);
  - `ck_review_replies_body_length`: `char_length(body) BETWEEN 1 AND 1000`;
  - columnas `review_id`, `user_id`, `body`, `created_at`, `edited_at`.
- **Lectura pública (#61):** `reviews-public.repository.ts` ya carga `review_replies` en lote y expone `reply` con `publicReviewReplySchema` (`body`, `createdAt`, `editedAt`). Como filtra `status = 'published' AND deleted_at IS NULL`, si la reseña se oculta o se borra la respuesta deja de verse sin cambios.
- **Validación Unicode:** `unicodeTextSchema` en `packages/shared/src/reviews.ts` cuenta code points tras `trim()` y rechaza `\0`, alineado con `char_length` de PostgreSQL.
- **No hay migraciones.**

## Decisiones a confirmar

1. **Rutas** bajo `/api/v1/reviews/:reviewId/reply`, con `[authenticate, requireRole('customer'), requireVerified()]` y `Cache-Control: no-store` (mismo patrón que `reviews.routes.ts` y `reviews-photos.routes.ts`, validando la membresía de dueño en el servicio como indica el spec):
   - `POST /api/v1/reviews/:reviewId/reply` → crea la respuesta y responde `201` con `reviewReplyResponseSchema` (`reviewId`, `body`, `createdAt`, `editedAt: null`). Si ya existe una respuesta → `409 review_reply_already_exists`.
   - `PATCH /api/v1/reviews/:reviewId/reply` → edita la respuesta existente, guarda `edited_at` y responde `200` con `reviewReplyResponseSchema`. Si no existe → `404`.
   - `DELETE /api/v1/reviews/:reviewId/reply` → borra físicamente la fila de `review_replies` y responde `204`, dejando la reseña libre para volver a responder con `POST`. Si no existe → `404`.
2. **Permisos y anti-enumeración (`docs/roles.md`, RN-18, RN-22, RN-24, RN-27):**
   - sin sesión / usuario dado de baja → `401`;
   - administrador o cliente sin verificar → `403` (middleware de ruta);
   - reseña inexistente, borrada (`deleted_at IS NOT NULL`), comercio desactivado (RN-24) o usuario sin membresía en ese comercio → `404 not_found` (sin revelar si la reseña existe ni a qué comercio pertenece);
   - empleado (`staff`) del comercio activo → `403 forbidden` (RN-18: los empleados no responden);
   - dueño (`owner`) del comercio activo → permitido.
3. **Reseña oculta (`status = 'hidden'`):**
   - al **crear** (`POST`) o **editar** (`PATCH`): se rechaza con `409 review_not_published` (RN-18 permite responder reseñas publicadas);
   - al **borrar** (`DELETE`): se permite borrar una respuesta existente aunque la reseña esté oculta (sin plazo, igual que el borrado de reseñas de #63). Si preferís rechazar también el borrado sobre reseñas ocultas, lo ajustamos antes de empezar.
4. **Transferencia de dueño (RN-20):** la autorización se valida contra el dueño vigente del comercio en `merchant_members`, no contra `review_replies.user_id`. Al editar (`PATCH`), se actualiza `user_id` al dueño actual para reflejar quién editó el texto vigente.
5. **Validación del cuerpo:** `body` obligatorio con `unicodeTextSchema(1, 1000, 'Escribí entre 1 y 1000 caracteres')` en un objeto estricto (`z.strictObject({ body })`).
6. **Bloqueos y concurrencia:** dentro de `db.transaction`, se bloquean `users` (`FOR SHARE`), `reviews` (`FOR UPDATE`) y `merchants` (`FOR SHARE`) en el mismo orden que #60 y #63 para evitar deadlocks con edición/borrado de la reseña. En `POST`, una violación de unicidad `23505` sobre `pk_review_replies` se traduce a `409 review_reply_already_exists`.
7. **Organización del módulo:** archivos dedicados dentro de `apps/api/src/modules/reviews/` (`reviews-replies.{repository,service,controller,routes}.ts`) para no seguir agrandando `reviews.{service,repository}.ts`, siguiendo el precedente de `reviews-photos.*` y `reviews-public.*`.

## Fase 1 — Contratos y servicio · Estado: Hecha

- `packages/shared/src/reviews.ts` (y `index.ts`): `reviewReplyRequestSchema` (`body` de 1 a 1000 caracteres Unicode), `reviewReplyResponseSchema` (`reviewId`, `body`, `createdAt`, `editedAt`) y sus tipos, con tests en `packages/shared/src/reviews.test.ts` (vacío, solo espacios, 1 y 1000 caracteres, 1001, emojis/Unicode, `\0`, campos extra).
- `apps/api/src/modules/reviews/reviews-replies.service.ts` (y `reviews-replies.service.test.ts`):
  - `createReply`, `updateReply` y `deleteReply` con `now` inyectable y `ReviewReplyError`;
  - tests unitarios con repositorio/transacción falsa: dueño crea/edita/borra, empleado recibe `forbidden`, otro usuario/comercio/borrada/inactivo recibe `review_not_found`, reseña oculta rechaza crear y editar pero deja borrar, segunda respuesta rechaza con `review_reply_already_exists`, editar o borrar inexistente da `reply_not_found`, y respuesta tras borrado funciona.
- Verificación: tests, typecheck y lint.

## Fase 2 — Persistencia, HTTP e integración · Estado: Hecha

- `apps/api/src/modules/reviews/reviews-replies.repository.ts`: bloqueos ordenados (`users`, `reviews`, `merchants`), lectura de membresía, inserción con traducción de SQLSTATE `23505` (`pk_review_replies`), actualización con `edited_at` y `user_id`, y borrado físico.
- `apps/api/src/modules/reviews/reviews-replies.controller.ts` y `reviews-replies.routes.ts`.
- Cableado en `apps/api/src/app.ts` y `apps/api/src/server.ts`; registro de `POST`, `PATCH` y `DELETE /api/v1/reviews/{reviewId}/reply` en `apps/api/src/openapi.ts` (cubierto por el test de `/api/docs`).
- `apps/api/test/integration/reviews-replies.test.ts` con Testcontainers y reloj fijo:
  - crear respuesta (`201`), verificar que aparece en `GET /api/v1/merchants/:slug/reviews` con `editedAt: null`;
  - segundo `POST` sobre la misma reseña → `409 review_reply_already_exists` (incluido caso de concurrencia simultánea);
  - editar (`200`) sin plazo (incluso días después), actualiza `body` y `editedAt`, visible en lectura pública;
  - borrar (`204`), desaparece de la lectura pública, segundo `DELETE` → `404`, y volver a crear con `POST` → `201` con nuevo `createdAt` y `editedAt: null`;
  - ocultar o borrar la reseña hace desaparecer la respuesta de la lectura pública;
  - reseña oculta: `POST` y `PATCH` → `409`, `DELETE` → `204`;
  - transferencia de dueño: el nuevo dueño puede editar y borrar la respuesta previa;
  - permisos: sin sesión `401`, sin verificar `403`, admin `403`, empleado del comercio `403` (RN-18), dueño de otro comercio o cliente común `404`, comercio desactivado `404` (RN-24);
  - validación: vacío, >1000 caracteres, campo extra → `400`; `Cache-Control: no-store`.
- Verificación completa: `npm test`, `npm run typecheck`, `npm run lint` y `npm run build`.

## Fase 3 — Documentación y cierre · Estado: Hecha (docs y evaluación)

- `docs/sad.md`: agregar la subsección de respuestas del dueño (#64) en la sección de Reseñas.
- `CHANGELOG.md`: entrada del #64 en `[Sin publicar]`.
- Correr `/evaluate` (los seis agentes de evaluación) y resolver o justificar lo que reporte.
- Commit, push y PR hacia `develop` con `Closes #64` y `Refs: RN-18`, pidiendo confirmación en cada paso.

## Fuera de alcance

- Denuncias sobre respuestas (RN-16 explícitamente indica que las respuestas del dueño no se pueden denunciar).
- Moderación de reseñas (#65) y denuncia automática al anular visita (#66).
- Pantallas de la web para responder reseñas.
- Avisos por mail al autor de la reseña cuando el dueño responde.
