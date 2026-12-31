# 433 — Diseño común de las plantillas de mail y aviso de contraseña cambiada

- **Issue:** `#433` (Spec 20, `#432`) · Plan general: `docs/plans/2026-12-30_account-and-mail-flows.md`
- **Rama:** `feat/433-plantillas-de-mail-con-marca`
- **Alcance:** `apps/api/src/lib/mail/`, `apps/api/src/modules/auth/` (solo el reset de contraseña, para el aviso), un script en `apps/api/scripts/` y documentación. Sin cambios en la base, `@cartio/shared` ni `apps/web`.
- **Reglas:** RN-22 (el aviso al recuperar), RN-20 (la bienvenida del dueño), RNF-09 (sin datos personales en los logs).
- **Sin dependencias nuevas:** las plantillas son TypeScript puro (decisión D10 del plan general).

## Objetivo

Reemplazar el HTML mínimo de `templates.ts` por un diseño común con la marca, personalizar las seis plantillas y sumar `password_changed`, que por ahora se envía al recuperar la contraseña. Su envío al cambiarla con sesión llega en `#435`.

## Diseño

### Estructura de archivos (`apps/api/src/lib/mail/`)

| Archivo | Qué contiene |
|---|---|
| `layout.ts` (nuevo) | `renderLayout(content: MailContent): { html, text }`, con las piezas comunes, y `escapeHtml` (se mudó acá; `templates.ts` lo reexporta) |
| `templates.ts` | `renderMail(input, webOrigin, { timeZone? })` arma el `MailContent` de cada `kind` y llama a `renderLayout`; mantiene `buildTokenLink` y reexporta `escapeHtml`, así no cambia ningún import. El tipo `MailContent` vive en `layout.ts` |
| `templates.test.ts` | Amplía los tests actuales (ver abajo) |

### Diseño del HTML (`renderLayout`)

- `<!doctype html>`, `<html lang="es">`, `<meta charset="utf-8">`, `<meta name="viewport">`, `<meta name="color-scheme" content="light">` y `<meta name="supported-color-schemes" content="light">`.
- **Texto de vista previa:** un `<div>` oculto (`display:none; max-height:0; overflow:hidden`) con el `preheader`, relleno con espacios invisibles para que la bandeja no muestre el resto.
- **Estructura:** un `<table role="presentation">` a lo ancho con fondo `#fff6e9` (`cream`) y adentro una tabla de 560 px de ancho máximo:
  1. **Wordmark:** "cartio" en texto, 28 px y peso 800, color `#111111`, con un cuadrado `#ff6125` antes como marca. No usa imagen.
  2. **Tarjeta:** fondo `#ffffff` (`paper`), `border:2px solid #111111` y una sombra dura de 4 px (`box-shadow`, que Outlook ignora sin romper nada). Tiene:
     - título `<h1>` de 24 px;
     - saludo y párrafos de 16 px con interlineado 1,5;
     - el bloque `details`, si lo hay: una tabla con fondo `#f6eddc` (`sunken`) y etiquetas en `#5c5650`;
     - el botón: un `<a>` dentro de una celda con fondo `#ff6125` y borde de 2 px en `ink`, texto `#111111` en negrita (nunca blanco sobre naranja, `docs/design.md`), 44 px de alto, con relleno en la celda para que también se vea en Outlook;
     - "¿El botón no funciona? Copiá y pegá este enlace:" y la URL en texto, en `#375ac7`;
     - el vencimiento y la nota de seguridad en `#5c5650`.
  3. **Pie**, fuera de la tarjeta, en `#5c5650` y 13 px: el `reason`, "Si no fuiste vos, podés ignorar este mail", y "Cartio · Corrientes, Argentina".
- **Fuentes del sistema:** `-apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif`.
- **Escape:** todo valor dinámico pasa por `escapeHtml`, y las URL también en el `href`.
- **Sin imágenes ni rastreo:** cero `<img>`, sin píxeles y sin parámetros `utm_*`.

