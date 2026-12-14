# Plan: perfil con foto

Fecha: 2026-12-05 · Issue: #40 (spec #15) · Rama: `feat/40-perfil-con-foto` · Estado: Fase 2 hecha, pendiente de revisión

## Contexto

Un usuario ve y edita su nombre y su foto de perfil. Además, este ticket deja armado el flujo de subida firmada a Storage (pedir la URL, subir y confirmar), que después reutilizan las imágenes del comercio (#44) y las fotos de reseñas (#62).

Ya está en `develop`:
- **#33:** Testcontainers y fixtures (`test/support/`).
- **#34:** el adaptador `src/lib/storage/` (`createSignedUpload`, `verifyUploadedImage`, `remove`, `publicUrl`, carpeta `avatars`), todavía sin conectar a `server.ts` (decisión 1 del plan #34).
- **#39:** `requireAuth` y los demás middlewares de permisos.
- **#35 a #37:** el módulo `auth`, con el patrón de router, controller, service y repository, y su composición en `server.ts`.

Qué dicen las reglas:
- `docs/roles.md`: "Ver y editar su perfil (salvo el email)" lo pueden hacer cliente, empleado, dueño y admin.
- RN-22: un usuario sin verificar puede editar su perfil.
- `docs/sad.md` › Imágenes y RN-17:
  - la ruta la elige la API;
  - la base guarda esa ruta y nunca una URL del cliente;
  - el servidor valida lo subido;
  - el bucket limita el tipo y el tamaño.
- RNF-08: 20 fotos por día.

## Criterios de aceptación (#40)

- [ ] Ver y editar el perfil, salvo el email
- [ ] URL firmada de subida a una ruta que elige la API; la base guarda esa ruta
- [ ] El bucket limita tipo (JPG, PNG, WebP) y tamaño (2 MB)
- [ ] Tests de permisos y validación

## Decisiones (aprobadas el 2026-12-05, con las propuestas)

Se aprobaron las seis propuestas sin cambios.

1. **Dónde vive el código.** **Propuesta:** dentro del módulo `auth`, como `auth-profile.{routes,controller,service,repository}.ts`, igual que `auth-sessions.*`. La lista de módulos de AGENTS.md no tiene `users`, y crear uno cambiaría la arquitectura documentada (ADR 0008). Alternativa: un módulo `users` nuevo, que exige actualizar AGENTS.md y `docs/sad.md`.
2. **Columna de la base.** `users.photo_url` va a guardar la **ruta** del objeto (`avatars/<userId>/<uuid>.webp`), no una URL. **Propuesta:** dejar el nombre de la columna y aclarar en `docs/data_model.md` que guarda la ruta de Storage. Así no hay migración. Alternativa: renombrarla a `photo_path` con una migración, que requiere tu permiso aparte y también afecta a `menu_items.photo_url` y a `merchants.logo_url` y `cover_url` (#44).
3. **Rutas de la API.** **Propuesta:** bajo `/api/v1/me`, que es el prefijo que ya anticipa `docs/sad.md` (`/api/v1/me/favorites`):

   | Método y ruta | Qué hace | Respuesta |
   |---|---|---|
   | `GET /api/v1/me` | Devuelve el perfil | `200 { id, name, email, role, emailVerified, photoUrl }` |
   | `PATCH /api/v1/me` | Cambia el nombre. `strictObject`: si llega `email` o cualquier otro campo, responde 400 | `200` con el perfil |
   | `POST /api/v1/me/photo/upload-url` | Recibe `{ contentType }` y firma la subida | `201 { path, uploadUrl, token }` |
   | `PUT /api/v1/me/photo` | Recibe `{ path }`, lo valida y lo guarda | `200` con el perfil |
   | `DELETE /api/v1/me/photo` | Quita la foto | `204` |

   - `photoUrl` de la respuesta es la URL pública que calcula `storage.publicUrl(path)`, o `null`.
   - **Alternativa** más corta: confirmar la foto dentro del `PATCH /me` con un campo `photoPath`. La descarto porque mezcla dos validaciones distintas (la de Zod y la que hace Storage) en un solo pedido.
4. **Límite de fotos (RNF-08: 20 por día).** **Propuesta:** aplicarlo por usuario al pedir la URL firmada (`upload-url`), con un contador en memoria como los de #37. Responde 429 con `Retry-After`. Si preferís dejarlo solo para las fotos de reseñas, se saca.
5. **El bucket.** Limitar tipo y tamaño es configuración de Supabase, no código. La documentación ya lo pide (`docs/deployment.md` › Storage). **Propuesta:** que una persona del equipo confirme en el panel de `cartio-prod` que el bucket `images` es público y tiene `allowed_mime_types` = JPG, PNG y WebP y `file_size_limit` = 2 MB, y que se sume ese paso a la checklist de "Al crear un proyecto de Supabase". En el PR se deja la evidencia. Además el servidor valida igual, con `verifyUploadedImage`.
6. **Arranque en Render.** Conectar Storage a `server.ts` hace que `loadStorageConfig` exija `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en producción. **Antes de mergear**, alguien del equipo carga esas dos variables en Render; si no, el deploy de `develop` no arranca. Yo no toco `.env` ni la configuración del deploy.

## Diseño

### `packages/shared/src/profile.ts`
- `nameSchema`: se extrae de `registerRequestSchema` y lo reutilizan los dos, para que el registro y la edición validen igual.
- `updateProfileRequestSchema`: `strictObject({ name })`.
- `photoUploadRequestSchema`: `strictObject({ contentType: enum(['image/jpeg', 'image/png', 'image/webp']) })`.
- `photoUploadResponseSchema`: `{ path, uploadUrl, token }`.
- `confirmPhotoRequestSchema`: `strictObject({ path })`, con un string acotado de largo.
- `profileResponseSchema`.
- Todo se exporta en `index.ts` y se registra en `openapi.ts`.

### `apps/api/src/modules/auth/`
- `auth-profile.routes.ts`: `createProfileRouter({ authenticate, ... })`. Todas las rutas usan `requireAuth` y ninguna `requireVerified` (RN-22) ni `requireRole` (roles.md: todos los roles).
- `auth-profile.controller.ts`: traduce HTTP ↔ servicio y los errores de dominio a `ApiError`.
- `auth-profile.service.ts`: `createProfileService({ repository, storage, consumePhotoQuota, logger })`.
  - `getProfile(userId)`.
  - `updateName(userId, name)`.
  - `createPhotoUpload(userId, contentType)`: llama a `consumePhotoQuota(userId)` y a `storage.createSignedUpload({ folder: 'avatars', ownerId: userId, contentType })`.
  - `confirmPhoto(userId, path)`:
    1. Rechaza con 400 `invalid_photo_path` una ruta que no cumpla `isImagePath` o que no empiece con `avatars/<userId>/`. Así nadie confirma la foto de otro usuario ni una de reseña o de comercio.
    2. Llama a `storage.verifyUploadedImage(path)`: si la imagen no cumple, la borra y responde 400.
    3. En una transacción: `SELECT … FOR UPDATE` del usuario activo, guarda la ruta nueva y se queda con la anterior.
    4. **Después del commit**, borra el archivo anterior con `storage.remove`. Si falla, loguea `profile.photo_cleanup_failed` y sigue: queda un archivo huérfano, pero el pedido no falla.
  - `removePhoto(userId)`: igual que el paso 3, pero deja la ruta en `null`, y después borra el archivo.
- `auth-profile.repository.ts`: `findProfile`, `updateName`, `transaction` con `lockActiveUserPhoto` y `setPhotoPath`. Es el único que usa Drizzle.
- `auth-rate-limits.ts`: suma `consumePhotoUpload(userId)`, 20 por día, si se aprueba la decisión 4.

### Composición
- `server.ts`: `createImageStorage(loadStorageConfig(process.env))`, el router de perfil montado en `/api/v1/me` con el mismo `requireAuth` que ya usa `auth`.
- `app.ts`: suma `profile?: Router` a `AppDeps`, igual que `auth`.

### Errores
- 401: sin sesión o usuario dado de baja (`requireAuth`).
- 400: validación de Zod, `invalid_photo_path` o `invalid_image`.
- 429: `rate_limited`.
- 503: `storage_not_configured` o `storage_unavailable`.

Todos salen en formato RFC 9457 con el `errorHandler` que ya existe.

## Archivos previstos

- `packages/shared/src/profile.ts`, `auth.ts` (se extrae `nameSchema`), `index.ts` y `README.md` si cambia la API pública.
- `apps/api/src/modules/auth/auth-profile.{routes,controller,service,repository}.ts` y `auth-profile.service.test.ts`.
- `apps/api/src/modules/auth/auth-rate-limits.ts` y su test.
- `apps/api/src/app.ts`, `server.ts` y `openapi.ts`.
- `apps/api/test/integration/profile.test.ts`, con un `ImageStorage` falso inyectado.
- Docs:
  - `docs/sad.md`: las rutas de perfil;
  - `docs/data_model.md`: `photo_url` guarda la ruta;
  - `docs/deployment.md`: el paso de configuración del bucket;
  - `CHANGELOG.md`.

Sin migraciones, sin dependencias nuevas y sin cambios en CI, Docker ni `.env`.

## Tests

**Unitarios del servicio (Vitest, `unit`, con repositorio y storage falsos):**
- La subida firmada usa la carpeta `avatars` y el id del usuario de la sesión, nunca uno del body.
- `confirmPhoto` rechaza:
  - una ruta de otro usuario;
  - una ruta de `reviews/` o de `merchants/`;
  - una ruta con `..`.

  En los tres casos, sin llamar a Storage.
- Una imagen inválida no toca la base.
- Al confirmar, se borra la foto anterior. Si ese borrado falla, el pedido igual responde bien y se loguea sin el path completo ni el email.
- `removePhoto` sin foto no llama a Storage.
- La cuota de fotos: el pedido 21 del día responde 429 (si se aprueba la decisión 4).

**Integración HTTP (Supertest y Testcontainers):**
- Sin token, o con un usuario dado de baja: 401 en las cinco rutas.
- Un cliente sin verificar puede ver y editar su perfil y su foto (RN-22).
- Empleado, dueño y admin también pueden (roles.md).
- `PATCH` con `email`, con un campo desconocido, con un nombre vacío o de más de 80 caracteres: 400, y el email no cambia.
- `upload-url` con `image/gif`: 400.
- `PUT /photo` con la ruta de otro usuario: 400, y la base no cambia.
- Recorrido completo: firmar, confirmar, `GET /me` con `photoUrl` público y la ruta guardada en la base, cambiar la foto (se borra la anterior) y `DELETE` (204, `photoUrl: null`).
- Sin Storage configurado: 503 `storage_not_configured`.
- Los tests citan la regla: `rn17 …`, `rn22 …`.

## Fases

### Fase 0 — Rama y plan · Estado: Hecha
- [x] Rama `feat/40-perfil-con-foto` desde `origin/develop` (`86456a5`).
- [x] Este plan.
- [x] Decisiones 1 a 6 confirmadas y plan aprobado.

### Fase 1 — Contratos y servicio · Estado: Hecha
- [x] `packages/shared/src/profile.ts`:
  - `userNameSchema`: el nombre se extrajo del registro y ahora lo usan el registro y el perfil;
  - `imageContentTypeSchema`;
  - los esquemas de request y response del perfil y de la foto.

  Se exportan en `index.ts`, con 8 tests en `profile.test.ts`.
- [x] `auth-rate-limits.ts`: `consumePhotoUpload(userId)`, 20 por usuario en una ventana de 24 h (RNF-08), con su test. La clave es `photo:user:<id>`, así que #62 puede compartir el mismo cupo.
- [x] `auth-profile.repository.ts`:
  - `findProfile` y `updateName`;
  - una transacción con `lockActiveUser` (`FOR UPDATE`) y `setPhotoPath`;
  - solo para usuarios sin `deactivated_at`.
- [x] `auth-profile.service.ts`:
  - `getProfile`, `updateName`, `createPhotoUpload`, `confirmPhoto` y `removePhoto`;
  - `ProfileError`, con los códigos `profile_not_found` e `invalid_photo_path`.

  Además de lo planeado: si la cuenta se da de baja entre la subida y la confirmación, se borra lo subido para que no quede huérfano.
- [x] `auth-profile.service.test.ts`: 14 tests unitarios.
- [x] Verificación:
  - `npm test`: 85 de scripts, 184 de la API (183 pasan y 1 figura como salteado) y 8 de shared;
  - `npm run typecheck` en verde;
  - ESLint en verde y Prettier en verde en los archivos del repo.

  Notas del entorno:
  - Hubo que correr `npm ci` (faltaba `jose`, del #39) y `npm run build`: el `packages/shared/dist` local era del #34 y Vitest lo resolvía.
  - `prettier --check` solo marca `.devin/config.local.json`, que es configuración local de la herramienta y no está en git.

### Fase 2 — HTTP y composición · Estado: Hecha, pendiente de revisión
- [x] `auth-profile.routes.ts`:
  - `profilePaths`;
  - las cinco rutas con `requireAuth` en cada una y el esquema de Zod del body;
  - sin `requireVerified` ni `requireRole`.

  Si no hay `JWT_SECRET`, responden 503 `sessions_not_configured`, igual que `auth`. Para eso se exporta `authUnavailable` de `auth.routes.ts`.
- [x] `auth-profile.controller.ts`:
  - valida cada respuesta con su esquema de `shared`;
  - traduce `profile_not_found` a 401 `unauthenticated` (una cuenta dada de baja en el medio) e `invalid_photo_path` a 400.
- [x] `app.ts`: `profile?: Router`, montado en `/api/v1/me`.
- [x] `server.ts`:
  - `loadStorageConfig` va dentro del mismo `try` que el resto de la configuración;
  - un solo `requireAuth`, compartido por `auth` y el perfil;
  - el cupo de fotos usa el mismo `createAccountRateLimits`.
- [x] `openapi.ts`: las cinco rutas, con `bearerToken`, 401, 429 en la subida y 503. `app.test.ts` verifica que estén.
- [x] `test/integration/profile.test.ts`: 11 tests contra PostgreSQL, con un `ImageStorage` falso en memoria que cumple el contrato del #34:
  - sin sesión y dado de baja → 401 en las cinco rutas;
  - cliente sin verificar (RN-22), dueño, empleado y admin ven y editan su perfil;
  - email, rol, campos de más, nombre vacío o de 81 caracteres → 400, y la base no cambia;
  - tipos no permitidos → 400; la ruta firmada es `avatars/<id>/<uuid>.<ext>`;
  - ruta de otro usuario, de `reviews/` o armada a mano → 400 `invalid_photo_path`;
  - más de 2 MB, de otro tipo o sin subir → 400 `invalid_image`, el archivo se borra y la base no cambia;
  - recorrido completo: guardar, reemplazar (se borra la anterior), quitar (204) y quitar de nuevo sin llamar a Storage;
  - la foto 21 → 429 con `Retry-After`;
  - sin Storage configurado: 503 en la foto, y el perfil sigue funcionando.
- [x] Verificación:
  - `npm test`: 85 de scripts, 195 de la API (194 pasan y 1 figura como salteado) y 8 de shared;
  - `npm run typecheck`, ESLint y `npm run build` en verde;
  - `prettier --check` solo marca `.devin/config.local.json`, que no está en git.

### Fase 3 — Documentación y cierre · Estado: En curso
- [x] `docs/sad.md`, `docs/data_model.md`, `docs/deployment.md`, `CHANGELOG.md` y `GLOSSARY.md` (entra "Perfil").
- [ ] Bucket confirmado en Supabase y variables cargadas en Render (lo hace una persona; decisiones 5 y 6).
- [x] `/evaluate`, con los hallazgos resueltos o justificados:
  - resuelto (media): sin Storage configurado y con foto guardada, el perfil responde `photoUrl: null` en vez de 503;
  - resuelto (baja): limpieza del archivo subido ante cualquier fallo de la transacción; el 503 imposible salió del DELETE en OpenAPI; tests nuevos (baja al quitar la foto, validación de Zod en las rutas de la foto, dos confirms concurrentes, `storage_unavailable` y DELETE tolerante, perfil con foto sin Storage);
  - justificado sin cambio: no se descargan los archivos para verificar firmas binarias (decisión anotada en `docs/sad.md`); el cupo se cobra antes de firmar, y si la firma falla se pierde un uso, lo que es conservador; los archivos huérfanos quedan documentados en `docs/deployment.md` con su limpieza manual;
  - los bullets duplicados de "IP del cliente" en `docs/sad.md` vienen de merges anteriores y quedan para otro ticket.
- [ ] Commit, push y PR con `Closes #40`, cada uno con confirmación.

## Fuera de alcance

- La pantalla de perfil y el recorte de la imagen en el celular: #74.
- Borrar la foto al dar de baja al usuario (RN-23): #41. Este ticket deja `storage.remove` y la ruta guardada para que la baja la use.
- El cambio de email (fijo en el MVP, RN-22).
- Imágenes del comercio (#44) y fotos de reseñas (#62).
