# Plan: 10.8 · Escanear y sus resultados según el artefacto (#208)

Fecha: 2026-12-12 · Spec 10 (#23) · Rama: `feat/208-escanear-segun-el-artefacto`
Estado: fases 0 y 1 hechas (filas 18 a 35 de `docs/screens.md`); fase 2 hecha y commiteada; fase 3 hecha y commiteada; fase 4 hecha y commiteada; fase 5 hecha y commiteada; fase 6 hecha; `/evaluate` corrido y sus hallazgos medios corregidos; falta la revisión en el navegador, el issue de "Cómo activar la ubicación" y el PR.

## Objetivo y alcance

`/escanear` y sus pantallas de resultado se ven como en el artefacto [Cartio — diseño del MVP](https://claude.ai/artifact/PzySaKuh9pctYKXTCSEFTz): `05-sello-mobile`, los cinco `05-error-*` (`05-error-fuera-mobile`, `05-error-ubicacion-mobile`, `05-error-ya-sumaste-mobile`, `05-sello-errores-mobile`, `05-error-sin-verificar-mobile`) y `05d-exito-mobile`. Primero se compara y se anota en `docs/screens.md`; después se ajusta.

**Un solo cambio de comportamiento:** el permiso de ubicación se pide **junto con el de la cámara**, al tocar "Activar cámara y ubicación", y no después de leer el QR (decisión 2). El resto del flujo, el mapeo de errores de la API y las reglas quedan como están. Cambian además el aspecto, los textos que el tablero define y las acciones de cada resultado.

Fuera de alcance: la API, `packages/shared`, migraciones, dependencias nuevas, el cartón grande con el contador (#81), la invitación a reseñar (#83) y `/mi-qr` (#207). Solo `apps/web/` y `docs/`.

## Trabajo en paralelo con #207 (Mi QR)

#207 se hace al mismo tiempo, en otra rama. Los dos tickets tocan el mismo flujo ("✕ Sumar sello" / "✕ Mi QR") y tienen que decidir lo mismo sobre la navegación. **Archivos que pueden pisarse y propuesta de dueño:**

| Archivo | Qué haría #208 | Qué podría hacer #207 | Propuesta |
| --- | --- | --- | --- |
| `apps/web/src/components/navigation/app-shell.tsx` y su test | Lista de rutas de flujo sin barras en el celular | Lo mismo para `/mi-qr` | **Lo hace solo #208**, con las dos rutas (`routes.scan` y `routes.myQr`). #207 no lo toca |
| `apps/web/src/components/navigation/flow-header.tsx` (nuevo) | Encabezado "✕ título" del tablero | Lo necesita para "✕ Mi QR" y "✕ Sumar sello" (`05c`) | Lo crea #208 con la API de abajo. #207 lo usa si #208 entró antes; si no, deja su `MyQrHeader` y lo cambia en un ticket chico después |
| `apps/web/src/lib/navigation/destinations.ts` y su test | Destino provisorio "Escanear" | Podría tocar el destino `my-qr` | Lo toca solo #208. Si #207 necesita cambiar `my-qr`, que avise para rebasar |
| `apps/web/src/components/ui/banner.tsx` y su test | Tono nuevo `plain` (fondo `paper`, borde `ink`) para "Ubicación activada" | Lo necesita para el banner `paper` de `05c` y de `05-sello-desktop` | Lo agrega #208. Si #207 lo necesita antes, que use el mismo nombre (`plain`) y la misma clase (`border-ink bg-paper`), así el rebase es trivial |
| `apps/web/src/components/result-screen.tsx` (nuevo) | Patrón de pantalla de resultado | `05c` ("Estamos confirmando tu visita") se parece: círculo, `h1`, texto, acción | Lo crea #208 con el tono `pending` (indicador giratorio). #207 puede usarlo para `05c` |
| `apps/web/src/components/auth/email-verification-notice.tsx` | Saca el reenvío a un hook `useResendVerification` | Mi QR muestra el aviso de verificación | Lo hace #208. #207 no tendría que tocarlo |
| `docs/screens.md` › Diferencias con lo implementado | Filas nuevas | Filas nuevas | Cada uno agrega sus filas al final con el número que sigue; **el que mergea segundo renumera** al hacer rebase. #208 además corrige "Pantalla de resultado" y HU-07; #207, HU-06 |
| `docs/design.md` › Navegación | Una frase sobre las rutas de flujo | Lo mismo | La escribe #208 (dueño del `AppShell`) |
| `CHANGELOG.md` › [Sin publicar] | Una entrada | Una entrada | Conflicto trivial: el segundo resuelve |
| `apps/web/src/components/stamps/my-qr-screen.tsx` | **No lo toca** | Dueño | — |

## Decisiones tomadas

1. **Navegación del flujo (criterio del issue):** en el celular (`< md`), `/escanear` y `/mi-qr` van **sin barra superior ni inferior**: el encabezado "✕ Sumar sello" las reemplaza, como en los tableros. En escritorio (`md+`) queda la barra superior, como en `05-sello-desktop`, y el "✕" se oculta (la barra ya ofrece a dónde ir). El "✕" lleva a `routes.home`, igual que hoy. **Por dónde se entra:** según el artefacto, el Primario "Escanear QR del comercio" del Inicio (`02-home-mobile`, `02b-home-vacio-mobile`) y el "Sumar sello" de la ficha (`03b`) y del cartón (`04`), que llegan con #81. Hoy ninguna pantalla enlaza a `/escanear`, así que **por ahora** (decidido por el usuario el 12/12/2026) la barra inferior del celular lleva un destino provisorio "Escanear" (decisión 12).
2. **Permisos de cámara y ubicación juntos** (decidido por el usuario el 12/12/2026). Al tocar "Activar cámara y ubicación" se pide primero la ubicación precisa y después la cámara. Si se niega la ubicación, no se abre la cámara: va directo a `05-error-ubicacion-mobile` (la PRD ya lo pide: "un cliente que no dio permiso de ubicación, cuando quiere escanear, la app le ofrece mostrar su QR"). Al leer el QR se toma una lectura **nueva** de la ubicación (`maximumAge: 0`, sin nuevo pedido de permiso) y esa es la que viaja a la API, como hoy. Con el permiso ya dado, el banner del visor dice lo del tablero: "**Ubicación activada.** La usamos solo para confirmar que estás en el comercio. No la guardamos." RN-04 y RNF-09 no cambian: la ubicación no se guarda ni va en la URL. Reemplaza el "pide la ubicación recién al escanear" del plan #80.
3. **Paso previo de permisos** (sin diseño en el artefacto): deja de ser una tarjeta. Usa el esqueleto de `05-sello-mobile`: `h1` y bajada a la izquierda, el visor **apagado** (mismo rectángulo `ink` y borde, sin el marco de 180 px, que taparía el botón) con el Primario "Activar cámara y ubicación" adentro y el enlace "No puedo escanear: mostrar mi QR". El aviso de privacidad va como banner `plain`: "**Vamos a usar tu cámara y tu ubicación solo mientras escaneás el QR.** La ubicación sirve para confirmar que estás en el comercio y no la guardamos." Así no hay salto de diseño al prender la cámara.
4. **Nombre del comercio en los textos** ("…150 metros o menos de Cafetería Andén — Centro", "Volvé mañana a Cafetería Andén — Centro…"): la web no lo tiene (el QR solo trae el `merchantId` y el error de la API no lo devuelve). Solo nombra el lugar, así que **se descarta** (decidido por el usuario el 12/12/2026): sin issue. Los textos van sin el nombre.
5. **"Cómo activar la ubicación"** (`05-error-ubicacion-mobile`): el tablero no dice a dónde lleva (`href="#"`). Queda el enlace "Probar de nuevo" (vuelve a pedir los permisos). Fila con propuesta de issue para la ayuda.
6. **"Ver mi cartón"** (`05-error-ya-sumaste-mobile`): no existe la pantalla hasta #81. Hasta entonces, Secundario "Volver al inicio" y sin enlace alternativo. Fila con #81.
7. **Éxito sin cartón** (lo dice el issue): "✓ Visita confirmada", `display` "Sumaste un sello" y, en el lugar del cartón, la línea actual "Vence el …" (RN-40), que no está en el tablero pero ya funciona. "Seguir" va al inicio hasta que exista la invitación a reseñar (#83). Fila con #81 y #83.
8. **Estado "Confirmando tu visita"** (enviando, sin tablero propio en HU-07): usa el patrón de resultado con un círculo con indicador giratorio, como `05c`, con su texto actual.
9. **Resultados sin tablero** (cámara denegada o no disponible, QR que no es de Cartio, miembro del comercio, comercio no encontrado, error genérico): mismo patrón de resultado, con sus textos actuales. `screens.md` ya los marca "sin diseño".
10. **Sin verificar** (RN-22): pasa a pantalla de resultado (`05-error-sin-verificar-mobile`) con el email real, Primario "Reenviar el enlace" (mismo reenvío, cupo y mensajes que `EmailVerificationNotice`) y el enlace "Seguir viendo el menú" a Comercios (`routes.home`).
12. **Destino provisorio "Escanear"** en la barra inferior (solo celular, solo cliente con sesión, ícono `ScanLine`), entre Comercios y Perfil. No va en la barra superior: en escritorio no se escanea. Es provisorio: cuando #81 encienda el Inicio con sus botones, se saca (si no, la barra tendría seis destinos). El selector "Escanear | Mi QR" abajo de las dos pantallas lo hace el usuario después de cerrar #207 y #208: no entra en este plan.
13. **Colores del tablero sin token:** el visor del tablero es `#2b2926`; se usa `ink`. El marco interior `#fff6e9` es `cream`.
14. **`h1` de los resultados:** el tablero usa 28 px; se usa el token `h1` de `design.md` (32 px), que manda en tamaños. Si se quisiera 28 px, es un cambio de `ResultScreen` y de su test.

## Comparación preliminar (se pasa a `docs/screens.md` en la fase 1)

Hecha contra la versión `1797003707-e651` del artefacto (la que cita `screens.md` es `1796787879-d0b8`).

| # | Diferencia | Artefacto | Web hoy | Resolución propuesta |
| --- | --- | --- | --- | --- |
| A | Encabezado del flujo | Barra `paper` a todo el ancho con borde inferior `stroke`; "✕" de 24 px sin borde en un área de 44 px y "Sumar sello" en `label` | "✕" como botón con borde y sombra, sin barra, debajo de la barra del `AppShell` | `FlowHeader` (fase 2) |
| B | Barras de navegación | Ninguna en el celular | Barra superior (logo) e inferior | Decisión 1 (fase 3) |
| C | Paso previo de permisos | Sin diseño | Tarjeta con dos cajas y el Primario "Activar cámara y escanear"; solo pide la cámara | Decisiones 2 y 3 (fase 4) |
| C2 | Cuándo se pide la ubicación | El banner dice "Ubicación activada" con el visor abierto | Recién después de leer un QR de Cartio: si no se escanea nada, nunca se pide y el celular no muestra el indicador de ubicación | Decisión 2: junto con la cámara (fase 4) |
| D | Título y bajada | A la izquierda; "Cuando pagues, pedile a la persona de la caja que toque **"Cobrar con sello"**. Aparece un QR en su pantalla: apuntalo con la cámara." | Centrados, con otro texto | Se toma el tablero (fase 4) |
| E | Visor | 300 px de alto, radio 20 px (`radius-lg`), borde de 3 px; marco de 180 px con borde de 4 px `cream` y anillo `ink` | Cuadrado, `radius-md`, marco `inset-10` en `paper` | Se toma el tablero (fase 4) |
| F | Banner de ubicación | `paper`, borde `ink`, pin `success`, "**Ubicación activada.** …" | Caja propia con otro texto | Se toma el tablero, texto incluido (decisión 2) |
| G | Patrón de resultado | Sin tarjeta, sobre `cream`; círculo de **96 px** con borde de 3 px y `shadow` `ink` de 4 px, ícono de 44 px; antetítulo de 13 px; `h1` de 28 px; acción principal pegada al pie y la alternativa como enlace | Dentro de un `Card` con `shadow-lg`; círculo de 64 px; acciones juntas; la alternativa como Secundario | `ResultScreen` (fase 2). `screens.md` › Pantalla de resultado dice 64 px y 28 px: se corrige |
| H | Nombre del comercio en los textos | En fuera y ya sumaste | No está | Resuelta a favor de la web: se descarta (decisión 4) |
| I | Acción alternativa de ubicación | "Cómo activar la ubicación" | Secundario "Probar de nuevo" | Decisión 5 (queda como enlace) |
| J | Ya sumaste | Secundario "Ver mi cartón" y enlace "Volver al inicio" | Secundario "Volver al inicio" | Decisión 6, con #81 |
| K | QR vencido | "…Pedile a la caja que toque "Cobrar con sello" de nuevo y escaneá el QR nuevo." | "…Pedile a la caja uno nuevo y escanealo otra vez." | Se toma el tablero |
| L | Sin verificar | Pantalla de resultado: sobre en `blue-soft`, "Aviso · falta un paso", "Verificá tu email para continuar" | `h1` "Sumar sello" y el banner de verificación | Decisión 10 |
| M | Éxito | Sin tarjeta, alineado a la izquierda: "✓ Visita confirmada" en `label` `success`, `display` de 40 px "Sumaste un sello", cartón, "Te faltan 2…", variante "Recompensa lista", Primario "Seguir" | Tarjeta centrada con círculo `lime`, "Sello sumado" y "Vence el …" | Decisión 7, con #81 y #83 |
| N | Enviando | Sin diseño en HU-07 (`05c` es de HU-06) | Tarjeta con esqueleto | Decisión 8 |
| O | Resultados sin tablero | Sin diseño | Mismo `Card` que los demás | Decisión 9 |
| Q | Acceso a `/escanear` | Primario "Escanear QR del comercio" en el Inicio y "Sumar sello" en la ficha y el cartón | Ninguna pantalla enlaza a `/escanear` | Provisorio: destino "Escanear" en la barra inferior (decisión 12); lo definitivo, con [#81](https://github.com/zgfnicolas/cartio/issues/81) |
| P | `/escanear` en escritorio | `05-sello-desktop` dice que en escritorio no se escanea | Se puede escanear con la cámara de la compu | Sin cambio en este ticket: queda como fila; lo decide #207 junto con `05-sello-desktop` |

## Base existente

- `app/escanear/page.tsx` → `RequireSession` + `ScanMerchantQrScreen`.
- `src/components/stamps/scan-merchant-qr-screen.tsx` (pasos `intro`, `scanning`, `submitting`, `result`; RN-22, RN-27; `ScanHeader` propio), `scan-result-view.tsx` (éxito y diez motivos de error), `qr-camera-scanner.tsx` (visor y lector).
- `src/components/ui/banner.tsx` (tonos `info`, `neutral`, `success`, `warning`, `error`), `button.tsx`, `skeleton.tsx`.
- `src/components/navigation/app-shell.tsx` (`routesWithoutNavigation`, `routesWithOwnVerificationNotice` ya incluye `/mi-qr` y `/escanear`), `bottom-nav.tsx` (`md:hidden`), `top-nav.tsx`.
- Tests: `scan-merchant-qr-screen.test.tsx` (RN-02, RN-03, RN-04, RN-22, RN-27, axe), `qr-camera-scanner.test.tsx`, `use-scan-merchant-qr.test.tsx`, `app-shell.test.tsx`.

## Fases

Cada fase termina con sus tests y axe, `npm test`, `npm run lint` y `npm run typecheck` en verde, una revisión del render en el navegador (390 px y escritorio) y **se detiene para revisión**. Un commit por fase, con permiso.

### Fase 0 — Rama

Renombrar la rama local a `feat/208-escanear-segun-el-artefacto` (sale de `develop`, que ya tiene #186).

### Fase 1 — Comparación en `docs/screens.md`

| Lugar | Cambio |
| --- | --- |
| `docs/screens.md` › Diferencias con lo implementado | Filas nuevas, una por cada diferencia A a P, con su resolución (o issue). Numeración a continuación de la última; ver "Trabajo en paralelo" |
| `docs/screens.md` › Pantalla de resultado | Círculo de 96 px, borde de 3 px, sombra `ink` de 4 px, ícono de 44 px; acción principal al pie |
| `docs/screens.md` › HU-07 | Ticket #208; los estados sin diseño que se resuelven con el patrón |
| `docs/screens.md` (encabezado) | Nota de la versión del artefacto leída para HU-07 |

Se detiene para que el usuario revise la tabla. Si alguna decisión cambia, se ajusta la tabla antes de seguir.

### Fase 2 — Componentes del flujo

| Lugar | Cambio |
| --- | --- |
| `src/components/navigation/flow-header.tsx` (nuevo) | `FlowHeader({ title, closeHref })`: barra `paper` a todo el ancho, borde inferior `ink` de 2 px, enlace "✕" de 44 px con `aria-label="Cerrar"` y el título en `label` (no es el `h1`). `md:hidden` (decisión 1) |
| `src/components/result-screen.tsx` (nuevo) | `ResultScreen({ tone, icon, eyebrow, title, children, primaryAction, secondaryAction, announce })`. Tonos `error`, `notice`, `notice-soft` (`blue-soft`), `pending` (indicador giratorio con `motion-safe:animate-spin`). Círculo de 96 px, antetítulo `caption` semibold, `h1` de `font-display` (`text-h1`), texto `body-sm`, acción principal a todo el ancho pegada al pie (`mt-auto`) y la alternativa como enlace de 44 px. `role="alert"` para error, `status` para el resto; el foco va al `h1` al montarse (cambio de estado sin navegar) |
| `src/components/ui/banner.tsx` | Tono `plain`: `border-ink bg-paper`, ícono configurable |
| `src/lib/auth/use-resend-verification.ts` (nuevo) + `email-verification-notice.tsx` | Saca la mutación y el enfriamiento de 60 s a un hook; el aviso lo usa sin cambiar lo que muestra |

Tests: `flow-header.test.tsx`, `result-screen.test.tsx` (roles, foco al título, tonos, axe), el tono nuevo en `banner.test.tsx`, el hook, y `email-verification-notice` sigue pasando sin cambios.

### Fase 3 — Navegación del flujo

| Lugar | Cambio |
| --- | --- |
| `src/components/navigation/app-shell.tsx` | `flowRoutes = [routes.scan, routes.myQr]`: en esas rutas la barra superior lleva `hidden md:block` y la inferior no se monta (o se oculta), y el contenido no reserva su alto. `routesWithOwnVerificationNotice` se queda |
| `app-shell.test.tsx` | En `/escanear` y `/mi-qr` no hay `nav` "Principal, barra inferior" y la superior está oculta en el celular; en el resto sigue igual |
| `src/lib/navigation/destinations.ts` | Destino `scan` (decisión 12): `label: 'Escanear'`, `href: routes.scan`, ícono `ScanLine`, `placement: 'bottom'`, `audience: ['customer']`, `ready: true`, después de `merchants`. Comentario: provisorio hasta #81 |
| `destinations.test.ts` | El cliente ve "Escanear" abajo y no arriba; el visitante y el admin no lo ven (RN-27); se ajusta "con todos los destinos encendidos" |
| `docs/design.md` › Navegación y `docs/screens.md` › Navegación | Los flujos con "✕" (Escanear y Mi QR) van sin barras en el celular; el destino provisorio "Escanear" y cuándo se va |

Avisar a #207 cuando esta fase esté en la rama: a partir de acá `/mi-qr` se ve sin barras en el celular y necesita su encabezado "✕ Mi QR" a todo el ancho.

### Fase 4 — Pantalla de escaneo (`05-sello-mobile`)

| Lugar | Cambio |
| --- | --- |
| `scan-merchant-qr-screen.tsx` | `ScanHeader` → `FlowHeader`. Contenedor con `px-4 pt-5 pb-7` y `gap` del tablero. `h1` y bajada a la izquierda con el texto del tablero (D). Paso previo según la decisión 3 (C). Al tocar "Activar cámara y ubicación": `requestPreciseLocation()` → si falla, resultado de ubicación sin abrir la cámara; si no, paso `scanning` (C2, decisión 2). Al leer el QR, otra lectura con `requestPreciseLocation()` para la API, como hoy. Banner `plain` "Ubicación activada" con pin `success` (F). Enlace "No puedo escanear: mostrar mi QR" centrado. Los estados de perfil (cargando, error, no cliente) usan `FlowHeader` y `ResultScreen` |
| `src/lib/stamps/request-precise-location.ts` | Sin cambios, salvo que haga falta distinguir "permiso negado" de "sin señal" para el texto del error |
| `docs/screens.md` › HU-07 | El pedido de permisos deja de ser "sin diseño": se describe el paso previo y el orden ubicación → cámara |
| `qr-camera-scanner.tsx` | Visor de 300 px de alto, `rounded-lg`, borde de 3 px `ink`; marco de 180 px con borde de 4 px `cream` y anillo `ink` (E). Se extrae `CameraViewport` para usarlo apagado en el paso previo |

Tests: se actualizan los textos que cambian en `scan-merchant-qr-screen.test.tsx` sin aflojar lo que prueban; al entrar no se pide ni cámara ni ubicación; al tocar el Primario se pide la ubicación y después la cámara; ubicación negada → resultado de ubicación y la cámara nunca se pide (RN-04); al leer el QR se toma una lectura nueva y es la que va a la API; axe en cada paso.

### Fase 5 — Resultados y éxito

| Lugar | Cambio |
| --- | --- |
| `scan-result-view.tsx` | Cada motivo como `ResultScreen` con ícono, antetítulo, título, texto y acciones del tablero (G, I, J, K) o, sin tablero, los actuales (O). Éxito según `05d-exito-mobile` sin el cartón (M, decisión 7) |
| `scan-merchant-qr-screen.tsx` | Enviando como `ResultScreen` `pending` (N). Sin verificar como `ResultScreen` `notice-soft` con `useResendVerification` (L, decisión 10). El mensaje de `role="status"` del éxito pasa a "Sumaste un sello" |

Tests: un caso por resultado de tablero con su antetítulo, título y acciones (RN-02, RN-03, RN-04, RN-22 citados en el título del test); reenvío desde la pantalla de sin verificar; foco al `h1` al llegar a un resultado; axe en cada uno. Los tests de reglas existentes siguen en verde.

### Fase 6 — Cierre

- `docs/screens.md`: filas en "resuelta" con lo que quedó; `CHANGELOG.md` › [Sin publicar].
- Proponerle al usuario el issue de la decisión 5 (no se crean sin su permiso) y la nota para pasar la decisión 2 al artefacto.
- `/evaluate`, resolver o justificar lo que reporte, y PR a `develop` con `Closes #208` (con permiso).

## Riesgos a vigilar

- **Rebase con #207:** los archivos de la tabla de "Trabajo en paralelo". Si #207 mergea primero con su propio encabezado o tono de banner, se adopta el suyo en lugar de duplicar.
- **Foco y anuncios:** hoy un `role="status"` anuncia "Sello sumado"; con el foco al `h1` no hay que anunciar dos veces.
- **Pegar la acción al pie** con `mt-auto` necesita que la pantalla ocupe el alto (`flex-1`); sin barra inferior hay que respetar `env(safe-area-inset-bottom)`.
- **Dos pedidos seguidos:** algunos navegadores encolan los permisos; se piden en orden (ubicación, después cámara), nunca a la vez. Si la persona sale mientras espera el GPS, se aborta como hoy (RNF-09).
- **Cámara:** cambiar el visor no tiene que cambiar el ciclo de vida del `MediaStream` (los tests de `qr-camera-scanner` lo cubren).
