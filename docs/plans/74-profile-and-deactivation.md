# Plan: perfil y baja

Fecha: 2026-12-09 · Issue: #74 (spec #21, ticket 8.6) · Rama: `feat/74-perfil-y-baja` · Estado: En curso (fases 1 a 4 hechas; faltan `/evaluate`, la prueba a mano y el PR)

## Contexto
Los bloqueos están resueltos: #70 dejó los componentes (`Button` con variante `destructive`, `Field`, `Input`, `Card`, `Dialog`, `Skeleton`) y la configuración de axe; #71, el cliente HTTP (`apiClient`, `ApiError`, mensajes por `code`). Además #72 y #73 ya mergearon en `develop`, así que este ticket parte de la sesión de la web armada.

Lo que ya existe y este ticket usa:
- **Sesión en la web (#73):** `useSession()` (`status`, `logout`, `clearLocalSession`), `useSessionApiClient()`, `useCurrentUser()` (`GET /me`, clave `currentUserQueryKey = ['me']`), `RequireSession` (todavía sin ninguna página que lo use: esta es la primera), `FormAlert`, `PasswordInput`, `ScreenHeading`, `routes` y `loginPath()` en `src/lib/routes.ts`, y `UserNav` en el inicio provisorio.
- **Mensajes por `code` (#71):** `error-messages.ts` ya tiene `incorrect_password`, `merchant_owner`, `invalid_image`, `invalid_photo_path`, `storage_unavailable`, `storage_not_configured`, `rate_limited` y `forbidden`. No hace falta sumar códigos.
- **Helpers de test:** `test/profile.ts` (`buildProfile`, `serveProfile`), `test/session.tsx`, `test/api-responses.ts` (`problem`), `test/axe.ts`, y `test/setup.ts`, que falla ante cualquier pedido sin handler.
- **API de perfil (#40)**, bajo `/api/v1/me`, todas con `requireAuth` y sin exigir email verificado (RN-22):

  | Método y ruta | Cuerpo (esquema de `packages/shared`) | Respuesta |
  |---|---|---|
  | `GET /me` | — | `200 profileResponseSchema` |
  | `PATCH /me` | `updateProfileRequestSchema` (`{ name }`, `strictObject`) | `200 profileResponseSchema` |
  | `POST /me/photo/upload-url` | `photoUploadRequestSchema` (`{ contentType }`) | `201 photoUploadResponseSchema` (`{ path, uploadUrl, token }`); `429 rate_limited` (20 por día, RNF-08); `503 storage_*` |
  | `PUT /me/photo` | `confirmPhotoRequestSchema` (`{ path }`) | `200 profileResponseSchema`; `400 invalid_image` o `invalid_photo_path` |
  | `DELETE /me/photo` | — | `204` |

  `uploadUrl` es una URL firmada de **Supabase Storage** (otro origen), con el token en la query. `photoUrl` del perfil es la URL pública del bucket, o `null`.
- **API de baja (#41):** `POST /api/v1/me/deactivate` con `deactivateAccountRequestSchema` (`{ currentPassword, reviews: 'keep' | 'delete' }`), solo `requireRole('customer')`:
  - `204` y borra la cookie de refresh;
  - `403 incorrect_password`;
  - `409 merchant_owner` (el dueño de un comercio; RN-23: no puede darse de baja hasta que el admin transfiera el comercio);
  - `403 forbidden` para el admin (no es `customer`).
- **Reglas:** RN-23 (baja irreversible, elección sobre las reseñas, aviso de seudonimización si las conserva, el dueño no puede), RN-22 (sin verificar puede editar el perfil y darse de baja; el email no se edita), RN-17 (JPG, PNG o WebP, 2 MB; el celular reduce la imagen), RNF-08 (20 fotos por día). Historias: HU-24 y las 14 y 15 del spec #21.
- **GLOSSARY.md:** **Perfil** (`Profile`, evitar "account" y "configuración") y **Baja** (`deactivation`, evitar "borrado", "eliminación", "delete"). En la interfaz se dice "perfil" y "darte de baja"; en el código, `profile` y `deactivation`.

Queda **fuera:** cambiar el email (RN-22) o la contraseña desde el perfil (no hay endpoint); la navegación general y el inicio real (#75); el panel del dueño; que el admin se dé de baja (la API no lo permite); cualquier cambio en la API o en `packages/shared`.

## Criterios de aceptación (#74)
- [x] Editar nombre y foto
- [x] Baja con contraseña y elección sobre las reseñas; aviso de seudonimización
- [x] Mensaje para el dueño que no puede darse de baja; tests

## Decisiones (para objetar al revisar)
1. **Una sola ruta, `/perfil`** (`routes.profile`), envuelta en `RequireSession`. Arriba el nombre y la foto; abajo, separada, la sección "Darte de baja". Alternativa descartada: `/perfil/baja` aparte; duplica la carga del perfil y la baja vive en el perfil según RN-23.
2. **CSP: el origen de Storage entra en `img-src` y `connect-src`.** Hoy `connect-src 'self'` bloquea el `PUT` a la URL firmada y `img-src 'self' data: blob:` bloquea la foto pública. **Propuesta:** una variable **solo de servidor** `STORAGE_ORIGIN` (por ejemplo `https://<proyecto>.supabase.co`) que lee `proxy.ts` y pasa a `buildContentSecurityPolicy(nonce, isDev, storageOrigin)`. Se valida con `new URL(x).origin === x` y protocolo `https:` (o `http:` solo en desarrollo); si falta o no es válida, la CSP queda como hoy y la foto no se puede subir ni ver (en local la API ya responde `503 storage_not_configured` sin Storage). **Requiere permiso:** toca `apps/web/.env.example` y hay que cargar la variable en Vercel (Preview y Production); eso lo hace una persona. Alternativa descartada: `img-src https:` y `connect-src https:`, que abre la CSP a cualquier origen.
3. **La foto se muestra con `<img>`, no con `next/image`.** `next/image` exigiría `remotePatterns` y gastaría la optimización de imágenes del plan gratuito de Vercel. La imagen ya llega reducida (decisión 4). `alt` = "Tu foto de perfil"; sin foto, un círculo con la inicial del nombre (`aria-hidden`, el nombre ya se lee al lado). Si la URL no carga, se vuelve a la inicial. El `<img>` lleva `referrerPolicy="no-referrer"`, para no mandarle a Storage la URL de la página.
4. **El celular reduce y recorta la foto antes de subirla** (RN-17; el plan #40 dejó "el recorte en el celular" para #74). `src/lib/images/prepare-image.ts`:
   - acepta solo los tipos de `imageContentTypeSchema` (si no, error local con el mensaje de `invalid_image`, sin ir a la red);
   - con `createImageBitmap(file, { imageOrientation: 'from-image' })` recorta al cuadrado centrado y lo escala a **512 × 512** como máximo, sin agrandar una imagen más chica (un avatar no necesita los 1280 px de las reseñas);
   - lo codifica con `canvas.toBlob` en `image/webp` 0,85; si el navegador devuelve otro tipo (Safari no codifica WebP), reintenta en `image/jpeg` 0,85;
   - si el resultado supera 2 MB (no debería), error local.

   El recorte es automático, sin editor: un editor de recorte sería una dependencia nueva. Es solo para el avatar: las fotos de reseñas (#62, 1280 px sin recorte) sumarán su propio ajuste cuando existan, sin código especulativo ahora (revisión de #74). En jsdom no hay canvas: los tests de pantalla inyectan un `prepareImage` falso por contexto o prop; la función se prueba con dobles de `createImageBitmap` y del canvas.
5. **Subida en tres pasos, en un hook** `useProfilePhoto()` (`src/lib/profile/use-profile-photo.ts`):
   1. `POST /me/photo/upload-url` con el `contentType` del blob ya preparado;
   2. `PUT` del blob a `uploadUrl` con `fetch` directo (otro origen: no pasa por `apiClient`, sin `Authorization` ni cookies, `credentials: 'omit'`), `Content-Type` del blob y `x-upsert: false`. Es la única excepción a la regla de la web «nada de `fetch` suelto», a propósito: otro origen y sin sesión. Solo sube a una URL `https:` (`http:` en desarrollo). Un estado que no sea 2xx o un error de red se traduce a un `ApiError` local con `code: 'storage_unavailable'`, para reusar el mensaje. **Verificar al implementar** contra la documentación de Supabase Storage (`uploadToSignedUrl`) que el `PUT` con el cuerpo binario sea aceptado; si exige `FormData`, se adapta solo esta función;
   3. `PUT /me/photo` con `{ path }`; la respuesta (`profileResponseSchema`) se escribe en la caché con `queryClient.setQueryData(currentUserQueryKey, …)`.

   El cupo (RNF-08) se cobra en el paso 1: un error en el paso 2 o 3 no se reintenta solo, para no gastar cupo de más.
6. **Quitar la foto pide confirmación** (docs/design.md: lo destructivo, siempre con confirmación): `Dialog` "¿Quitar tu foto?" con "Cancelar" y "Quitar foto" (`destructive`). `204` → `setQueryData` con `photoUrl: null`.
7. **Editar el nombre:** formulario con React Hook Form y `zodResolver(updateProfileRequestSchema)`, valor inicial del perfil, `autocomplete="name"`. Al guardar, `PATCH /me` y `setQueryData` con la respuesta; un `role="status"` anuncia "Guardamos tu nombre". El botón queda deshabilitado mientras el valor (ya recortado) sea igual al guardado. El email se muestra como texto, no como campo, con la aclaración "El email no se puede cambiar" (RN-22).
8. **Baja: formulario con elección obligatoria y confirmación final.**
   - `PasswordInput` "Tu contraseña" (`autocomplete="current-password"`) y un `fieldset` con `legend` "¿Qué hacemos con tus reseñas?" y dos radios **sin opción marcada por defecto**, para que la elección sea explícita (RN-23): "Conservarlas, firmadas como «Usuario dado de baja»" y "Borrarlas, con sus fotos".
   - Aviso de seudonimización siempre visible junto a "Conservarlas" (no solo al elegirla, para que se lea antes de decidir): "Tus reseñas quedan publicadas sin tu nombre, pero el texto puede tener datos tuyos. Si escribiste algo personal, elegí borrarlas."
   - Esquema del formulario: `deactivateAccountRequestSchema` directo (sin campos de la web).
   - "Darme de baja" (`destructive`) valida el formulario y abre un `Dialog` de confirmación: "Esta acción no se puede deshacer", resumen de la elección, "Cancelar" y "Sí, darme de baja". Recién ahí sale el `POST`.
9. **Errores de la baja:**
   - Después de cualquier error el campo de la contraseña se vacía y la mutación se reinicia, para no retener la contraseña.
   - `403 incorrect_password`: en el campo de contraseña (acá no hay enumeración que evitar: la persona ya está identificada), con foco en el campo; el diálogo se cierra.
   - `409 merchant_owner` (**el mensaje para el dueño**): `FormAlert` con el mensaje del `code` más "Pedile al administrador de Cartio que transfiera tu comercio a otra persona antes de darte de baja" (la frase del PRD, HU-24), con el email de contacto de `src/lib/contact.ts` como enlace `mailto:`.
   - `403 forbidden` no debería pasar: la sección no se muestra si `role === 'admin'` (en su lugar, un texto que dice que el administrador no se da de baja desde la web).
   - Cualquier otro error: `FormAlert` con el mensaje del `code`.
10. **El dueño se entera al intentar, no antes.** `profileResponseSchema` no dice si el Usuario es dueño y no hay un endpoint que lo diga sin pedir algo del panel. Saberlo antes exigiría cambiar la API (fuera de alcance). Por eso el texto de la sección dice de entrada "Si sos dueño de un comercio, primero hay que transferirlo", y el `409` da el detalle.
11. **Después de la baja:** `204` → `clearLocalSession()` (borra token, marca y caché y avisa a las otras pestañas; la API ya borró la cookie) y la pantalla muestra un estado final "Te diste de baja" con un enlace "Ir al inicio". Ese estado vive **por encima** de `RequireSession` (en `ProfileScreen`), para que al quedar sin sesión no salte la redirección al login.
12. **Accesibilidad:** cada sección es un `<section>` con su `h2`; `ScreenHeading` para el `h1` y para el título del estado final (recibe el foco). El input de archivo es un `<input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only">` con un `<label>` que se ve como botón de 44 px ("Cambiar foto" / "Agregar foto"), y el progreso se anuncia en un `role="status"` ("Subiendo tu foto…", "Guardamos tu foto"). Errores con `Field`/`FormAlert`, como en #73. `metadata` de `/perfil` con `robots: { index: false }`.
13. **Acceso desde el inicio provisorio:** en `UserNav`, el saludo "Hola, {nombre}" pasa a ser un enlace a `/perfil` (más la foto chica si hay). La navegación definitiva es de #75.
14. **Sin dependencias nuevas, sin cambios en la API ni en `packages/shared`.** Si algo los necesita, se frena y se pregunta.

## Diseño
```
apps/web/
├── proxy.ts                                  # pasa STORAGE_ORIGIN a la CSP (decisión 2)
├── proxy.test.ts                             # + casos con y sin STORAGE_ORIGIN
├── .env.example                              # + STORAGE_ORIGIN= (con permiso)
├── app/
│   └── perfil/page.tsx                       # metadata noindex + <ProfileScreen/>
└── src/
    ├── lib/
    │   ├── routes.ts                         # + routes.profile = '/perfil'
    │   ├── security-headers.ts               # buildContentSecurityPolicy(nonce, isDev, storageOrigin?) + parseStorageOrigin()
    │   ├── images/
    │   │   ├── prepare-image.ts              # decisión 4
    │   │   └── upload-to-signed-url.ts       # paso 2 de la decisión 5
    │   └── profile/
    │       ├── use-update-name.ts            # PATCH /me
    │       ├── use-profile-photo.ts          # subir y quitar (decisiones 5 y 6)
    │       └── use-deactivation.ts           # POST /me/deactivate + clearLocalSession
    ├── components/auth/
    │   └── form-alert.tsx                    # + children opcional, para el mensaje del dueño (decisión 9)
    └── components/profile/
        ├── profile-screen.tsx                # estado final por encima de RequireSession (decisión 11)
        ├── profile-name-form.tsx
        ├── profile-photo.tsx                 # avatar, input de archivo, quitar con Dialog
        ├── user-avatar.tsx                   # <img> o inicial (decisión 3); lo usa también UserNav
        ├── user-avatar.test.tsx              # test propio, porque también lo usa UserNav
        ├── deactivation-form.tsx             # decisiones 8 a 10
        └── deactivation-done.tsx
test/images.ts                                # fakePrepareImage e imageFile() para los tests
```
Cada archivo con su `*.test.ts(x)` al lado, como el resto de la web. Los componentes de la pantalla (`profile-name-form`, `profile-photo`, `deactivation-done` y la propia `profile-screen`) se prueban a través de `profile-screen.test.tsx` y `deactivation-form.test.tsx`, que los recorren como los usa una persona. Los hooks reciben el cliente de `useSessionApiClient()`; `prepareImage` y el `fetch` de la subida se inyectan para poder probarlos sin canvas ni red real.

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, y se detiene para revisión)

### Fase 1 — CSP, imágenes y hooks
- **Pedir permiso antes** de tocar `apps/web/.env.example` (decisión 2). Si no se aprueba, se frena acá.
- `security-headers.ts`: `parseStorageOrigin(value, isDev)` y el tercer parámetro de `buildContentSecurityPolicy`; `proxy.ts` lo lee de `process.env.STORAGE_ORIGIN`.
- `routes.profile`, `prepare-image.ts`, `upload-to-signed-url.ts`, `use-update-name.ts`, `use-profile-photo.ts`, `use-deactivation.ts`.
- **Tests:**
  - `parseStorageOrigin`: `https://x.supabase.co` vale; con path, con query, `http:` en producción, `javascript:`, vacío o sin definir → `undefined`; `http://127.0.0.1:54321` solo en desarrollo;
  - CSP: con origen, aparece en `img-src` y `connect-src` y en ninguna otra directiva; sin origen, la CSP es idéntica a la de hoy (comparar el string);
  - `prepareImage`: tipo no permitido (`image/gif`) → error sin decodificar; recorte centrado de una imagen apaisada y de una vertical (verificar los argumentos de `drawImage`); WebP cuando el canvas lo soporta y JPEG cuando `toBlob` devuelve `image/png`; más de 2 MB → error;
  - `uploadToSignedUrl`: hace `PUT` a la URL tal cual, con el `Content-Type` del blob, sin `Authorization` y con `credentials: 'omit'`; 4xx/5xx y error de red → `ApiError` `storage_unavailable` (MSW sobre un origen falso `https://storage.test`);
  - `useProfilePhoto`: el recorrido de tres pasos en orden, con el `path` del paso 1 en el paso 3, y la caché de `['me']` con la respuesta; `429 rate_limited` en el paso 1 no llega a Storage; fallo del paso 2 no llama al paso 3; `invalid_image` en el paso 3 deja la caché como estaba; quitar → `204` deja `photoUrl: null`;
  - `useUpdateName`: manda `{ name }` recortado y actualiza la caché;
  - `useDeactivation`: manda exactamente `{ currentPassword, reviews }`; con `204` llama a `clearLocalSession`; con error no la llama.

### Fase 2 — Pantalla de perfil: nombre y foto
- `app/perfil/page.tsx`, `ProfileScreen` (con `RequireSession`), `ProfileNameForm`, `ProfilePhoto`, `UserAvatar`; enlace desde `UserNav` (decisión 13).
- Mientras `useCurrentUser` está `pending`, esqueletos; si falla, `FormAlert` con "Reintentar" (`refetch`).
- **Tests (Testing Library + MSW con respuestas de los esquemas de `packages/shared`, más axe):**
  - sin sesión redirige a `/ingresar?next=%2Fperfil` (ya probado en `RequireSession`; acá basta un caso de integración);
  - muestra nombre, email como texto con su aclaración, y la inicial cuando `photoUrl` es `null`; el `<img>` con su `alt` cuando hay foto;
  - `rn22` un Usuario sin verificar ve y edita su perfil (sin aviso que lo bloquee);
  - editar el nombre: vacío y de 81 caracteres anunciados en el campo sin ir a la red; guardado correcto actualiza el saludo de `UserNav` sin otro `GET /me` y anuncia el `status`; el botón no se habilita si el nombre no cambió;
  - foto: elegir un archivo (con `prepareImage` falso) recorre los tres pasos y muestra la foto nueva; `rate_limited`, `invalid_image` y `storage_not_configured` muestran su mensaje; elegir un `image/gif` muestra el error sin ir a la red;
  - quitar la foto: abre el diálogo, "Cancelar" no llama a la API, "Quitar foto" la quita y vuelve a la inicial; el foco vuelve al disparador;
  - axe sin violaciones en el perfil cargado, con errores y con el diálogo abierto.

### Fase 3 — Baja
- `DeactivationForm` y `DeactivationDone` dentro de `ProfileScreen` (decisiones 8 a 11).
- **Tests:**
  - `rn23` el envío exige contraseña y una elección de reseñas: sin elegir, el error se anuncia en el `fieldset` y no se abre el diálogo ni sale ningún pedido;
  - `rn23` el aviso de seudonimización está visible antes de elegir, asociado a la opción "Conservarlas";
  - el diálogo resume la elección; "Cancelar" no llama a la API;
  - `rn23` confirmación con `keep` y con `delete`: el cuerpo es `{ currentPassword, reviews }`; con `204` queda el estado "Te diste de baja", con el foco en su título, sin token, sin marca de sesión, sin caché, sin redirección al login, y se publica `logout` en el canal entre pestañas;
  - `403 incorrect_password`: el error en el campo de contraseña con el foco ahí; la sesión sigue;
  - `rn23` `409 merchant_owner`: el mensaje para el dueño con el enlace de contacto; la sesión sigue;
  - con `role: 'admin'` no se muestra el formulario de baja;
  - `rn22` un Usuario sin verificar puede darse de baja;
  - axe en el formulario vacío, con errores, con el diálogo abierto y en el estado final.

### Fase 4 — Documentación y cierre
- `apps/web/README.md`: la ruta `/perfil` en el árbol, la sección "Imágenes" (`prepareImage`, subida firmada, `STORAGE_ORIGIN` y la CSP).
- `docs/sad.md`: en la web, la subida directa del navegador a Storage y el origen de Storage en la CSP; en el diagrama ya figura "subida con URL firmada".
- `docs/deployment.md`: `STORAGE_ORIGIN` en las variables de Vercel (Preview y Production), con la nota de que sin ella la foto no se sube.
- `docs/plans/2026-11-30_project-foundation.md` › Fase 5: tildar perfil y baja.
- `CHANGELOG.md` › `[Sin publicar]`: la pantalla de perfil y baja.
- Sin ADR nuevo: la variable y la CSP aplican el ADR 0013; se sumó una "Aclaración (#74)" en el 0013 sobre el origen de Storage en la CSP.
- `.agents/rules/web.md` y el skill `react-interface-engineering` (con permiso del usuario): la excepción del `fetch` a la URL firmada de Storage y `STORAGE_ORIGIN` como variable solo de servidor; `npm run agents:sync`.
- `/evaluate` antes del PR; commit, push y PR con permiso, `Closes #74` y `Refs: HU-24, RN-17, RN-22, RN-23, RNF-08`.

## Verificación
- `npm test`, `npm run lint` y `npm run typecheck` en verde desde la raíz; `npm run build -w apps/web` compila.
- A mano con `npm run dev`, la API, Mailpit y el seed (con permiso), y Storage configurado en la API y `STORAGE_ORIGIN` en la web si se quiere probar la foto:
  - entrar a `/perfil` sin sesión y volver ahí después del login;
  - cambiar el nombre y verlo en el saludo del inicio;
  - subir una foto vertical grande desde el celular (`npm run dev:https`) y ver que llega cuadrada, de 512 px, y que la consola no muestra violaciones de CSP; quitarla;
  - darse de baja con un cliente conservando las reseñas y ver la reseña firmada como "Usuario dado de baja"; con otro, borrándolas;
  - intentar la baja con el dueño del seed y ver el mensaje del `409`;
  - con dos pestañas abiertas, darse de baja en una y ver que la otra queda sin sesión.

## Riesgos
- **Formato del `PUT` a Supabase:** si la URL firmada no acepta el cuerpo binario, se usa `FormData` (como hace `uploadToSignedUrl` de `storage-js`) sin sumar la dependencia. Solo cambia `upload-to-signed-url.ts`. **Pendiente (2026-12-09):** todavía no hay acceso a un Storage real, así que solo se probó con MSW y contra el código de `storage-js`, que acepta el cuerpo binario con su `Content-Type`; la prueba a mano contra Storage queda para cuando haya acceso, antes de mergear.
- **Email de contacto del dueño:** `src/lib/contact.ts` sigue siendo provisorio (`correo-temporal@example.com`, no entrega a nadie): el equipo todavía no decidió cuál es. Queda como pendiente de release; hasta entonces el dueño no tiene a dónde escribir.
- **`STORAGE_ORIGIN` sin cargar en Vercel:** la foto no se sube (se ve igual: desde #75, `img-src` permite `https://*.supabase.co`), pero el resto del perfil y la baja funcionan. Va en el checklist del PR para que una persona la cargue antes de mergear.
- **`createImageBitmap` con `imageOrientation`** no existe en navegadores viejos: sin él la foto puede quedar rotada. Se acepta; el soporte está en Baseline.
- **Fotos HEIC del iPhone:** el selector con `accept` hace que iOS las convierta a JPEG; si llega otro tipo, el error local lo explica.
- **Deuda para #75:** `components/auth` (`UserNav`) importa `UserAvatar` de `components/profile`, y `components/profile` importa `FormAlert`, `ScreenHeading`, `PasswordInput` y `RequireSession` de `components/auth`. Con la navegación definitiva conviene mover lo compartido a una carpeta común.
- **La baja no tiene cupo de intentos en la API** (no hay rate limit sobre `POST /me/deactivate`), así que un access token robado permitiría probar contraseñas. No se arregla en la web: anotarlo como hallazgo en el PR y proponer un ticket de API.