### Texto plano

Mismo orden: título, saludo, párrafos, detalles (`Etiqueta: valor`), `label: url`, vencimiento, nota de seguridad, `—`, `reason` y "Cartio · Corrientes, Argentina".

### Contenido por `kind`

| `kind` | Asunto | Texto de vista previa | Título | Contenido personalizado | Botón | Vence |
|---|---|---|---|---|---|---|
| `email_verification` | "Verificá tu email en Cartio" (pasa a "Te damos la bienvenida a Cartio: creá tu contraseña" en `#434`) | "Confirmá tu email para empezar a sumar sellos." | "Te damos la bienvenida a Cartio" | Nombre de pila; qué se hace con la cuenta: sumar sellos, canjear recompensas y dejar reseñas verificadas | "Verificar mi email" | 24 h |
| `owner_welcome` | "{Comercio} ya está en Cartio" | "Definí tu contraseña para entrar al panel." | "{Comercio} ya está en Cartio" | Comercio; quedaste como dueño; próximos pasos: cargar el menú, el programa de sellos y el equipo | "Definir mi contraseña" (el texto actual; pasa a "Crear mi contraseña" si se unifica con `#434`) | 24 h |
| `password_reset` | "Elegí una contraseña nueva para Cartio" | "Pediste cambiar tu contraseña." | "Elegí una contraseña nueva" | Nombre de pila; "Si no lo pediste, ignorá este mail: tu contraseña no cambia" | "Elegir contraseña nueva" | 1 h |
| `password_changed` (nuevo) | "Cambiaste tu contraseña de Cartio" | "Tu contraseña de Cartio se cambió hace un momento." | "Cambiaste tu contraseña" | `details`: Fecha ("31/12/2026 14:05 (hora de Argentina)"), Dispositivo ("Chrome en Android" o "Un dispositivo desconocido") y Sesiones ("Cerramos todas tus sesiones"); nota "Si no fuiste vos, recuperá tu cuenta ahora" | "Recuperar mi cuenta" (a `/recuperar-contrasena`) | — |
| `registration_attempt` | "Alguien intentó registrarse con tu email" (se mantiene el asunto actual: un test de integración de HU-01 lo exige) | "Tu cuenta sigue igual." | "Alguien intentó registrarse con tu email" | Que la cuenta sigue igual; si fuiste vos, ingresá o recuperá la contraseña | "Ingresar" (a `/ingresar`) | — |
| `merchant_onboarding_request` | "Nueva solicitud de comercio: {Comercio}" (sin saltos de línea) | "{Comercio} quiere sumarse a Cartio." | "Nueva solicitud de comercio" | párrafos `Etiqueta: valor` con comercio, tipo, dirección, contacto, teléfono y notas (no usa el bloque `details`, para conservar el texto que ya probaban los tests de #291) | "Cargar en el panel" | — |

El texto de `email_verification` en este ticket sigue diciendo "verificar", porque el flujo todavía pide la contraseña en el enlace. El cambio de texto a "creá tu contraseña" va con `#434`.

### Aviso `password_changed` al recuperar la contraseña

- `MailTemplateInput` suma `{ kind: 'password_changed'; to; name; changedAt: Date; device: string | null; sessionsClosed: 'all' | 'others' | 'none' }`. En este ticket solo se usa `'all'`.
- **`auth.service.ts › resetPassword`:** dentro de la transacción ya bloquea al usuario (`lockActiveCustomer`). Pasa a devolver `{ email, name }` del usuario bloqueado; hace falta extender la consulta del repositorio para traer esos dos campos. Se devuelven **después** de que la transacción hizo commit.
- **`auth.controller.ts › resetPassword`:** recibe además el `userAgent`, que la ruta toma de `req.get('user-agent')`. Después de `204` llama a `mailer.sendInBackground(renderMail({ kind: 'password_changed', …, device: describeDevice(userAgent) }))`, con `describeUserAgent` de `auth-user-agent.ts` ("Chrome en Android" o `null`).
- Si el reset falla (enlace inválido), no se envía nada.
- **Fecha:** `Intl.DateTimeFormat('es-AR', …).formatToParts` armada a mano como `31/12/2026 14:05 (hora de Argentina)`, para no depender del formato regional de cada ICU. La zona llega desde `env.BUSINESS_TZ` por `businessTimeZone` en `AuthControllerDeps`.

### Tope diario (`mailer.ts`, D11)

Dos topes en `mailer.ts`:

- **Tope diario (150):** `if (sentToday >= dailyLimit && !PRIORITY_KINDS.has(mail.kind))`, con `PRIORITY_KINDS = new Set(['email_verification', 'password_reset', 'password_changed'])`.
- **Tope duro (190, agregado tras `/evaluate`):** `if (sentToday >= hardLimit)` corta todos los tipos y registra `mail.skipped_hard_limit`. Sin él, la recuperación y el aviso (que ahora pasan el tope de 150) permitirían agotar los 200 mails de Mailjet con muchas IP y emails, y la verificación de personas reales fallaría. Deja 10 mails de margen.

`POST /auth/reset-password` no tiene límite de intentos a propósito: lo protege el token de un solo uso y de 256 bits, y cada envío de aviso cuenta contra el tope duro.

### Vista previa en local

- `apps/api/scripts/preview-mails.ts`: arma cada `kind` con datos de ejemplo y los escribe en `os.tmpdir()/cartio-mail-preview/<kind>.html` y `.txt`. Al final imprime la ruta.
- En `apps/api/package.json` suma el script `"mail:preview": "node --conditions=@cartio/source scripts/preview-mails.ts"`. No es una dependencia nueva.
- En `docs/deployment.md` o `apps/api/README.md`, una línea sobre cómo ver los mails en Mailpit y con el script.

## Tests (`templates.test.ts`, `mailer.test.ts`, `auth.service.test.ts`)

- Cada `kind` produce `subject`, `text` y `html` no vacíos, con `lang="es"`, el texto de vista previa y el título.
- **Escape:** un nombre `<script>&"'` aparece escapado en el HTML y literal en el texto. Un `merchantName` con `\r\n` no rompe el asunto.
- **Sin imágenes ni rastreo:** ningún HTML contiene `<img`, `utm_` ni `http://`, salvo los enlaces propios a `webOrigin`.
- Los enlaces con token van en el fragmento (`#token=`), nunca en la query.
- El botón y el enlace en texto apuntan a la misma URL.
- `password_changed` muestra la fecha en horario de Argentina (fecha fija de prueba: `2026-12-31T17:05:00Z` se muestra como `31/12/2026 14:05 (hora de Argentina)`) y "Un dispositivo desconocido" si el `device` es `null`.
- **`rn22 resetPassword devuelve el destinatario del aviso solo si consume el enlace`:** con un token inválido, la operación falla y no devuelve datos.
- **Tope diario:** con el cupo lleno, `password_reset` y `password_changed` se envían y `registration_attempt` se salta.
- Ningún log de mail incluye `to` ni el token. Se verifica con el logger simulado.

## Documentación

- `docs/sad.md`, en la sección de plantillas: seis plantillas con diseño común, sin imágenes ni rastreo, prioridad en el tope diario y el script de vista previa.
- `docs/business_rules.md`, RN-22: "Al recuperar la contraseña se avisa por mail del cambio, con la fecha y el dispositivo".
- `CHANGELOG.md` en `[Sin publicar]`.

## Verificación acotada

- `npm run lint:changed`
- `npm run typecheck -w apps/api`
- `npx vitest run --project unit src/lib/mail/` y `npx vitest run --project unit src/modules/auth/auth.service.test.ts` en `apps/api`. Si se tocó la consulta del repositorio, también el test de integración del reset de `auth`.
- `npm run mail:preview -w apps/api` y revisión manual en Mailpit (`docker compose up -d`): Gmail web y un celular, si se puede mandar a una casilla de prueba (con permiso).
