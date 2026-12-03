# Plan: adaptadores de mails y de Storage

Fecha: 2026-12-03 · Issue: #34 (spec #14) · Rama: `feat/34-adaptador-de-mails` · Estado: En curso

## Contexto

La API necesita mandar los mails de cuenta (ADR 0005, nota del 2026-11-30): Mailpit por SMTP en local y la API HTTPS de Mailjet en prueba y producción, porque Render gratuito bloquea SMTP. El desacople del 2026-12-01 (#119) sumó a este ticket el adaptador de Storage, para que el perfil con foto (#40), las imágenes del comercio (#44) y las fotos de reseñas (#62) no dependan entre sí.

Se apoya en el #32 (ya en `develop`): `logger.ts` (pino) y `ApiError` en `middlewares/problem.ts`.

## Criterios de aceptación (#34)

- [x] Dos transportes según `MAIL_TRANSPORT`: SMTP (Mailpit) y la API HTTPS de Mailjet con `fetch`
- [x] El envío ocurre después de responder, con los errores capturados y logueados
- [x] Tope global de 150 mails por día; al llegar, solo salen las verificaciones
- [x] Plantillas con el nombre escapado y enlaces con el token en el fragmento
- [x] Tests con un transporte falso
- [x] Adaptador de Storage (URLs firmadas de Supabase Storage)

## Decisiones (acordadas el 2026-12-03)

1. **Sin conectar todavía a `server.ts` ni a `createApp`.** Los consumidores (#35, #38, #40) los conectan. Así no se suman variables obligatorias en producción (`WEB_ORIGIN`, `MAIL_FROM`) que romperían el arranque del deploy de Render antes de cargarlas.
2. **Tope diario en memoria**, por día UTC (como Mailjet). Se pierde cuando Render duerme o reinicia; el respaldo es el tope propio de Mailjet (200 por día). **Disparador para pasarlo a la base:** que los mails del día se acerquen a 150 o que se pierda una verificación por el tope de Mailjet.
3. **Rutas de la web para los enlaces** como constantes en `packages/shared` (`webPaths`): `/verificar-email`, `/recuperar-contrasena` y `/definir-contrasena`. Las usan la API (plantillas) y la web (#72, #73).
4. **Sin reintentos en Mailjet:** un fallo se loguea como `mail.failed`; el usuario puede pedir el reenvío (3 por hora) y Mailjet reintenta la entrega de su lado.
5. **Storage sin Supabase en local:** sin `SUPABASE_URL`, el adaptador responde 503 `storage_not_configured`. Los tests usan un `fetch` falso.

## Diseño

### `apps/api/src/lib/mail/`
- `mail-config.ts`: `loadMailConfig(env)`.
  - `MAIL_TRANSPORT`: `smtp` | `mailjet` (por defecto `smtp`; en producción, obligatorio `mailjet`).
  - `SMTP_HOST` y `SMTP_PORT`: por defecto `localhost` y `1025`.
  - `MAILJET_API_KEY` y `MAILJET_API_SECRET`: obligatorias con `mailjet`.
  - `MAIL_FROM`: obligatoria en producción; en desarrollo, `Cartio <no-reply@cartio.local>`.
  - `WEB_ORIGIN`: obligatoria en producción; en desarrollo, `http://localhost:5173`.
  - Los errores nombran la variable sin su valor, como `loadEnv`.
- `transports.ts`: `MailTransport` con `send(message)`.
  - SMTP con `nodemailer`, cargado con `import()` dinámico solo en ese transporte (docs/stack.md).
  - Mailjet v3.1 (`POST https://api.mailjet.com/v3.1/send`) con `fetch`, autenticación Basic y `AbortSignal.timeout(10_000)`.
- `templates.ts`: plantillas en español, con texto y HTML; el nombre escapado con `escapeHtml` propio; los enlaces con `WEB_ORIGIN` + `webPaths` y el token en `#token=…`.
  - `email_verification` (24 h, RN-22), `password_reset` (1 h, RN-22), `owner_welcome` (definir la contraseña, 24 h, RN-20) y `registration_attempt` (aviso a la dueña de un email ya registrado, HU-01).
- `mailer.ts`: `createMailer({ transport, clock, logger, dailyLimit })`.
  - `sendInBackground(mail)`: no devuelve promesa; el envío arranca con `setImmediate`, después de que el controlador responde.
  - Tope de 150 por día UTC; al llegar, solo pasa `email_verification` y el resto se loguea como `mail.skipped_daily_limit`.
  - Errores capturados y logueados como `mail.failed`; `mail.sent` al enviar. Los logs llevan `kind` y `transport`, **nunca el email ni el token**.
  - `drain()`: espera los envíos en curso, para el apagado ordenado.

### `apps/api/src/lib/storage/`
- `storage-config.ts`: `loadStorageConfig(env)` con `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `STORAGE_BUCKET` (por defecto `images`).
- `storage.ts`: `ImageStorage` y `createImageStorage(config, { fetchImpl })`.
  - `createSignedUpload({ folder, ownerId, contentType })` → `{ path, uploadUrl, token }`. La ruta la elige el servidor: `<folder>/<ownerId>/<uuid>.<ext>`, con `folder` en `avatars` | `merchants` | `reviews` y `contentType` en JPG, PNG o WebP (RN-17).
  - `getUploadedObject(path)` → `{ size, contentType }` o `null`: el servidor verifica la subida (RN-17).
  - `remove(paths)`: borra los archivos (RN-17, RN-23).
  - `publicUrl(path)`.
  - Sin configuración: todo responde `ApiError(503, 'storage_not_configured', …)`.

### `packages/shared`
- `webPaths`: las tres rutas, exportadas desde `src/index.ts`.

## Dependencias (con OK, 2026-12-03)

| Paquete | Versión | Workspace | Nota |
|---|---|---|---|
| `nodemailer` | 10.6.2 | `apps/api` | La última 10.x instalable el día de la instalación (excepción por seguridad de docs/stack.md); la 10.6.3 tiene menos de 3 días |
| `@types/nodemailer` | 8.0.2 | `apps/api` (dev) | |
| `@supabase/storage-js` | 2.119.0 | `apps/api` | Sin avisos; la 2.120.0 no cumple el mes |

## Tests (Vitest, proyecto `unit`)

Se escribieron con `node:test`. El #33 se mergeó antes en `develop` y pasó la API a Vitest; al traer `develop` a esta rama, los tests de `lib/` pasaron a importar `describe` e `it` de `vitest` (CONTRIBUTING › dos tickets en el mismo lugar).

- `mailer.test.ts`: no espera el envío; error del transporte capturado y logueado sin el email; tope (el 151 se saltea, salvo las verificaciones); el contador se reinicia al día siguiente; `drain()`.
- `templates.test.ts`: nombre con `<script>` escapado; token en el fragmento y nunca en el query; `WEB_ORIGIN` sin `/` final.
- `transports.test.ts`: Mailjet con `fetch` falso (cuerpo, Basic, 4xx/5xx, timeout).
- `mail-config.test.ts`: faltantes y valores inválidos nombrados sin su valor; producción exige `mailjet`, `MAIL_FROM` y `WEB_ORIGIN`.
- `storage.test.ts`: ruta generada por el servidor; tipo no permitido; sin configuración, 503; errores de Supabase.
- Prueba manual: un mail real a Mailpit con el transporte SMTP.

## Fases

### Fase 0 — Rama y plan · Estado: Hecha
- [x] Rama `feat/34-adaptador-de-mails` desde `origin/develop` (`b855bac`).
- [x] Este plan.

### Fase 1 — Dependencias · Estado: Hecha
- [x] `nodemailer` 10.6.2, `@supabase/storage-js` 2.119.0 y `@types/nodemailer` 8.0.2 en `apps/api`. Una sola versión de cada una; `npm audit --omit=dev`: 0; sin scripts de instalación.

### Fase 2 — Implementación y tests · Estado: Hecha
- [x] `lib/mail/` (`mail-config.ts`, `transports.ts`, `templates.ts`, `mailer.ts`), `lib/storage/` (`storage-config.ts`, `storage.ts`) y `webPaths` en `packages/shared`, con 35 tests nuevos.
- [x] El log de `mail.failed` lleva el motivo solo de los errores propios (`MailDeliveryError`): los de SMTP pueden traer la dirección del destinatario.
- [x] `npm test` (85 de scripts, 87 de la API y 2 de shared), `npm run lint`, `npm run typecheck` y `npm run build` en verde.
- [x] Prueba manual con Mailpit (`dist/` y transporte SMTP): llegó "Verificá tu email en Cartio" de `Cartio <no-reply@cartio.local>`, con el enlace `http://localhost:5173/verificar-email#token=…` y el nombre escapado en el HTML.

### Fase 3 — Documentación y cierre · Estado: En curso
- [x] `docs/sad.md` (Mails: adaptador, logs, tope en memoria y plantillas; Imágenes: adaptador de Storage), `docs/deployment.md` (variables y validación en producción), `apps/api/.env.example`, `docs/stack.md` (nodemailer 10.6.2) y `CHANGELOG.md`.
- [x] `/evaluate`, sin hallazgos altos. Resueltos los 5 medios:
  - Storage solo lee, borra o publica rutas con la forma que arma el servidor (`isImagePath`);
  - `verifyUploadedImage` valida en el servidor el tipo y los 2 MB de lo subido y, si no cumple, lo borra (RN-17);
  - el test del `ownerId` verifica el error y que no se llame a Supabase;
  - test de la falla de red de Mailjet;
  - `packages/shared/README.md` menciona `webPaths`.

  También los bajos: el transporte recibe solo `to`, `subject`, `text` y `html`; timeouts y tipo `Transporter` en SMTP; sin saltos de línea en el nombre del remitente; `drain()` en bucle; saludo "Hola:" sin nombre; tests de `SMTP_PORT`, configuración parcial de Storage y 503 de `createSignedUpload`; `sad.md`, `.env.example` y `apps/api/README.md`.

  **Justificado sin cambio:** las verificaciones pasan el tope sin un límite propio, como pide RNF-08; las protegen los límites por email y por IP de RNF-08 en las rutas del #35 y el #37. El contador cuenta también los envíos que fallan (conservador, como Mailjet). Fuera de este ticket: las secciones duplicadas de `CHANGELOG.md` (vienen de entradas anteriores) y mover `ApiError` fuera de `middlewares/` (#32).
- [x] Commit, push y PR #133 con `Closes #34`.
- [x] Conflictos con `develop` después del #33 (Vitest), resueltos con un merge de `develop` en la rama, sin reescribir la historia:
  - `CHANGELOG.md`: quedan las entradas del #34 y del #33;
  - `package-lock.json`: el de `develop` más `npm install`, que suma `nodemailer`, `@supabase/storage-js` y `@types/nodemailer` (`npm audit --omit=dev`: 0);
  - los 5 archivos de tests de `lib/` importan de `vitest`;
  - typecheck, lint y build en verde; `npm test` con 98 tests de la API (unitarios e integración con Testcontainers), 85 de scripts y 2 de shared.

## Fuera de alcance

- Conectar el mailer y el storage a rutas o al arranque: #35, #38, #40, #44 y #62.
- Registro, verificación, recuperación y bienvenida (los flujos): #35 y #38.
- Diagnósticos y mediciones del deploy: #31. Vitest: #33.
