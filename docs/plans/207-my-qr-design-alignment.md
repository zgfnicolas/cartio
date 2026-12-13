# Plan: 10.7 · Mi QR según el artefacto (#207)

Fecha: 2026-12-12 · Issue: #207 (spec #23) · Rama: `feat/207-mi-qr-segun-el-artefacto` (desde `develop`) · PR hacia `develop` con `Closes #207` · Estado: aprobado; fases 0 a 6 hechas y revisado dos veces con `/evaluate`

## Contexto

`/mi-qr` existe desde #79 (`components/stamps/my-qr-screen.tsx`) con los textos del artefacto, pero su aspecto no se comparó con los tableros. #186 montó la navegación común (`AppShell`), y hoy `/mi-qr` la muestra entera: barra superior con el logo en el celular, barra inferior y, en escritorio, la barra superior con "Mi QR" activa. Lo único que `AppShell` le saca es el aviso de verificación (`routesWithOwnVerificationNotice`).

Tableros (artefacto [Cartio — diseño del MVP](https://claude.ai/artifact/PzySaKuh9pctYKXTCSEFTz), versión `1797003707-e651`, leída el 12/12/2026; `screens.md` cita la `1796787879-d0b8`): `05b-mi-qr-mobile`, `05c-esperando-mobile` y `05-sello-desktop`. `05d-exito-mobile` es de #208.

Reglas: RN-01 (solo el servidor suma), RN-02 (una visita por día), RN-03 (QR de un solo uso, 60 s, se renueva cada 30 s), RN-22 (email verificado) y RN-27 (el admin no opera como cliente).

### Trabajo en paralelo con #208 (10.8, Escanear y sus resultados)

#208 se hace al mismo tiempo, en otra rama, sobre `/escanear`. Los dos tickets son el mismo flujo ("✕ Sumar sello") y comparten piezas. Para no hacer dos veces lo mismo ni pisarse, cada pieza compartida tiene **un dueño**:

| Pieza | Archivos | Dueño | Qué hace el otro |
| --- | --- | --- | --- |
| Flujo sin barras en el celular (decisión de la navegación) | `src/components/navigation/app-shell.tsx` y `app-shell.test.tsx` | **#207**, para `/mi-qr` y `/escanear` a la vez | #208 no toca `AppShell`: después del merge de #207, hace rebase y ya lo tiene |
| Encabezado "✕ Título" (hoy duplicado en `MyQrHeader` y `ScanHeader`) | `src/components/navigation/screen-header.tsx` (agrega `CloseLink` y `FlowHeader` junto a `BackLink` y `ScreenHeader`) | **#207** | #208 reemplaza `ScanHeader` por `FlowHeader` después del rebase |
| Pantalla de éxito `05d-exito-mobile` | `src/components/stamps/scan-result-view.tsx` (o el archivo que elija #208) | **#208** | #207 la importa en la fase 5, después de que #208 entre a `develop` |
| Filas nuevas de la tabla de diferencias | `docs/screens.md` › Diferencias con lo implementado | Los dos | **#207 usa las filas 18 a 29; #208, de la 30 en adelante.** Cada uno edita solo su sección de HU (HU-06 o HU-07) |
| `05-sello-desktop` | — | **#207** lo implementa en `/mi-qr` | `screens.md` dice que en escritorio `/escanear` "remite al celular": #208 decide qué ve `/escanear` en escritorio, y puede llevar a `/mi-qr` |
| Destinos de la barra (acceso provisorio a Mi QR, decisión 6) | `src/lib/navigation/destinations.ts`, `destinations.test.ts`, `navigation-bars.test.tsx` | **#207** cambia solo el destino `my-qr` | Si #208 agrega un acceso a Escanear en la barra, toca el mismo archivo y los mismos tests: avisar antes para no pisarse |
| `CHANGELOG.md` | — | Los dos | Conflicto trivial: cada uno agrega su línea en "Sin publicar" |

**Después de los dos tickets:** se unen Escanear y Mi QR en un solo flujo "Sumar sello" con un acceso único y un control segmentado "Escanear \| Mi QR" abajo (decidido con el usuario el 2026-12-12). Va en un ticket aparte; este plan no lo adelanta.

**Orden:** #207 hace primero la fase 2 (shell y encabezado) y la sube en su PR lo antes posible, o se la pasa a #208 como base. La fase 5 de #207 espera a #208.

## Criterios de aceptación (#207)

- [ ] Comparación de la pantalla con los tableros, anotada como filas nuevas en la tabla de diferencias de `docs/screens.md`, cada una resuelta o con su issue.
- [ ] Encabezado "✕ Mi QR", QR rotativo con su cuenta regresiva, banner `orange-soft` y pie con el nombre, como `05b-mi-qr-mobile`.
- [ ] En escritorio, la columna de 480 px de `05-sello-desktop`.
- [ ] Estado "Esperando la confirmación" (`05c-esperando-mobile`), que hoy no existe.
- [ ] Decidido y aplicado si el flujo lleva o no la barra de navegación de #186.
- [ ] Sin cambios en las reglas: RN-01, RN-02, RN-03 y RN-22 siguen cubiertas por sus tests.
- [ ] Tests y axe.

## Comparación previa (a confirmar en la fase 1)

Leída del HTML de los tableros contra `my-qr-screen.tsx`. La fase 1 la confirma en el navegador y la pasa a `screens.md`.

| # | Diferencia | Artefacto | Web hoy | Propuesta |
| --- | --- | --- | --- | --- |
| 18 | Navegación en el celular | Flujo a pantalla completa: solo la barra "✕ Mi QR", sin logo ni barra inferior | Barra con el logo arriba, "✕ Mi QR" debajo y barra inferior | Sin barras en el celular (decisión 1) |
| 19 | Encabezado | Barra `paper` con borde inferior `stroke`, "✕" de 24 px sin caja (área de 44 px) y "Mi QR" en `label` | "✕" dentro de un botón con borde y sombra, sin barra | `FlowHeader` compartido con #208 |
| 20 | Tarjeta del QR | Solo el QR: borde `stroke-thick`, radio `radius-lg`, `shadow-lg`, 18 px de padding, QR de 232 px | `Card` con el QR, la cuenta regresiva, la barra de progreso y "Renovar ahora" adentro | Tarjeta solo con el QR |
| 21 | Cuenta regresiva | Debajo de la tarjeta: ícono de renovar y "Se renueva en **0:18**" (mono), `role="timer"` | Texto y número a los lados y barra de progreso | Como el tablero, sin barra de progreso (decisión 3) |
| 22 | "Renovar ahora" | No está | Botón Secundario | Se saca (decisión 3); "Generar QR nuevo" queda en el estado vencido |
| 23 | Banner | `Banner` info (`orange-soft`) con ícono, alineado a la izquierda | `div` centrado, sin ícono | `<Banner tone="info">` de `ui/` |
| 24 | Escritorio | Barra superior con "Mi QR" activa, sin "✕"; columna de 480 px; `h1` de 40 px; bajada más larga; otro texto del banner; banner `paper` con ícono de celular; Secundario "Ya me confirmaron: ver mi cartón" | La misma columna del celular con la barra superior | Como el tablero (fase 4); el botón, decisión 4 |
| 25 | Esperando la confirmación | `05c`: "✕ Sumar sello", círculo de 120 px con indicador, `h1` "Estamos confirmando tu visita", nombre del comercio, "Tarda unos segundos. No cierres la app.", banner `paper`, Secundario "Actualizar" | No existe | Fase 5 (decisión 2) |
| 26 | `screens.md` desactualizado | El círculo de `05c` mide 120 px | `screens.md` dice 72 px | Se corrige `screens.md` (manda el artefacto) |
| 27 | Banner de `05c` y del celular en escritorio | Fondo `paper` con ícono | El `Banner` `neutral` de `ui/` es `sunken` | Se decide en la fase 1: `neutral` tal cual (y se anota) o una variante `paper` en `banner.tsx` |
| 28 | Acceso en el celular | Mi QR se abre desde el inicio y el perfil; no está en la barra inferior | Solo desde el perfil (el inicio con los botones llega con #81) | Provisorio: Mi QR en la barra inferior (decisión 6), hasta unir los flujos |

Lo que ya coincide: textos del `h1`, la bajada y el banner del celular, el pie "Nombre · subí el brillo si la caja no lo lee", el `aria-label` del QR y los estados sin diseño (carga, error, vencido, sin verificar, admin), que se quedan.

## Decisiones

Propias del plan, **a confirmar al aprobarlo**:

1. **Navegación: sin barras en el celular, con la barra superior en escritorio.** `05b` y `05c` son un flujo con "✕" y sin barra inferior; `05-sello-desktop` tiene la barra superior con "Mi QR" activa y no tiene "✕". En `AppShell` se agrega `flowRoutes = [routes.myQr, routes.scan]`: debajo de `md` no muestra `TopNav` ni `BottomNav` ni reserva su alto; desde `md` muestra `TopNav`. El `FlowHeader` se ve solo debajo de `md`. Vale igual para `/escanear` (#208 lo hereda).
2. **"Esperando la confirmación" sin cambios en la API.** La API no le dice al cliente que la caja escaneó su QR: la vista previa (`POST /merchants/:id/visits/preview`) no consume el token, y el token del cliente no tiene estado consultable. Lo único que el cliente puede ver es la visita ya creada, en `GET /me/visits` (más nueva primero, con el nombre del comercio). Entonces:
   - Con el primer QR emitido, la pantalla consulta `GET /me/visits?limit=1` cada 4 s (es el "consulta cada pocos segundos si la caja confirmó" de los supuestos del artefacto). Confirma una visita no anulada creada desde que se emitió ese primer QR, con la hora del servidor de la API en las dos puntas: no se pierde si la primera consulta tarda o falla, y el QR no espera al historial.
   - A `05c` se llega con el enlace "Ya me escanearon" debajo del pie del QR en el celular (en escritorio el botón va al cartón: decisión 4). Ahí se deja de mostrar el QR, se sigue consultando y "Actualizar" consulta en el momento. El nombre del comercio no se conoce hasta que existe la visita: el `h1` va sin él (fila 25).
   - Si a los 60 s no aparece la visita, `05c` cambia el texto a "Todavía no vemos tu visita" con "Volver a mostrar mi QR" (sin diseño: cubre el rechazo de la caja, RN-02 y RN-08, que el cliente no ve).
   - **Alternativa (no en este ticket):** que la vista previa marque el QR del cliente como escaneado y la API lo exponga, para mostrar `05c` sola y con el comercio. Toca `apps/api/src/modules/stamps/` y la base: va en un issue aparte si se quiere.
   - Este criterio reemplaza (2026-12-12, tras la revisión) al de comparar el `visitId` contra la primera respuesta.
3. **Sin barra de progreso ni "Renovar ahora".** No están en el tablero; el QR ya se renueva solo y el estado vencido conserva "Generar QR nuevo". Se borra el test de "Renovar ahora"; el anuncio "QR renovado" queda y se sigue probando con la renovación automática.
4. **"Ya me confirmaron: ver mi cartón" en escritorio** (ajustada el 2026-12-12, fase 5). Planeaba llevar a `05c` hasta que llegara el cartón, pero #81 (Mis sellos) ya está en `develop` y el tablero de escritorio no tiene `05c`: el Secundario lleva a `/mis-sellos` con el texto del tablero. `05c` queda solo en el celular, a la que se llega con el enlace "Ya me escanearon".
5. **Éxito de `/mi-qr`** (ajustada el 2026-12-12, fase 5). #208 todavía no entró a `develop`, así que el éxito es una vista mínima propia, `visit-confirmed-view.tsx` ("Visita confirmada", "Sumaste un sello", el comercio de la visita y "Seguir" a Mis sellos). Cuando entre #208, ese archivo se reemplaza por su `05d` en un solo lugar, `customer-qr-flow.tsx`.
6. **Mi QR en la barra inferior, provisorio** (decidido con el usuario el 2026-12-12). El destino `my-qr` de `destinations.ts` pasa de `placement: 'top'` a `'both'`: el cliente con sesión lo ve en la barra inferior entre "Comercios" y "Perfil", con el ícono `QrCode`. El visitante y el admin siguen sin verlo (RN-27). Es un puente hasta que se unan Escanear y Mi QR en un solo flujo con su propio acceso; ese ticket lo vuelve a sacar. Si se encienden todos los destinos, la barra inferior tendría seis: no pasa antes de esa unión, porque Inicio, Asistente y Mis sellos siguen apagados.

## Diseño

### Archivos nuevos

| Archivo | Qué hace |
| --- | --- |
| `src/lib/stamps/use-visit-confirmation.ts` (+ test) | TanStack Query sobre `GET /me/visits?limit=1` con `customerVisitHistoryResponseSchema`, `refetchInterval` de 4 s desde que hay un QR, sin caché (`gcTime: 0`). Devuelve `{ visit, refresh, isRefreshing, failed }`. No suma nada en el cliente (RN-01). |
| `src/components/stamps/waiting-confirmation-view.tsx` | `05c`: círculo de 120 px con `Loader2` girando (quieto con "reducir movimiento"), `h1`, texto, el `Banner` de la fila 27, Secundario "Actualizar", el aviso de error y el estado de 60 s sin respuesta. |
| `src/components/stamps/visit-confirmed-view.tsx` | El éxito provisorio (decisión 5). |
| `src/components/stamps/customer-qr-flow.tsx` | El flujo del cliente verificado: QR, espera y éxito, con la única región `status`. Se monta con `key` por usuario. |
| `src/components/stamps/my-qr-layout.tsx` | El encabezado y la columna de la pantalla, y su esqueleto. |

### Archivos que se tocan

- `src/components/navigation/screen-header.tsx`: `CloseLink` ("✕" de 24 px, área de 44 px, `aria-label` "Cerrar") y `FlowHeader` (barra `paper` con borde inferior y el título en `label`). **Compartido con #208.**
- `src/components/navigation/app-shell.tsx` y su test: `flowRoutes` (decisión 1). **Compartido con #208.**
- `src/components/stamps/my-qr-screen.tsx` y su test: la carga, los permisos (RN-22, RN-27) y el montaje del flujo.
- `src/lib/stamps/use-customer-qr.ts` no cambia: su `enabled` alcanza para apagar la emisión en `05c` y en el éxito.
- `docs/screens.md` (HU-06 y filas 18 a 29), `CHANGELOG.md`.

Sin cambios en la API, en `packages/shared`, en la base ni en dependencias.

## Integración con #208 (2026-12-12)

#208 entró antes a `develop` y esta rama lo trajo con un merge. Se adoptaron sus piezas en lugar de las propias: `FlowHeader` (`flow-header.tsx`, en vez del que este plan ponía en `screen-header.tsx`), los cambios de `AppShell`, el tono `plain` de `Banner` y el `05d` del éxito, que ahora es `visit-confirmed-view.tsx` y lo usan `/escanear` y `/mi-qr`. Las filas de `screens.md` que este plan llama 18 a 29 quedaron como 36 a 47. El resto del plan describe cómo se pensó antes de integrar.

## Fases

Cada fase termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, una revisión en el navegador (390 px y 1280 px) y **se detiene para revisión**. Un commit por fase, con permiso.

### Fase 0 — Rama y plan

- La rama del worktree se llama `MatiasSolisSchneeberger/10.7-mi-qr-segun-el-artefacto`: renombrarla a `feat/207-mi-qr-segun-el-artefacto` (con permiso) antes del primer push.
- Commit del plan.

### Fase 1 — Comparación

- Abrir los tres tableros y `/mi-qr` (cliente verificado, de la semilla) a 390 y 1280 px; confirmar o corregir la tabla de arriba.
- Pasar las filas a `docs/screens.md` › Diferencias con lo implementado, con la resolución "pendiente en #207, fase N".
- Corregir HU-06: círculo de 120 px y versión del artefacto.

### Fase 2 — Flujo sin barras y encabezado (compartida con #208)

- `flowRoutes` en `AppShell`; `CloseLink` y `FlowHeader` en `screen-header.tsx`.
- `MyQrHeader` pasa a `FlowHeader`. `ScanHeader` no se toca (es de #208).
- Mi QR en la barra inferior (decisión 6): `placement: 'both'` en `destinations.ts` y su comentario. Se actualizan los tests de `destinations.test.ts` ("Mi QR … solo arriba" pasa a "en las dos barras") y de `navigation-bars.test.tsx`; se agrega `rn27 el admin no ve Mi QR en la barra inferior`.
- Tests: `/mi-qr` y `/escanear` sin barra inferior ni logo debajo de `md` y con la barra superior desde `md` (clases, como los tests de #186); "Cerrar" lleva al inicio; axe.
- **Al terminar, avisar a #208** para que haga rebase.

### Fase 3 — `05b-mi-qr-mobile`

- Tarjeta solo con el QR (`border-3`, `rounded-lg`, `shadow-lg`, QR de 232 px), cuenta regresiva con `role="timer"`, `Banner tone="info"`, pie.
- Sin barra de progreso ni "Renovar ahora" (decisión 3).
- Tests: siguen `rn03 …` (cuenta regresiva determinista y renovación a los 30 s, fallo de renovación y vencido a los 60 s), `rn22 …` y `rn27 …`, adaptados a los selectores nuevos (el número de la cuenta regresiva por `role="timer"` en vez del `progressbar`); axe.

### Fase 4 — `05-sello-desktop`

- Desde `md`: columna de 480 px, `h1` de 40 px, bajada y banner con los textos de escritorio, banner `paper` con `Smartphone` ("Para **escanear el QR del comercio** abrí Cartio en tu celular…"), QR de 280 px, cuenta regresiva sin ícono y sin el pie con el nombre.
- Los textos de celular y escritorio se eligen con clases responsive (`md:hidden` / `hidden md:inline`), no con JS, para no romper la hidratación.
- Tests: los dos textos están en el DOM con sus clases; axe.
- **El Secundario "Ya me confirmaron" (decisión 4) pasa a la fase 5**, junto con `05c`: el botón lleva a esa pantalla, que todavía no existe, y no se deja un botón sin destino.

### Fase 5 — Esperando la confirmación y éxito (hecha; el éxito se reemplaza cuando entre #208)

- `use-visit-confirmation` y `WaitingConfirmationView` (decisión 2); el éxito es `VisitConfirmedView`, provisoria hasta la `05d` de #208 (decisión 5). `develop` se trajo a la rama con un merge para reutilizar los hooks y las rutas de #212.
- El Secundario "Ya me confirmaron: ver mi cartón" de escritorio, que lleva a `/mis-sellos` (decisión 4); en el celular, el enlace "Ya me escanearon", que lleva a `05c`.
- Tests con MSW y reloj falso:
  - `rn01 muestra el éxito solo cuando la API devuelve una visita nueva` (y no con la que ya estaba en la base);
  - "Ya me escanearon" lleva a `05c`, apaga la emisión de QR y "Actualizar" consulta en el momento;
  - a los 60 s sin visita, "Todavía no vemos tu visita" y "Volver a mostrar mi QR" vuelve a `05b` con un QR nuevo;
  - el estado se anuncia con `role="status"`; axe en `05c` y en el éxito.

### Fase 6 — Documentación y cierre

- `docs/screens.md`: cada fila de la 18 a la 29 resuelta o con su issue; HU-06 con #207 como ticket.
- `CHANGELOG.md` en "Sin publicar".
- `/evaluate` y lo que reporte.

## Riesgos

- **Conflictos con #208** en `app-shell.tsx`, `screen-header.tsx`, `screens.md` y `CHANGELOG.md`: se evitan con los dueños de la tabla de Trabajo en paralelo.
- **Consultas de más a `/me/visits`:** una cada 4 s solo con la pantalla visible (`refetchIntervalInBackground: false`) y desde que hay un QR. No tiene tope ni límite de tasa propio hoy.
- **Dos visitas del mismo día en comercios distintos:** la detección compara la hora de la visita con la del primer QR, así que funciona igual.
