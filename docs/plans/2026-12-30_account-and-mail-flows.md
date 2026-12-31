# Plan: flujos de cuenta y mails profesionales

Fecha: 2026-12-30 · Estado: Propuesto (pendiente de aprobación)

Plan general del **Spec 20** (#432), como `2026-12-19_course-feedback.md`. Cada ticket se trabaja aparte: un issue, una rama, un plan y un PR hacia `develop`.

## Problema

1. **Registro confuso.** `/registrarse` pide una contraseña y el enlace del mail pide **otra** ("contraseña nueva"). La primera solo sirve para entrar sin verificar, y al verificar se reemplaza y se cierran las sesiones. Parece que el enlace lleva a la recuperación de contraseña.
   - El segundo pedido existe a propósito (RN-22). Evita el **secuestro de cuenta antes del registro**: alguien se registra con un email ajeno y una contraseña que conoce, y cuando la verdadera dueña verifica, esa contraseña queda válida.
   - La regla está bien, pero la forma de cumplirla confunde.
2. **No se puede cambiar la contraseña con la sesión iniciada.** Solo existe la recuperación con el enlace del mail.
3. **No avisa cuando la contraseña cambia.** Es una práctica estándar: si el cambio no lo hizo la persona, se entera.
4. **Mails básicos.** `apps/api/src/lib/mail/templates.ts` arma párrafos sueltos y un enlace: no tiene diseño de marca, botón, texto de vista previa ni pie.

## Decisiones

Las marcadas con **(confirmar)** se validan al aprobar el plan. Si no hay objeción, quedan como están.

- **D1. La contraseña se elige solo desde el enlace.** El registro pide nombre, email y términos. La cuenta se crea pendiente, con el hash Argon2id de un secreto aleatorio que nadie conoce: es el mismo mecanismo que la bienvenida del dueño (RN-20), así que `users.password_hash` sigue `NOT NULL` y no hace falta migración. La contraseña se elige en el enlace, y ese paso verifica el email. Descartado: pedir la contraseña al registrarse y que el enlace solo confirme el email, porque vuelve a abrir el secuestro de cuenta.
- **D2. Al elegir la contraseña desde el enlace de registro se inicia sesión sola.** El enlace prueba que el email es tuyo y acabás de elegir la contraseña, así que pedir el login de nuevo sobra. `POST /auth/verify-email` pasa de `204` a `200 { email }`, y el formulario inicia la sesión desde el navegador con `session.login` usando ese email y la contraseña que se acaba de escribir. Así la sesión no se crea en el servidor de Next (ADR 0004 y 0014). Detalle en `docs/plans/434-registration-password-from-link.md`.
- **D3. El reenvío del enlace es público y por email.** `POST /auth/resend-verification` recibe `{ email }` sin sesión y responde siempre `202`. Mantiene los límites actuales: 3 por hora por email y 10 por hora por IP (RN-22, RNF-08). La versión que pedía sesión desaparece: el aviso para cuentas sin verificar que ya existen usa el email de su propia sesión.
- **D4. Registrarse de nuevo con una cuenta pendiente reenvía el enlace.** Comparte el cupo con el reenvío. La respuesta es la misma en todos los casos (HU-01).
- **D5. Recuperar la contraseña también verifica.** Si una cuenta pendiente pide "Me olvidé la contraseña", el enlace de recuperación también verifica el email, porque abrirlo prueba que es suyo.
- **D6. Cambio de contraseña con sesión** en `/perfil/seguridad`, con la ruta `POST /api/v1/me/password`:
  - pide la contraseña actual y la nueva;
  - tiene la casilla "Cerrar sesión en los otros dispositivos", **marcada por defecto (confirmar)**;
  - la sesión actual siempre sigue abierta: se revocan las demás familias y se conserva la del `sid` del access token.
- **D7. Las cuentas de demo no pueden cambiar la contraseña (confirmar).** Con el modo demo activo y un email de demo (`isDemoAccountEmail`), la API responde `403 demo_account_locked`. La comparten varias personas y cambiarla rompe la demo.
- **D8. Aviso "Tu contraseña cambió".**
  - **Se envía:** después de recuperarla con el enlace y después de cambiarla con la sesión iniciada.
  - **No se envía** cuando se elige por primera vez, con el enlace de registro o con la bienvenida del dueño.
- **D9. No hay un mail de "Tu cuenta está lista" al activarla (confirmar).** Al elegir la contraseña ya entrás a la app, y otro mail gastaría el cupo diario.
- **D10. Plantillas sin dependencias nuevas:**
  - un diseño común escrito en TypeScript, con tablas y estilos inline para que se vea bien en Gmail, Outlook y Apple Mail;
  - el logo es un **wordmark de texto (confirmar)**, sin imágenes externas, porque muchos clientes de correo las bloquean y una imagen remota sirve para rastrear la apertura;
  - la versión en texto plano sale del mismo contenido;
  - descartados MJML y react-email: suman dependencias y un paso de build para seis plantillas.
- **D11. Prioridad dentro del cupo diario** (150 mails por día, el tope gratis de Mailjet; `mailer.ts`). Hoy solo la verificación pasa el tope. Pasan a pasarlo también la recuperación y el aviso de contraseña cambiada, porque son mails de seguridad. El aviso de intento de registro y la solicitud de comercio siguen respetando el tope.

## Flujos

### 1. Crear cuenta (HU-01, RN-22)

```
/registrarse ──(nombre, email, términos)──► POST /auth/register ──► 202 "Revisá tu email para continuar"
                                                   │ (mail después de responder, setImmediate)
       ┌───────────────────────────────────────────┼───────────────────────────────────────┐
  email nuevo                           cuenta pendiente                         cuenta activa
  crea la cuenta pendiente              enlace nuevo (cupo 3/h)                  no toca nada
  mail: bienvenida                      mail: bienvenida                         mail: intento de registro
       └──────────────► /verificar-email#token=… "Creá tu contraseña" ──► POST /auth/verify-email
                                     verifica, guarda el hash, revoca sesiones viejas e inicia sesión ──► /
```

- **Pantalla "Revisá tu correo":**
  - muestra el email que escribiste;
  - botón "Reenviar el enlace", con una espera visible de 60 s y como máximo 3 por hora;
  - enlace "¿Te equivocaste de email? Volver".
- **Enlace vencido o usado:** "Este enlace venció o ya se usó", con un campo de email y "Mandar un enlace nuevo".
- **Login con una cuenta pendiente:** "Email o contraseña incorrectos", como cualquier fallo. Debajo ya está "Me olvidé la contraseña", que también la activa (D5).
- **Cuentas pendientes creadas antes de este cambio:** siguen pudiendo entrar con su contraseña y ven el aviso de verificación de siempre. Al abrir el enlace eligen la contraseña con la pantalla nueva.

### 2. Me olvidé la contraseña (HU-23, RN-22)

No cambia, salvo D5 y D8:

1. `/recuperar-contrasena` pide el email. La respuesta es siempre la misma, con límite de 3 por hora.
2. Llega el mail de recuperación, con un enlace que vence en 1 h.
3. "Elegí una contraseña nueva". Al guardar, en una sola operación:
   - se consume el enlace;
   - se cambia la contraseña;
   - se cierran todas las sesiones;
   - si la cuenta estaba pendiente, se verifica.
4. Se manda el aviso "Tu contraseña cambió" y se vuelve a `/ingresar` con "Listo, ya podés ingresar con tu contraseña nueva".

### 3. Cambiar la contraseña con sesión (HU-31 y RN-46, nuevas)

1. `/perfil/seguridad`, en el sidebar del perfil y entre "Perfil" y "Sesiones", con estos campos:
   - "Contraseña actual";
   - "Contraseña nueva", de 10 caracteres o más, con el botón para mostrarla;
   - la casilla "Cerrar sesión en los otros dispositivos".
2. `POST /api/v1/me/password` con `{ currentPassword, newPassword, signOutOtherSessions }`:

| Caso | Respuesta |
|---|---|
| Cambio correcto | `204` |
| La contraseña actual no coincide | `403 invalid_password`, el mismo código que usa la baja |
| La nueva es igual a la actual | `400 password_unchanged` |
| Cuenta de demo con el modo demo activo | `403 demo_account_locked` |
| Demasiados intentos (5 cada 15 min por usuario) | `429` |

3. Si el cambio sale bien, en una sola operación:
   - se cambia la contraseña;
   - se anulan los enlaces de recuperación pendientes;
   - si se marcó la casilla, se revocan las otras sesiones.

   Después se manda el aviso y aparece el banner "Cambiaste tu contraseña".

### 4. Catálogo de mails: qué, cuándo y a quién

| `kind` | Cuándo se envía | A quién | Asunto | Botón | Vence | ¿Pasa el tope diario? |
|---|---|---|---|---|---|---|
| `email_verification` | Registro nuevo, nuevo registro de una cuenta pendiente o reenvío | El email registrado | "Te damos la bienvenida a Cartio: creá tu contraseña" | "Crear mi contraseña" | 24 h | Sí |
| `owner_welcome` | El administrador da de alta un comercio con un dueño sin cuenta o sin verificar (RN-20) | El dueño | "{Comercio} ya está en Cartio" | "Crear mi contraseña" | 24 h | Sí |
| `password_reset` | "Me olvidé la contraseña" con un email de una cuenta activa | La cuenta | "Elegí una contraseña nueva para Cartio" | "Elegir contraseña nueva" | 1 h | Sí (D11) |
| `password_changed` (nuevo) | Después de recuperarla o de cambiarla con sesión | La cuenta | "Cambiaste tu contraseña de Cartio" | "¿No fuiste vos? Recuperá tu cuenta" | — | Sí (D11) |
| `registration_attempt` | Registro con el email de una cuenta activa | La cuenta | "Alguien intentó crear una cuenta con tu email" | "Ingresar" | — | No |
| `merchant_onboarding_request` | El formulario `/sumar-comercio` (#291) | `ADMIN_CONTACT_EMAIL` | "Nueva solicitud de comercio: {Comercio}" | "Cargar en el panel" | — | No |

**Reglas comunes:**
- Se envían siempre después de responder (`sendInBackground` con `setImmediate`). El tiempo de respuesta nunca revela si un email existe.
- Los tokens van en el fragmento (`#token=`). La base guarda solo su hash.
- Cada dato que escribió una persona se escapa en el HTML y se le sacan los saltos de línea en el asunto.
- No llevan imágenes externas, píxeles de rastreo ni enlaces con parámetros de seguimiento.
- Los logs guardan solo `kind` y `transport`, nunca el destinatario ni el token (RNF-09).

### 5. Diseño común de las plantillas

```
┌──────────────── fondo cream #fff6e9 ────────────────┐
│  cartio  (wordmark de texto, ink)                    │
│ ┌──────── tarjeta paper, borde ink de 2px ─────────┐ │
│ │ Título (h1, 24px)                                │ │
│ │ Hola, Ana:                                       │ │
│ │ Párrafos (16px, ink)                             │ │
│ │ ┌ detalles (sunken): Fecha · Dispositivo ┐       │ │
│ │ [  Botón orange con texto ink, borde ink  ]      │ │
│ │ ¿El botón no funciona? Copiá este enlace: …      │ │
│ │ El enlace vence en 24 horas.                     │ │
│ └──────────────────────────────────────────────────┘ │
│ Recibiste este mail porque … · Si no fuiste vos, …   │
│ Cartio · Corrientes, Argentina · contacto            │
└──────────────────────────────────────────────────────┘
```

- **Las piezas** son un texto de vista previa oculto, el wordmark, el título, el saludo con el nombre de pila, los párrafos, un bloque de detalles opcional, el botón (que funciona en Outlook), el enlace en texto, el vencimiento, una nota de seguridad y un pie con el motivo del envío.
- **Formato:** ancho máximo de 560 px, `lang="es"`, `<meta name="color-scheme" content="light">`, fuentes del sistema y los colores de los tokens de `docs/design.md`. Respeta los contrastes de ese documento: nunca texto blanco sobre `orange`.
- **Personalización por plantilla:** el nombre de pila, el nombre del comercio, qué se puede hacer con la cuenta (sellos, canjes, reseñas), y la fecha y hora (en horario de Argentina) y el dispositivo del cambio.
- **Vista previa en local:** se ven en Mailpit (`docker compose`). Además, un script `npm run mail:preview -w apps/api` escribe los HTML en una carpeta temporal para revisarlos en el navegador.

## Tickets

Spec 20 (issue padre). Cada ticket se aprueba en plan mode antes de programar. Los tres de la API tocan `apps/api/src/modules/auth/`.

| # | Ticket | Áreas | Bloqueado por |
|---|---|---|---|
| 20.1 (#433) | Diseño común de las plantillas y aviso de contraseña cambiada al recuperarla | api, docs | — |
| 20.2 (#434) | Registro con la contraseña elegida desde el enlace | api, shared, web, docs | #433 |
| 20.3 (#435) | Cambiar la contraseña desde el perfil | api, shared, web, docs | #433 |

El ticket #431 (quitar el badge repetido del panel del dueño) es independiente y va antes.

## Documentos que cambian

- `docs/business_rules.md`:
  - RN-22: registro sin contraseña, reenvío público, inicio de sesión al verificar y recuperación que verifica;
  - RN-46 (nueva): cambio de contraseña con sesión y aviso por mail.
- `docs/prd.md`: los criterios de HU-01, HU-23 y la historia nueva HU-31.
- `docs/roles.md`: el reenvío pasa a ser del visitante y suma una fila de cambio de contraseña.
- `docs/sad.md`: los endpoints de auth y la sección de plantillas.
- `docs/screens.md`: el registro, "Revisá tu correo", "Creá tu contraseña" y `/perfil/seguridad`.
- `GLOSSARY.md`: suma **Cuenta pendiente** si hace falta nombrarla en el código.
- `CHANGELOG.md`.

## Riesgos

- **Cupo de mails:** el reenvío público podría gastar el cupo diario. Lo cubren los límites por email y por IP, y el tope diario sigue frenando lo que no es de seguridad.
- **Cuentas pendientes que ya existen:** el plan de 20.2 incluye un test que demuestra que siguen entrando y verificando.
- **Clientes de correo:** el plan de 20.1 incluye una revisión manual en Mailpit, en Gmail web y en un celular.
