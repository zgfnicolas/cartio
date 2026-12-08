# Plan · #62 — 6.3 · Fotos de reseñas

Issue: #62 · Spec: #19 · Rama: `feat/62-fotos-de-resenas` (desde `origin/develop`) · PR hacia `develop` con `Closes #62`.

## Qué pide el ticket

- El autor adjunta hasta 3 fotos a su reseña (RN-17).
- URL firmada solo para el autor; la ruta la guarda la API.
- Tipo y tamaño validados en el bucket.
- 20 subidas por día.
- Tests.

Historias del spec 6: 4 (hasta 3 fotos JPG, PNG o WebP de 2 MB como máximo, con URL firmada) y 5 (la API rechaza fotos de otro tipo o más grandes aunque el celular falle al reducirlas). El cupo de 20 subidas por día es la historia 23.

## Lo que ya existe (no se rehace)

- **Tabla `review_photos`** (`id`, `review_id`, `url`, `sort_order`, `created_at`), con CHECK `sort_order BETWEEN 0 AND 2` (hasta 3 fotos), UNIQUE `(review_id, sort_order)` y `ON DELETE CASCADE` desde `reviews`. La columna `url` guarda la **ruta** del objeto, igual que el avatar (#40). **No hay migraciones.**
- **El adaptador de Storage** (#34) ya acepta la carpeta `reviews`: firma subidas a `reviews/<ownerId>/<uuid>.<ext>`, valida el objeto subido (JPG, PNG o WebP de hasta 2 MB) y arma la URL pública.
- **El patrón de subida en dos pasos** (firmar y confirmar) del perfil (#40), del comercio (#44) y del menú (#46): la ruta la elige la API, el confirm comprueba el prefijo y valida el archivo antes de escribir en la base, y Storage no configurado responde `503`.
- **El cupo de fotos** `consumePhotoUpload` (RNF-08: 20 por usuario en 24 h). Ya lo comparten el avatar, las imágenes del comercio y las fotos del menú, y estaba previsto para las reseñas (#40).
- **La lectura pública de reseñas** (#61) ya devuelve las fotos ordenadas por `sort_order`, solo de reseñas publicadas, y omite las que no se pueden resolver.
- **La baja de cuenta** (#41) ya borra del bucket las fotos de las reseñas que el usuario elige borrar, después del commit.
- **La cadena de permisos del autor** en `reviews.routes.ts`: sesión, rol `customer` y email verificado.

## Decisiones a confirmar

1. **Rutas** bajo `/api/v1/reviews/:reviewId/photos`, con la cadena de `reviews` (cliente verificado) y `Cache-Control: no-store`:
   - `POST /upload-url` con `{ contentType }` → `200 { path, uploadUrl, token }`;
   - `POST /` con `{ path }` → `201 { id, url, sortOrder }`, que confirma la foto subida;
   - `DELETE /:photoId` → `204`, que quita una foto y borra el archivo del bucket.

   Las fotos se agregan **después de crear la reseña**, porque la ruta del archivo lleva el id de la reseña. El alta de #60 no cambia.
2. **Quién y cuándo:**
   - solo el autor (`reviews.customer_id` = el usuario de la sesión). Una reseña ajena o inexistente → `404`, sin revelar que existe;
   - la reseña tiene que estar publicada, no borrada y **dentro de las 48 h de edición** (RN-13: "puede cambiar todo menos la visita"). Agregar o quitar fotos es editarla. Fuera de eso → `409 review_not_editable`.
3. **Hasta 3 fotos:**
   - pedir la URL con 3 fotos ya confirmadas → `409 review_photo_limit`, sin gastar cupo;
   - el confirm vuelve a contar con la reseña bloqueada (`FOR UPDATE`): dos confirms simultáneos de la cuarta foto no pasan el límite, y la UNIQUE de `sort_order` es la última barrera;
   - `sort_order` toma el primer lugar libre entre 0 y 2. Si se borra la foto del medio, la próxima ocupa ese lugar.
4. **Confirm seguro (RN-17):**
   - la ruta tiene que ser exactamente de la forma que firma la API y empezar con `reviews/<reviewId>/`; si no → `400 invalid_photo_path`;
   - después, Storage valida el archivo real (tipo y tamaño). Si no cumple → `400 invalid_photo` y se borra el archivo;
   - confirmar dos veces la misma ruta devuelve la foto ya guardada, sin duplicarla;
   - si la transacción falla después de subir (límite alcanzado, la reseña dejó de ser editable o se borró), se borra el archivo subido para no dejar huérfanos.
5. **Cupo:** se gasta **al pedir la URL**, igual que el avatar y el menú, con el contador compartido de 20 subidas por día (RNF-08). Al pasarse → `429` con `Retry-After`.
6. **Quitar una foto:** se borra la fila en una transacción y el archivo **después del commit**. Si Storage falla, se registra el evento `review.photo_cleanup_failed` (sin la ruta) y la respuesta sigue siendo `204`, como el avatar. Una foto de otra reseña → `404`.
7. **Ocultas y borradas:** la lectura pública ya muestra solo reseñas publicadas, así que una reseña oculta deja de mostrar sus fotos sin cambios. Borrar el archivo cuando el autor borra la reseña es de #63, que reutilizará la limpieza de este ticket.
8. **Storage no configurado** → `503 storage_unavailable` al firmar y al confirmar. Quitar una foto funciona igual: borra la fila y registra el fallo de la limpieza.

## Fase 1 — Contratos y servicio · Estado: Terminada

- [x] `packages/shared/src/reviews.ts` (y `index.ts`): `reviewPhotoParamsSchema`, `reviewPhotoUploadRequestSchema` y `confirmReviewPhotoRequestSchema` (reutilizan los esquemas de subida del perfil), y `reviewPhotoResponseSchema`, con tests.
- [x] `reviews-photos.rules.ts`: `nextPhotoSlot` (primer lugar libre entre 0 y 2) y `isReviewEditable` (publicada, no borrada y dentro de las 48 h, con el reloj inyectado), con tests de los bordes de 48 h.
- [x] `reviews-photos.service.ts` con su test unitario usando un repositorio y un Storage falsos:
  - reseña ajena → no encontrada; fuera de las 48 h, oculta o borrada → no editable;
  - límite de 3 fotos al pedir y al confirmar;
  - ruta de otra reseña o armada a mano → inválida;
  - archivo inválido → se borra;
  - confirm repetido → devuelve la misma foto;
  - fallo de la transacción → se borra lo subido;
  - quitar una foto con fallo de Storage → se registra y no falla;
  - el cupo se gasta solo cuando se firma.
- [x] Verificación: tests, typecheck y lint.

## Fase 2 — Persistencia, HTTP e integración · Estado: Terminada

- [x] `reviews-photos.repository.ts`: lectura de la reseña del autor, transacción con la reseña `FOR UPDATE`, conteo, inserción y borrado.
- [x] `reviews-photos.controller.ts` y `reviews-photos.routes.ts`; composición en `app.ts` y `server.ts` con el Storage y el cupo compartido; registro de las tres rutas en `openapi.ts`, verificado por el test de `/api/docs`.
- [x] `apps/api/test/integration/review-photos.test.ts` con Testcontainers y un Storage falso en memoria:
  - recorrido: firmar, subir, confirmar tres fotos, verlas en la lectura pública en orden, quitar la del medio y reocupar su lugar;
  - la cuarta foto → `409` al firmar y al confirmar; dos confirms simultáneos de la cuarta → solo uno gana;
  - ruta de otra reseña, de otra carpeta o armada a mano → `400`; archivo de más de 2 MB o de otro tipo → `400`, y se borra;
  - fuera de las 48 h, reseña oculta o borrada → `409`;
  - permisos: sin sesión `401`; cliente sin verificar, admin y miembro del comercio sin ser autor → `403` o `404`, según la cadena; otro cliente → `404`;
  - cupo: la subida 21 del día → `429`, compartido con el avatar;
  - Storage no configurado → `503`; quitar una foto con Storage caído → `204`.
- [x] Verificación completa: `npm test`, typecheck, lint y build.

## Fase 3 — Documentación y cierre · Estado: Pendiente del commit

- [x] `docs/sad.md`: sección de fotos de reseñas (rutas, reglas, limpieza y concurrencia); el párrafo de imágenes ya menciona al autor de la reseña.
- [x] `docs/data_model.md`: aclarar que `review_photos.url` guarda la **ruta** firmada, como `users.photo_url`, y no una URL.
- [x] `docs/deployment.md`: sumar las subidas de reseñas sin confirmar al procedimiento de limpieza de huérfanos.
- [x] `CHANGELOG.md`: entrada del #62.
- [x] Revisión manual con los checklists de `/evaluate` (la cuota de los subagentes sigue agotada).
- [ ] Commit, push y PR con `Closes #62`, cada uno con confirmación.

## Ajustes durante la implementación

- **La autoría se verifica antes de tocar Storage en el confirm.** Si alguien manda la ruta de una foto de otra reseña con el id de esa reseña, la limpieza de "lo subido" no puede borrar ese archivo. Por eso el servicio lee la reseña del autor antes de validar el archivo y solo limpia cuando ya confirmó, con la reseña bloqueada, que el archivo es del autor y no está registrado.
- **Un archivo inválido** lo borra Storage al validarlo y responde `400 invalid_image` (el código que ya usa el adaptador), en lugar del `invalid_photo` del plan.
- **Firmar la subida responde `201`**, como el avatar, el comercio y el menú. Confirmar responde `201` si agrega la foto y `200` si ya estaba.
- **`isReviewEditable` va en `reviews.rules.ts`**, junto a la ventana de 7 días, porque la edición de #63 usa la misma regla de 48 h.

## Fuera de alcance

- Editar y borrar la reseña, y borrar sus fotos del bucket al borrarla (#63, sigue después).
- Ocultar la reseña al moderar (#65): la lectura pública ya no muestra las fotos de las ocultas.
- Verificar los bytes del archivo en el servidor: se mantiene la decisión del #40 (el bucket restringe el MIME y la API valida tipo y tamaño en Storage).
- Pantallas (spec 10).
