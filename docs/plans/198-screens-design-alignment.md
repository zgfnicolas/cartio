# Plan: pantallas implementadas según el artefacto de diseño (#198)

Fecha: 2026-12-11 · Spec 9 (#22), toca pantallas de #21 · Rama: `feat/198-pantallas-segun-el-artefacto`
Estado: fases 1 a 5 completas, más la ficha y el perfil en escritorio; falta el PR (el CHANGELOG y `/evaluate` están hechos).

## Objetivo y alcance

Las pantallas que ya existen en la web se ven y se recorren como en el artefacto [Cartio — diseño del MVP](https://claude.ai/artifact/PzySaKuh9pctYKXTCSEFTz), descrito en `docs/screens.md`: listado, filtros, ficha con menú y reseñas, favoritos, perfil, baja, ingreso, registro, verificación y recuperación. Se suman los cinco componentes del sistema que también van a usar las pantallas nuevas.

El detalle de cada cambio (L1, F3, P7…) está en el issue #198 › Detalle por pantalla; este plan no lo repite. Cada fase cita sus códigos.

**Regla del ticket:** se aplica el diseño del tablero, pero no se saca nada que ya funciona solo porque el tablero no lo muestra. Solo desaparece lo que el tablero reemplaza por otra cosa que hace lo mismo.

Fuera de alcance: todo lo marcado **Tarde** en el issue, la API, las migraciones y las dependencias nuevas. Solo `apps/web/` y `docs/`, con una excepción: un arreglo del mensaje de validación del nombre en `packages/shared/src/profile.ts` (commit `53842b5`), que sale de este ticket porque la web mostraba un error sin decir por qué.

## Decisiones tomadas

1. **`cream` vuelve a `#fff6e9`** (T1). `#e3dad8` era una prueba de un tono más neutro; con él `success` y `blue` no llegan a AA. `#fff6e9` es el color del artefacto, los íconos provisorios ya lo usan y con él pasan `ink`, `ink-muted`, `error`, `success` (4,7:1) y `blue` sin tocar otros tokens.
2. **Corazón marcado relleno `orange`** (L4), sin token nuevo. Se documenta en `design.md` como excepción a "sin íconos rellenos", igual que la estrella.
3. **"←" provisorio** en cada pantalla de segundo nivel mientras #186 (navegación) no entre. #186 lo reemplaza.
4. **El artefacto es la base, no la última palabra.** El usuario va a corregir inconsistencias del artefacto directamente en la web. Cuando una pantalla se aparta del tablero por decisión suya, se anota en `docs/screens.md` › Diferencias con lo implementado como resuelta a favor de la web.
5. **Listo para el modo oscuro.** El modo oscuro va en su propio ticket, después de que el artefacto lo defina. Mientras tanto, los componentes de este ticket usan solo los tokens de color (`bg-paper`, `text-ink`, `border-ink`…), nunca hexadecimales ni `white`/`black` sueltos, para que el modo oscuro sea redefinir los tokens y no tocar cada componente.

## Cambios respecto del issue

- **#95 ya entró** (`50f6dba`, "Cerca tuyo" en la web). Entonces:
  - La distancia en la tarjeta ya existe: se queda, con el estilo del tablero ("Tipo · 350 m · $$"), cuando el orden es por cercanía.
  - La hoja de filtros lleva "Ordenar" con "Mejor puntuados" y "Cerca tuyo" (F6), reusando el `LocationPermissionDialog` existente.
  - El resumen dice "ordenados por distancia" cuando corresponde (L6).
- **Pestañas (P7) y barra segmentada:** `SegmentedControl` se arma sobre `Tabs` del paquete `radix-ui`, que ya está instalado. Para ingreso y registro (I2) hay una variante de enlaces con `aria-current`, no de pestañas.
- **Favoritos desactivados (V5):** queda **Tarde**. `merchants-favorites.repository.ts` filtra `merchants.active = true`, así que la API no devuelve los desactivados.

## Base existente

- `apps/web/src/components/ui/`: botón, badge, tarjeta, diálogo (Radix, con `bg-ink/50`, foco y `StyleNonce`), campo, input, etiqueta y esqueleto, con tests y axe.
- Listado: `merchants-directory.tsx`, `merchant-card.tsx`, `merchant-filters-bar.tsx`, `merchant-filters-sheet.tsx` (antes `merchant-filters-dialog.tsx`), `merchant-list-skeleton.tsx`, `location-permission-dialog.tsx`. Filtros en la URL.
- Ficha: `merchant-profile-screen.tsx`, `merchant-menu-section.tsx`, `merchant-reviews-section.tsx`, `merchant-review-card.tsx`, `merchant-hours-list.tsx`, `merchant-profile-skeleton.tsx`.
- Favoritos: `favorite-button.tsx` (`aria-pressed`, oculto para el admin por RN-27), `favorites-screen.tsx`.
- Perfil y baja: `profile-screen.tsx`, `profile-photo.tsx`, `profile-name-form.tsx`, `deactivation-form.tsx` (ya distingue al dueño), `deactivation-done.tsx`, `user-avatar.tsx`.
- Cuenta: `login-form.tsx`, `register-screen.tsx`, `email-verification*.tsx`, `password-recovery.tsx`, `set-password-form.tsx`, `form-alert.tsx`, `screen-heading.tsx`.
- Rutas centralizadas en `src/lib/routes.ts`.

## Fases

Cada fase termina con sus tests y axe, `npm test`, `npm run lint` y `npm run typecheck` en verde, una revisión del render en el navegador (celular y escritorio) y **se detiene para revisión**. Un commit por fase, con permiso.

### Fase 1 — Componentes del sistema y `cream` (T1, T3, T4, L11) · Completa

| Lugar | Cambio |
| --- | --- |
| `src/components/ui/empty-state.tsx` | Centrado, sin tarjeta: círculo punteado de 64 px (número o ícono), `h2`, texto y acción opcional. Recibe el nivel del título. |
| `src/components/ui/segmented-control.tsx` | Variante pestañas (sobre `Tabs` de `radix-ui`) y variante enlaces (`aria-current="page"`). Activa en `ink` con texto blanco. |
| `src/components/ui/bottom-sheet.tsx` | Sobre el `Dialog` existente: abajo en el celular (radio arriba, manija de 32 × 4 px, título `h2`, acción opcional a la derecha, pie de acciones fijo), diálogo centrado desde `sm`. |
| `src/components/ui/chip.tsx` | Chip de filtro (botón con `aria-pressed`, `paper` o `blue-soft`) y chip quitable (con "✕" y nombre accesible "Quitar filtro …"). Área de 44 px. |
| `src/components/ui/banner.tsx` | Tipos `info`, `neutral`, `success`, `warning` y `error` según `screens.md` › Banners de estado: ícono, primera frase en negrita, `role` según el tipo (`alert` para error, `status` para el resto, configurable). |
| `globals.css`, `app/manifest.ts`, `app/layout.tsx`, `public/offline.html` | `cream` a `#fff6e9`; tests del manifest actualizados. |
| `docs/design.md` | Componentes: los cinco nuevos. Pendiente: saca `cream` y los componentes ya hechos. Contrastes al día. Excepción del corazón relleno. Tinte del logo de la tarjeta (L11). |

Tests: cada componente con Testing Library y axe (roles, estado accesible, teclado en pestañas y hoja, foco que vuelve al disparador).

Resultado y desviaciones:

- El fondo del diálogo pasó a `DialogOverlay`, exportado desde `dialog.tsx`, para que la hoja inferior use el mismo sin copiarlo.
- El tinte del logo de la tarjeta (L11) es `orange-soft` o `blue-soft`, no `lime` como en el artefacto: `design.md` reserva `lime` para la recompensa.
- La barra segmentada activa usa texto `paper` en lugar de `white`, por el punto 5 de las decisiones. El anillo de foco `blue` contrasta 3,1:1 con `ink`.
- `docs/screens.md` › Diferencias, fila 1 (`cream`), resuelta. `docs/plans/69-web-base-and-pwa.md` ya no da el motivo viejo del cambio de color.
- Revisión en el navegador con una página temporal, borrada al terminar: celular (375 px) y escritorio, con la hoja abierta en los dos.
- `npm run lint` marca 4 errores en `.github/modernize/.runtime/`, una carpeta de una herramienta local que está en `.gitignore` y no es del repo; CI no la ve. Sin esa carpeta, lint y formato pasan.

### Fase 2 — Listado y filtros (L1 a L10, F1 a F4, F6, F7) · Completa

| Lugar | Cambio |
| --- | --- |
| `app/page.tsx` | `h1` "Comercios", bajada en `ink-muted`. |
| `merchant-card.tsx` | Tarjeta baja sin portada: logo circular con iniciales y tinte estable por id (o `logoUrl`), "Tipo · distancia · $$", dirección en una línea, badges, línea y Puntuación o "Nuevo" (RN-14). |
| `favorite-button.tsx` | Corazón de trazo `ink` o relleno `orange`, sin `Check`; `aria-pressed` igual. |
| `merchants-directory.tsx` | Una columna en el celular, dos o tres desde `sm`; resumen "N comercios · ordenados por …"; vacíos con `EmptyState` (L7, L8); error en tarjeta con `role="alert"` (L9). |
| `merchant-filters-bar.tsx` | "Filtros · N" primero, chips rápidos con `Chip`, quitables en `blue-soft`; fila borde a borde, `scroll-snap`, sin recortar sombra ni foco. |
| `merchant-filters-dialog.tsx` → hoja | `BottomSheet` con Ordenar, Tipo, Cuándo, Puntuación mínima, Rango de precio y Etiquetas; borrador local que se aplica al confirmar; "Limpiar", "Cancelar" y "Ver comercios". Filtros en la URL como hoy. |
| `merchant-list-skeleton.tsx` | Forma de la tarjeta nueva. |

Resultado y desviaciones:

- `MerchantLogo` (`merchant-logo.tsx`) arma el círculo del logo o las iniciales con su tinte estable; lo van a reusar favoritos y la ficha.
- La tarjeta ya no muestra la portada: el tablero la reemplaza por el logo. Sin etiquetas de producto en la tarjeta, porque `MerchantCard` no las trae; la fila de badges lleva solo "Abierto ahora" o "Cerrado".
- El resumen dice "Más de N comercios" mientras haya más páginas: la lista es por cursor y la API no da el total.
- "Filtros · N" cuenta un filtro por chip quitable (tipo, abierto ahora, puntuación mínima, cada precio y cada etiqueta) más "Cerca tuyo". `countActiveFilters` reemplaza a `countAdvancedFilters`.
- Se fue el chip "Limpiar filtros" de la fila: lo reemplazan "Limpiar" en la hoja, los chips quitables y "Limpiar filtros" del vacío.
- Los chips rápidos de tipo ponen primero el elegido, como el tablero.
- Puntuación mínima: 3, 4 y 4,5 o más, como el tablero (antes 3,5, 4 y 4,5). Un `minScore=3.5` en la URL sigue andando y aparece como chip quitable.
- La hoja reemplaza a `merchant-filters-dialog.tsx` (renombrado a `merchant-filters-sheet.tsx`). "Ordenar" con "Cerca tuyo" llama a la misma lógica de ubicación del chip, con su diálogo de permiso.
- La barra de desplazamiento de la fila queda visible, como pedía #188.
- Revisión en el navegador contra la API local: celular y escritorio, hoja abierta, filtros aplicados en la URL, chips quitables y el vacío con la puntuación mínima.

### Fase 3 — Ficha, menú y reseñas (P1 a P11, R1 a R4; P12 y P13 si sobra tiempo; "Cómo llegar" opcional) · Completa

| Lugar | Cambio |
| --- | --- |
| `merchant-profile-screen.tsx` | Encabezado "←" y "Favorito"; portada de 150 px o bloque `sunken` con iniciales; `h1`, badges de tipo y precio y Puntuación; datos en líneas con ícono; "● Abierto · hoy de … a …" (RN-41) con `<details>` "Ver todos los horarios"; "Llamar", WhatsApp y redes; pestañas "Menú \| Reseñas (N)" con `?tab=resenas`. |
| `merchant-menu-section.tsx` | Chips de categorías que llevan a cada `h2`; tarjeta de producto con foto de 80 px a la izquierda, "Sin foto" y "Agotado hoy" tachado; pie de precios. |
| `merchant-reviews-section.tsx`, `merchant-review-card.tsx` | "Reseñas verificadas", "Visita verificada", línea compacta, productos en una línea, aspectos, "Volvería" y "Recomendado" en `caption`, respuesta en caja `sunken` con borde izquierdo; vacío con `EmptyState`. |
| `merchant-hours-list.tsx`, `merchant-profile-skeleton.tsx` | Horario de hoy y esqueleto con la forma final (CLS cercano a 0, con y sin portada). |

Resultado y desviaciones:

- "Cómo llegar" (Azul) entró: la ficha ya trae `location`, así que abre el recorrido de Google Maps con la latitud y la longitud. #97 sigue con el mapa.
- `FavoriteButton` suma `appearance="labeled"`: el Secundario "Favorito" de la ficha, con el mismo corazón y la misma lógica que la tarjeta.
- El horario de hoy (`formatTodayHours`) usa el día de Argentina (RN-40), con varias franjas, "las 24 hs" y "no abre". La semana entera queda en `<details>` "Ver todos los horarios".
- Servicios y medios de pago van en una línea cada uno; si el comercio no cargó ninguno, la línea no aparece (antes decía "Sin servicios informados").
- "Llamar" reemplaza al botón con el número; el `aria-label` lleva el número. WhatsApp y redes quedan como enlaces debajo.
- El logo se queda al lado del nombre (el tablero no lo dibuja, pero el dueño lo carga).
- Pestañas con `SegmentedTabs`: la elegida va en `?tab=resenas` con `router.replace`, así no suma historial. La página envuelve la ficha en `Suspense` por `useSearchParams`.
- Menú: un `h2` por categoría y `h3` por producto. Los chips de categorías son enlaces a cada sección y quedan fijos arriba al desplazarse (P12, sin la sombra al fijarse). La puntuación del producto se queda.
- Reseñas: la franja horaria pasa a la línea de la puntuación; las etiquetas y el resto del contexto, a una línea compacta. Las etiquetas y comentarios de cada producto se quedan.
- La ficha va en una columna de 480 px centrada también en escritorio (P13).
- Revisión en el navegador: celular y escritorio, pestañas con la URL. El comercio de demo no tiene menú ni reseñas: la tarjeta de producto y la reseña se verificaron con tests.

### Fase 4 — Favoritos, perfil y baja (V1 a V3, U1 a U6, B1 a B6) · Completa

| Lugar | Cambio |
| --- | --- |
| `favorites-screen.tsx` | "← Favoritos", "N comercios guardados", tarjeta nueva, vacío `11b` con "Explorar comercios" y foco en ese botón al quitar el último. |
| `profile-screen.tsx` y afines | Tarjeta con avatar, email y "Email verificado" (o el aviso), "Cambiar foto", campo nombre con "El email no se puede cambiar.", lista de accesos (Mi QR y Favoritos; "Mis reseñas" cuando exista su pantalla), "Cerrar sesión" y enlace "Darme de baja". |
| `app/perfil/baja/page.tsx`, `routes.ts`, `deactivation-form.tsx` | Pantalla propia `12e` con banner, caja de consecuencias sin números, opciones de reseñas, contraseña y la confirmación final de hoy (RN-23); dueño con `12f`. |

Resultado y desviaciones:

- `ScreenHeader` y `BackLink` (`components/navigation/screen-header.tsx`) arman el "← Título" provisorio de favoritos, perfil, baja y la ficha, en un solo lugar para que #186 lo reemplace.
- Perfil: la sección de la foto pasó a ser la tarjeta del usuario (avatar, nombre, email, "Email verificado" o "Email sin verificar") con "Cambiar foto" y "Quitar foto". El campo del nombre lleva "El email no se puede cambiar." debajo. "Cerrar sesión" usa la misma lógica que `UserNav`, que sigue en el inicio hasta #186.
- El administrador no ve Favoritos (RN-27) ni el enlace a la baja; el perfil le sigue explicando que no puede darse de baja desde la web.
- Baja (`/perfil/baja`, `DeactivationScreen`): el estado final "Te diste de baja" vive ahí, por encima de `RequireSession`. El orden es el del tablero: banner, consecuencias, reseñas, contraseña, "Darme de baja" y "Cancelar". Se agregaron a la lista "Se cierran todas tus sesiones." y "Tu nombre y tu email se reemplazan por datos anónimos.", y se quedaron las de empleado y dueño.
- Dueño (B6): el perfil no dice si la persona es dueña (su rol global es `customer`), así que `12f` aparece cuando la API responde `merchant_owner`: el aviso con el contacto, la caja, "Darme de baja" deshabilitado y "Volver al perfil". El nombre del comercio no aparece porque la API no lo manda.
- Favoritos: "Volver al inicio" pasó a "←". El contador sale de la lista cargada.
- Sin revisión en el navegador: las tres pantallas piden sesión y no hay una en el navegador integrado. Lo cubren los tests (contenido, foco, teclado y axe).

### Fase 5 — Cuenta (I1 a I7, E1 a E4, C1 a C3, C6) · recortable · Completa

| Lugar | Cambio |
| --- | --- |
| `ingresar`, `registrarse` | Barra segmentada de enlaces, textos del tablero, banner de error, pie "Ver el menú sin cuenta". `?next=` y enlaces de los mails intactos. |
| `email-verification*.tsx` | `01c` y el aviso en banner `blue-soft`. |
| `password-recovery.tsx`, `set-password-form.tsx` | `12a` a `12c`; "Guardar"; `/definir-contrasena` copia `12c`. |

**Resultado de la fase 5:**

- Marco común `auth-layout.tsx`: `AuthShell` (el `main`, con el logo y la columna de 480 px), `AuthCard` (sin caja en el celular, tarjeta con `shadow-lg` desde `sm`), `AuthTabs` (`SegmentedNav` "Iniciar sesión | Crear cuenta") y `AuthFooter` ("Ver el menú sin cuenta"). Lo usan las cinco páginas de sesión.
- `/ingresar`: título "Tus sellos, en una sola cuenta", "Me olvidé la contraseña" antes del botón "Iniciar sesión". El enlace "Registrate" lo reemplaza la barra.
- `/registrarse`: barra con "Crear cuenta" activa (el título queda solo para lectores de pantalla) y, al enviar, `01c`: círculo `blue-soft` con sobre, "Revisá tu email" y banner `info`.
- `FormAlert` es el `Banner` de error: lo hereda toda la web (también perfil y baja), con el mismo foco y anuncio.
- `EmailVerificationNotice`: banner `blue-soft` con el sobre, "Reenviar el enlace" y "Podés pedirlo hasta 3 veces por hora".
- Recuperación (`12a` a `12c`): "← Recuperar contraseña" con "Mandar enlace" y el aviso de 3 pedidos por hora; "← Revisá tu correo" con el banner de éxito (el mensaje neutro de la API), la caja del enlace de 1 h y "Mandar de nuevo"; "Contraseña nueva" con la caja `sunken` de las sesiones y, si el enlace no sirve, el banner "Este enlace venció o ya se usó". El botón es "Guardar"; `/definir-contrasena` usa lo mismo.
- Sin cambios de comportamiento: `next`, los enlaces de los mails, el foco al título al cambiar de estado y el mensaje neutro. Las diferencias con el tablero están en `screens.md`, fila 6.

### Cierre

- `docs/screens.md` › Diferencias con lo implementado: filas 1, 2, 6, 7, 8, 10, 13 y 14 resueltas; la 12 resuelta salvo "Sumá sellos acá" (#81 y #80) y las otras sucursales (v1.0); las filas 16 y 17 las decidió la web. Hecho.
- `CHANGELOG.md` en `[Sin publicar]`, `docs/sad.md` (la baja es `/perfil/baja`) y `apps/web/README.md` (rutas y componentes). Hecho.
- `/evaluate` antes del PR: tres pasadas, sin hallazgos altos ni medios en la última. Hecho.
- Pendiente fuera de este ticket: pasar al artefacto las filas 16 y 17 de `screens.md` (ficha y perfil en escritorio), que no tienen issue de seguimiento.
- PR a `develop` con `Closes #198`.

### Ficha en escritorio (pedido del usuario, después de la fase 4) · Completa

La columna de 480 px de P13 seguía el tablero `03-menu-desktop`, pero en la computadora parecía la versión del celular. Por decisión del usuario manda la web (`screens.md` › Diferencias, fila 16):

- Desde `lg` (64rem) la ficha mide hasta 72rem: portada de 240 px, logo de 64 px y, debajo, dos zonas. A la izquierda, en una tarjeta `paper` fija al bajar (`aside` "Datos del comercio"), la descripción, los datos, las acciones y la semana de horarios abierta. A la derecha, las pestañas.
- El menú pone los productos de a dos, con la foto de 96 px; las reseñas quedan en un ancho de lectura (`max-w-2xl`).
- En la tablet, una columna de 640 px; el celular no cambia.
- La semana de horarios se abre con `matchMedia` (`useMediaQuery`), porque `<details>` no se puede abrir solo con CSS en todos los navegadores. En el celular sigue plegada.
- El esqueleto tiene las mismas dos zonas, para que nada salte.

### Perfil en escritorio (pedido del usuario) · Completa

Lo mismo que la ficha (`screens.md` › Diferencias, fila 17): desde `lg` el perfil mide hasta 64rem y va en dos zonas. A la izquierda, fija al bajar, la tarjeta del usuario con el avatar arriba del nombre. A la derecha, en un ancho de lectura, "Tus datos" como tarjeta con su título (en el celular el título queda solo para lectores de pantalla), los accesos y una fila con "Cerrar sesión" y "Darme de baja". El esqueleto tiene las mismas zonas. La tablet va en una columna de 640 px y el celular no cambia. Sin revisión en el navegador: pide sesión.

## Riesgos a vigilar

- **No perder nada:** dirección, chips rápidos, WhatsApp y redes, foto de perfil, diálogo final de la baja, aspectos y "Volvería". Cada fase lo verifica en sus tests.
- **Accesibilidad:** pestañas con teclado, hoja con foco atrapado y devuelto, chips con nombre y estado, corazón que no depende solo del color.
- **Tests existentes:** muchos buscan textos que cambian ("Ingresar", "Más filtros", "Volver a comercios"); se actualizan junto con la pantalla, sin aflojar lo que prueban.
- **Choque con #186:** los "←" provisorios quedan en un solo componente fácil de reemplazar.
