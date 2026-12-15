# Plan #269: el asistente en un panel flotante en lugar de una pantalla

Issue: [#269](https://github.com/zgfnicolas/cartio/issues/269) · Spec: #26

Rama `feat/269-asistente-flotante` (desde `develop`, ya con #266). Plan del repo: `docs/plans/269-floating-assistant.md`. Brief confirmado con el usuario (shape de Impeccable): botón flotante en todo el cliente, sin pestaña; hoja inferior alta en el celular y panel flotante en escritorio; el visitante ve el botón y se le pide ingresar; botón de enviar con ícono; en el mapa el botón sube.

## Contexto
`/asistente` ocupa una pantalla y una pestaña para una tarea corta. El estado de la consulta se ve dentro de una tarjeta con borde y sombra, con texto poco legible y un botón grande de cancelar. Las recomendaciones van en una grilla de columnas que queda angosta. El objetivo es preguntar sin dejar lo que se estaba mirando.

## Lo que se reutiliza
- `AssistantConversation` (`src/components/assistant/assistant-screen.tsx`): estado de turnos, envío por SSE, cancelación, errores (`assistantErrorInfo`), anuncio `aria-live`, formulario con RHF y Zod. Se conserva la lógica y cambia la presentación.
- `readAssistantStream`, `useSessionApiClient`, `useCurrentUser`, `loginPath` (`src/lib/routes.ts`).
- Dialog de Radix (`radix-ui`), igual que `src/components/ui/bottom-sheet.tsx` (`DialogOverlay`, manija y clases de la hoja en el celular).
- `AppShell` (`src/components/navigation/app-shell.tsx`): `hasNavigation`, `isFlowRoute` y `bottomNavOffsetClass` deciden dónde no va el botón.
- La regla de `globals.css` que oculta `.bottom-nav` con un campo enfocado en pantallas táctiles, extendida al botón flotante.

## Fases

### 1. Estado del panel y botón
- **`AssistantProvider`** (`assistant-provider.tsx`), montado en `AppShell`:
  - guarda el estado del panel (`open`, `setOpen`) y la conversación (turnos, consulta en curso, límite diario, anuncio) en memoria de la pestaña;
  - la conversación se vacía y el panel se cierra si cambia la cuenta o se cierra la sesión; que el perfil falte un instante (la caché se limpia al renovar la sesión) no cuenta;
  - corta la consulta en curso de la cuenta anterior.
- **Botón flotante:** es el `Trigger` del Dialog de `AssistantPanel`, así Radix resuelve el foco y `aria-expanded`:
  - `fixed` abajo a la derecha: círculo `orange` de 56 px con borde `ink` y `shadow-md`, ícono `MessageCircle` y `aria-label="Preguntar al asistente"`; desde `md`, con el texto "Preguntar";
  - en el celular va por encima de `--bottom-nav-offset`;
  - con un mapa de Leaflet en pantalla sube (`body:has(.leaflet-container)` en `globals.css`); con un campo enfocado en pantallas táctiles se oculta; se oculta con el panel abierto.
- **Dónde se monta:** `AppShell` lo muestra solo con navegación, fuera de los flujos y para el visitante o el Cliente. No va para el administrador (RN-27), ni en el ingreso, Escanear o Mi QR, el panel del dueño o el Modo caja.

### 2. El panel
- **`AssistantPanel`** (`assistant-panel.tsx`) sobre `Dialog` de Radix. La conversación sobrevive a cerrar el panel y a cambiar de pantalla porque vive en `AssistantProvider`, no en el panel.
- **Celular (< `md`):** modal, con fondo, foco atrapado y devuelto al botón, y Escape o ✕ para cerrar. Hoja alta: `max-h-[85dvh]`, alto fijo de `85dvh`, `radius-lg` arriba, manija y subida de 200 ms solo con `motion-safe`.
- **Escritorio (`md`+):** `modal={false}`, sin fondo, así se puede usar la página. Panel `fixed` de 400 × min(620 px, 100dvh − 6 rem) abajo a la derecha, con borde `ink`, `radius-lg` y `shadow-lg`. Escape y ✕ lo cierran.
  - El cambio de modo usa un `useMediaQuery('(min-width: 48rem)')` nuevo en `src/lib/use-media-query.ts`, con `matchMedia` y `useSyncExternalStore`.
- **Encabezado:** `h2` "Asistente", "Responde solo con comercios, platos y reseñas de Cartio" en `caption` y el botón ✕ con `aria-label="Cerrar el asistente"`.
- **Contenido según la cuenta:**
  - **Visitante:** explicación corta y "Ingresar" (Primario) y "Crear cuenta" (Secundario), con `next=/asistente` para volver con el panel abierto.
  - **Cliente:** la conversación. Mientras carga el perfil, esqueleto; si el perfil falla, el banner con "Reintentar".
  - **Otro rol:** el banner actual "El asistente es para Clientes".
  - El email sin verificar y el límite diario mantienen sus textos.
- **Navegar:** un enlace a una ficha dentro del panel lo cierra en el celular; en escritorio queda abierto.

### 3. La conversación dentro del panel
- `assistant-screen.tsx` se reparte: la vista pasa a `assistant-conversation.tsx` (sin `<main>` ni `ScreenHeading`, con la lista desplazable y el compositor fijo al pie), el estado a `assistant-provider.tsx` y los tipos, textos de error y resumen de pasos a `assistant-turns.ts`.
- **Compositor:** etiqueta visible "Tu pregunta" con el contador `n/500` y una fila con campo y botón de ícono (`ArrowUp`, `aria-label="Preguntar"`, Primario, 44 px). Enter envía y Shift+Enter agrega una línea. El aviso de Groq y "Hasta 20 consultas por día" van en `caption` sobre el compositor.
- **Estado vacío:** "¿Qué querés encontrar?" con las preguntas de ejemplo como chips (`Chip` de `src/components/ui/chip.tsx`, si sirve para botones; si no, botón Secundario chico).
- La pregunta del usuario mantiene la burbuja `ink`. La respuesta pasa de tarjeta con sombra a bloque sin borde: texto y debajo la lista. El error sigue en `Banner`.

### 4. Indicador de progreso
- **`AssistantProgress`** (`assistant-progress.tsx`): línea `sunken` sin borde ni sombra, `radius-md`, un indicador de 16 px que gira (`Loader2`, solo `motion-safe`), el texto de la fase en `body-sm` `ink-muted` y "Cancelar" como botón-enlace de 44 px de alto.
- Debajo, el botón "Ver pasos" / "Ocultar pasos" con `aria-expanded` y chevron, que despliega la lista de pasos reales: ✓ hecho y ◌ en curso.
- El turno pendiente acumula `steps`: cada evento `status` distinto se agrega con su texto de `phaseMessage`. No se repite un paso igual al anterior.
- Al terminar (respuesta o abstención), la línea se pliega en un resumen: "Buscó en menús y reseñas", armado solo con las herramientas que llegaron, más "Ver pasos". El resumen no aparece en error ni en cancelación.
- El `aria-live` sigue igual: un anuncio por cambio de fase. Desplegar los pasos no anuncia nada.

### 5. Recomendaciones en vertical
- `TerminalView` arma un `<ol>` en el orden del servidor, con número visible 1 a 3.
- `AssistantRecommendationCard` pasa a tarjeta-fila compacta, entera enlace a la ficha (`Card asChild interactive` con `Link`):
  - iniciales de 40 px;
  - nombre (dos líneas como máximo) y tipo;
  - plato y precio en `mono`;
  - estrella `mustard` con puntaje y reseñas;
  - estado o distancia si vienen;
  - una cita como máximo, recortada a 2 líneas.
- Se conserva la entrada escalonada de #264 (`cartio-card-in`, `--card-index`).

### 6. Navegación y `/asistente`
- `src/lib/navigation/destinations.ts`: se quita el destino `assistant` y se ajustan `destinations.test.ts` y `navigation-bars.test.tsx`.
- `app/asistente/page.tsx` renderiza `OpenAssistant` (`open-assistant.tsx`): abre el panel y hace `router.replace('/')`. Sin `RequireSession`, para que el visitante también vea la invitación. Conserva `metadata` (`robots: noindex`).

### 7. Docs
- `docs/screens.md`: HU-11 reescrita para el panel, la tabla de navegación sin "Asistente" y la decisión del lugar de Inicio actualizada (la barra vuelve a tener lugar).
- `docs/design.md`: componentes nuevos "Botón flotante" y "Panel del asistente" (celular y escritorio) y "Línea de progreso", con sus tokens.
- `CHANGELOG.md` (Cambiado) y `docs/plans/269-floating-assistant.md`.
- `apps/web/PRODUCT.md`: ya escrito; va en el commit.

## Tests (Vitest + Testing Library + MSW, comportamiento)
- `assistant-panel.test.tsx` (reemplaza a `assistant-screen.test.tsx` y a los de `app/asistente/page.test.tsx`):
  - **apertura:** botón, ✕, Escape y foco devuelto; la conversación sobrevive a cerrar y reabrir; invitación al visitante con `next` y axe;
  - **conversación:** textos y reglas de siempre (RN-30, RN-31, RN-27, abstención, ocupado, red, error terminal, cancelar, sin verificar), la lista vertical numerada y la tarjeta completa;
  - **progreso:** texto por herramienta, pasos plegables con `aria-expanded` y resumen al terminar;
  - **cuenta y sesión:** otra cuenta, cierre de sesión, caché limpiada de la misma cuenta y doble envío;
  - **escritorio:** sin fondo, tocar afuera no cierra y seguir un enlace no cierra; en el celular sí.
- `assistant-turns.test.ts`, `use-media-query.test.tsx`.
- `app-shell.test.tsx`: el botón para visitante y cliente, y no para el administrador, Escanear, Mi QR, ingreso, Modo caja ni panel del dueño.
- `app/asistente/page.test.tsx`: abre el panel y reemplaza la ruta por `/`.
- No se evalúa el CSS (jsdom): la subida en el mapa y el ocultamiento con el teclado quedan como verificación visual.

## Verificación
- Por fase: `npm run typecheck -w apps/web`, `npm run lint:changed` y `npm run test:web:changed`.
- Antes del PR: `npm run lint`, `npm run typecheck`, `npm run build`, tests de `apps/web` completos y `/evaluate`.
- Visual con `impeccable shot`, o `npm run dev` y capturas, a 375 px y 1280 px:
  - listado con el botón;
  - mapa con el botón subido;
  - panel vacío, con progreso desplegado, con respuesta de 1 y de 3 comercios;
  - visitante;
  - con el teclado: foco, Escape y vuelta del foco.
- `cartio-dev` tras el deploy de Vercel: "¿Dónde hay milanesas?" desde el listado, ir a una ficha y volver con la conversación intacta. Solo cambia la web, no hay orden de despliegue con la API.

## Fuera de alcance
- La API, el SSE y las reglas.
- Historial o preferencias.
- La pantalla propia de Inicio: la barra recupera el lugar, pero encenderla es otro ticket.

## Cómo quedó (diferencias con lo planeado al empezar)
- Un solo `AssistantProvider` en `AppShell` (no en `Providers`), y el botón es parte de `AssistantPanel`: no hay `AssistantLauncher` aparte.
- La subida del botón en el mapa no lee `?view=map`: `globals.css` lo sube con cualquier mapa de Leaflet en pantalla.
- "Crear cuenta" no vuelve al panel: el registro no inicia sesión (se activa al verificar el email). Solo "Ingresar" vuelve, por `next=/asistente`.
- La tarjeta muestra una sola cita por comercio, con su nota ("5/5"); el puntaje del plato y las demás reseñas están en la ficha.
- El nombre accesible del botón es "Preguntar al asistente" (contiene el texto visible de escritorio, WCAG 2.5.3).
- La verificación visual con sesión (panel con respuesta y progreso) queda para `cartio-dev`: en local no había Docker para la API.
