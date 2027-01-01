# Pantallas y flujos

Este documento describe, pantalla por pantalla, el diseño del MVP de Cartio tal como está en el artefacto [Cartio — diseño del MVP](https://claude.ai/artifact/PzySaKuh9pctYKXTCSEFTz). Sirve para que cada ticket de la web cite el tablero que implementa y para que cualquier persona (o su asistente de IA) construya la pantalla sin abrir el lienzo.

- **Fuente:** el artefacto, versión `1796787879-d0b8`, leída el 10/12/2026. Tiene 80 tableros: un índice, una hoja de sistema visual y 78 pantallas (61 de celular a 390 px y 17 de escritorio a 1280 px). Para HU-07 se leyó el 12/12/2026 la versión `1797003707-e651`.
- **Precedencia:** el artefacto manda en **pantallas y flujos** (qué hay en cada pantalla, en qué orden, qué textos, qué estados y cómo se navega). [`design.md`](design.md) manda en **tokens y componentes** (colores, tipografías, radios, sombras y cómo se construye cada componente). Si este documento y el artefacto difieren, manda el artefacto y se corrige este documento.
- **Sin diseño:** lo que el artefacto no muestra queda escrito como **"sin diseño"**. No se completa con suposiciones: se decide en el ticket y, si cambia una pantalla, se actualiza el artefacto o este documento.
- **Datos de ejemplo:** los comercios, personas, precios y fechas de los tableros son ficticios. Lo que importa es la estructura y los textos fijos, no los valores ("Cafetería Andén", "$3.200", "Lucía").

## Cómo leer este documento

- Cada pantalla se nombra por el **id de su tablero** en el lienzo (`09a-listado-mobile`). Los ids terminan en `-mobile` (390 px) o `-desktop` (1280 px).
- En el lienzo, los tableros van en filas: 1 a 5 son del cliente (ingreso, inicio, menú, cartón y sello); 6 a 8, del comercio (Modo caja, menú y programa); 9 a 13, descubrir, asistente, favoritos, cuenta y reseñas; 14 y 15, panel del dueño y administración. Hay dos tableros fuera de las filas: `00-indice` (historias, decisiones y navegación) y `Main` (sistema visual y supuestos).
- Los textos entre comillas son **textos de la interfaz**: se copian tal cual, salvo los datos de ejemplo.
- Los tokens (`orange`, `blue-soft`, `stroke-thick`, `shadow-md`) son los de [`design.md`](design.md).
- "Primario", "Secundario", "Azul" y "Destructivo" son las variantes del Botón de `design.md`. "Enlace" es texto `blue` subrayado.

## Índice

- [Esqueletos y patrones comunes](#esqueletos-y-patrones-comunes)
- [Navegación por rol y tamaño de pantalla](#navegación-por-rol-y-tamaño-de-pantalla)
- [Decisiones de diseño](#decisiones-de-diseño)
- [Pantallas por historia de usuario](#pantallas-por-historia-de-usuario) (HU-01 a HU-27, HU-30 y HU-31)
- [Inconsistencias dentro del artefacto](#inconsistencias-dentro-del-artefacto)
- [Diferencias con lo implementado](#diferencias-con-lo-implementado)
- [Tableros por historia](#tableros-por-historia)

## Esqueletos y patrones comunes

Estos esqueletos y patrones se repiten en muchas pantallas. Cada pantalla de abajo dice cuál usa y solo describe lo que cambia.

### Marco de la pantalla

El primer Tab de cualquier pantalla muestra "Saltar al contenido" arriba a la izquierda (sin tablero, [#447](https://github.com/zgfnicolas/cartio/issues/447)).

| | Celular | Escritorio |
| --- | --- | --- |
| Ancho | 390 px de tablero; el contenido usa márgenes de 16 px (`space-4`) | 1280 px de tablero; el contenido del cliente va en una **columna de 480 px centrada** |
| Fondo | `cream` | `cream` |
| Encabezado | Barra `paper` con borde inferior `stroke`. Según la pantalla lleva el logo, un título o una flecha "Volver" | Barra superior `paper` con borde inferior `stroke` (ver [Navegación](#navegación-por-rol-y-tamaño-de-pantalla)) |
| Navegación | Barra inferior fija (cliente y dueño en el celular) | Barra superior (cliente) o panel lateral (dueño y administrador) |

### Encabezados de celular

- **Con logo** (inicio, ingreso): logo a la izquierda y, con sesión, el avatar del usuario a la derecha: círculo de 40 px con borde `stroke`, fondo `blue-soft` y la inicial en `display`. Es un enlace al perfil con `aria-label` "Perfil".
- **Con flecha** (pantallas de segundo nivel: cartón, favoritos, recuperar contraseña, reseña): flecha "←" de 24 px a la izquierda (`aria-label` "Volver") y el título de la pantalla en `h3` o `h1`, alineado a la izquierda.
- **Con cerrar** (flujos de sumar sello y Mi QR): "✕" a la izquierda (`aria-label` "Cerrar") y el nombre del flujo en `label` ("Sumar sello", "Mi QR", "Tu reseña").
- **Del Modo caja:** en el artefacto, barra `ink` a todo el ancho con el nombre del comercio y "Salir" a la derecha (`06-caja-mobile`). **Actual en la web (`#423`, fila 66):** se oculta cuando `TopNav` está visible; solo aparece una barra compacta `bg-ink` (sin "Salir") durante `deliveryPending` (`RN-07`).
- **Del panel del dueño (celular):** barra `paper` con el nombre del comercio en `display` y "Panel del dueño" en `caption` `ink-muted`.
- **Formulario a pantalla completa (celular):** "Cancelar" como enlace a la izquierda y el título centrado en `label` ("Nuevo producto", "Recompensa").

### Pantalla de resultado

La usan los errores y avisos de sumar sello, del Modo caja y de algunas cuentas. Es una pantalla entera, no un diálogo.

1. Debajo del encabezado, centrado: un **círculo de 96 px** con borde de 3 px `stroke`, sombra dura `ink` de 4 px (sin desenfoque) y un ícono de lucide de 44 px adentro. El color dice el tipo:
   - **Error:** borde y ícono `error`, fondo `paper`.
   - **Aviso:** borde `ink`, fondo `paper` (o `blue-soft` para "falta un paso").
   - **Éxito:** fondo `lime` con tilde `ink` (`06c-sello-sumado-mobile`) o fondo `paper` con tilde `success` (`05f-resena-enviada-mobile`).
2. Un **antetítulo** de 13 px (`caption`) semibold: "Error · <qué pasó>" en `error` o "Aviso · <qué pasó>" en `ink`.
3. El **título** en `h1` (Bricolage 800), centrado, de una o dos líneas. El tablero lo pinta de 28 px; la web usa el token `h1` de `design.md` (32 px), que manda en tamaños.
4. El **texto** en `body-sm`, centrado, que explica la causa y qué hacer.
5. **Pegada al pie** de la pantalla, separada del contenido: la **acción principal** (Primario o Secundario, a todo el ancho) y debajo una **acción alternativa** como enlace centrado.

Es una pantalla sobre `cream`, sin tarjeta. El éxito de sumar sello (`05d-exito-mobile`) no la usa: va alineado a la izquierda (ver HU-07).

### Banners de estado

Cajas con borde `stroke` de 2 px, radio `radius-md` y padding `space-3`, con ícono de 20 px a la izquierda, una primera frase en negrita y el resto en regular. Nunca dependen solo del color: siempre llevan ícono y texto.

| Tipo | Fondo | Borde | Ejemplo del artefacto |
| --- | --- | --- | --- |
| Info | `orange-soft` | `ink` | "Es de un solo uso y cambia cada 30 segundos, así una captura no sirve." |
| Info neutra | `sunken` | `ink` | "No tenemos tu ubicación…" |
| Éxito | `paper` | `success`, con `shadow-md` en `success` | "Guardaste "Cold brew de naranja". Ya se ve en el menú público." |
| Aviso | `blue-soft` o `paper` (el `paper` es el tono `plain`: "Ubicación activada…") | `ink` | "Verificá tu email para sumar sellos." |
| Error | `paper` | `error`, con `shadow-md` en `error` | "Email o contraseña incorrectos. Revisalos y probá de nuevo." |

El resumen de errores de un formulario es un banner de error con "Revisá N campos antes de guardar." y, si hay varios, una lista de enlaces que llevan al campo ("El texto es muy corto").

### Barra de pestañas segmentada

Dos opciones en una caja con borde `stroke` y radio `radius-md`; la activa va en fondo `ink` y texto blanco, la otra en `paper`. La usan "Iniciar sesión | Crear cuenta", "Lista | Mapa" y "Menú | Reseñas (38)".

### Chips

- **Chip de filtro o de opción:** radio `radius-full`, borde `stroke`, `shadow-sm`; sin elegir en `paper`, elegido en `blue-soft`. Se usan para tipo, puntuación, precio, etiquetas, categorías del menú y opciones de la reseña.
- **Chip quitable:** el mismo chip con "✕" al final ("Heladería ✕"), en `blue-soft`.
- **Badge** (`caption`, radio `radius-sm`, borde `stroke`): tipo de comercio ("Cafetería"), "Nuevo", "SIN TACC", "Vegano", "Agotado", "Anulada", "Entregado", "Visita verificada", "Activa", "Desactivada". "Recompensa lista" y la recompensa destacada de una tarjeta son los usos en `lime`; la destacada no indica que el cliente ya pueda canjear. "Abierto hasta 21:00" lleva un punto `success` antes del texto.

### Tarjeta de comercio (listado)

La de `09a-listado-mobile`, `02-home-mobile` y `11a-favoritos-mobile`. Es una tarjeta `paper` baja, **sin portada**:

1. Arriba: logo circular de 48 px con borde `stroke` y las **iniciales** del comercio en `display`, sobre un tinte (`orange-soft`, `blue-soft` o `lime`). A la derecha, el nombre en `h3` (hasta dos líneas) y debajo "Tipo · distancia" y, en otro renglón, el precio, en `body-sm` `ink-muted`. El precio es la referencia en pesos ("Hasta $15.000 por persona"), sin los signos que dibuja el tablero.
2. En el listado, el **corazón de favorito** arriba a la derecha (44 px de área, `aria-label` "Agregar a favoritos" / "Quitar de favoritos"). Marcado: corazón relleno `orange`. Sin marcar: corazón de trazo `ink`.
3. Una fila de badges: estado de apertura (`Abierto ahora` / `Cerrado`) y, si el comercio tiene recompensas activas con producto no archivado (`RN-26`), su recompensa destacada de menor costo en `lime` con ícono de regalo (`"N sellos · <recompensa>"`, [#296](https://github.com/zgfnicolas/cartio/issues/296)).
4. Una línea `line-muted` y debajo: la estrella `mustard` con la Puntuación y la cantidad de reseñas ("★ 4,6 (38)") o el badge "Nuevo"; a la derecha, los sellos del cliente en `mono-sm` ("5/8 sellos", "Sin sellos") o el badge `lime` "Recompensa lista".

### Tarjeta de cartón compacta

La de "Mis cartones" (`02-home-mobile`). Tarjeta `paper` con `stroke`, radio `radius-lg` y `shadow-md`:

1. Logo de 48 px con iniciales, nombre del comercio en `h3` y "Recompensa: <producto>" en `body-sm` `ink-muted`.
2. Una fila de círculos de 24 px, uno por sello: obtenido en `lime` con borde `ink`; pendiente en `sunken` con borde punteado `ink-muted`; el último, el de la recompensa, en `orange-soft` con borde punteado.
3. Abajo: "5 de 8 sellos" en `mono` y, a la derecha, "Te faltan 3" en `body-sm` `ink-muted`, o el badge `lime` "Recompensa lista" con ícono de regalo.

### Cartón de sellos (grande)

El de `04b-carton-progreso-mobile`. Sigue `design.md` › Cartón de sellos: superficie `paper`, borde `stroke-thick`, radio `radius-lg`, `shadow-lg`. Arriba "Tu cartón" en `h3` y el contador "5/8" en `price`. Grilla de 4 columnas con círculos de 52 px: obtenido en `lime` con tilde `ink` y `shadow-sm`; pendiente en `sunken` con borde punteado; el último con ícono de regalo en `orange-soft`. Debajo, "**Te faltan 3** para el café con leche." y "El sello más próximo vence el 2/6/2027." en `body-sm`.

### Tarjeta de producto (menú público)

Tarjeta `paper` con `stroke` y `shadow-md`: foto cuadrada de 80 px a la izquierda (con borde `stroke` y radio `radius-sm`); a la derecha el nombre en `label`, la descripción en `body-sm` `ink-muted`, las etiquetas como badges y el precio en `price` abajo.

- **Sin foto:** el lugar de la foto es un cuadrado `sunken` con borde punteado, un ícono de plato y "Sin foto".
- **Agotado:** la tarjeta pasa a fondo `sunken`, sin sombra, con el nombre y el precio tachados y el badge "Agotado hoy".
- Los productos archivados no se muestran.

### Hoja inferior

`09b-filtros-mobile` y `13f-denunciar-mobile`. Se abre desde abajo sobre un fondo `ink` al 50 %, con radio `radius-lg` arriba, una manija de 32 × 4 px centrada, título en `h2` a la izquierda y, en filtros, "Limpiar" como enlace a la derecha. Las acciones van al pie, en fila: Secundario a la izquierda ("Cancelar") y Primario a la derecha ("Ver 6 comercios").

### Diálogo de confirmación

`13e-mis-resenas-mobile`, `14b`, `14d`, `15d`. Sigue `design.md` › Diálogo: superficie `paper`, `stroke`, radio `radius-lg`, `shadow-lg`. Título en `h3` con la pregunta ("¿Quitar a Tomás Ruiz?"), texto con la consecuencia y, en fila a la derecha, "Cancelar" (Secundario) y la acción (Destructivo, con el verbo: "Quitar empleado", "Anular visita", "Desactivar").

### Código de canje y QR rotativo

- **QR:** cuadrado `paper` con borde `stroke-thick`, radio `radius-md` y `shadow-lg` (el QR del cliente en `05b` usa `radius-lg`, fila 38). Debajo, "Se renueva en **0:18**" con ícono de recarga y el contador en `mono`.
- **Código de canje:** seis dígitos en dos grupos de tres ("482 913"), en `mono` bold de 40 px, dentro de una caja `paper` con `stroke-thick` y `shadow-lg`. Debajo, "Vence en **14:32**" con ícono de reloj. El glosario lo llama Código de canje: nunca "PIN".

### Barra de pasos

En la reseña (`13a` a `13d`): tres segmentos horizontales de 8 px de alto con borde `stroke`; los completos y el actual en `ink`, los que faltan en `paper`. Debajo, "Paso 1 de 3 · Puntuación y productos" en `caption`.

## Navegación por rol y tamaño de pantalla

Es la que implementa [#186](https://github.com/zgfnicolas/cartio/issues/186) (8.7). Sale de `00-indice` › Navegación y de los tableros.

| Rol | Celular | Escritorio |
| --- | --- | --- |
| Visitante | Sin barra de navegación en el ingreso. En el menú público, encabezado con "←", el logo y "Ingresar" como enlace a la derecha (`03-menu-mobile`). Qué barra ve en Comercios: **sin diseño** (los tableros `09a` y `09e` muestran la barra del cliente y no dicen si hay sesión) | En el ingreso, solo el logo y "Ver el menú sin cuenta" a la derecha (`01-login-desktop`). En el resto: **sin diseño** |
| Cliente | **Barra inferior:** Inicio · Comercios · Mis sellos · Perfil. El asistente no es un destino: es un botón flotante en todas las pantallas (#269, HU-11). Sumar un sello (escanear o mostrar el QR) se abre desde "Mis sellos" (#220) y desde el inicio; Favoritos, Mi QR y Mis reseñas, desde el perfil | **Barra superior:** logo · Inicio · Comercios · Mis sellos · Mi QR · avatar (enlace al perfil) |
| Dueño | **Barra inferior del panel:** Menú · Sellos · Caja · Más (fila 56). "Más" lleva al resto del panel, "Ver ficha pública" (con `slug`), "Cambiar de comercio" y "Volver a mi perfil" | **Panel lateral (`#404`, `#419`, `#427`):** `WorkspaceSidebar` colapsable sin cabecera repetida (toggle ghost alineado con `Gestión`) y los destinos Perfil y horarios · Menú · Programa de sellos · Empleados · Reseñas · Métricas y visitas. Al pie: `"Abrir Modo caja"`, `"Ver ficha pública"` (`/comercios/[slug]`), `"Cambiar de comercio"` y `"Volver a mi perfil"`. El contexto del comercio activo (`MerchantLogo` y nombre, sin el estado de apertura desde `#431`: `RN-41` ya se ve en la tarjeta "Estado de la ficha") va en una franja compacta al inicio de `<main>` |
| Empleado | Solo el Modo caja *(actual en la web `#423`: `TopNav` global visible y cabecera operativa `paper`, con barra compacta `ink` sin "Salir" solo durante `deliveryPending`, `RN-07`; ver fila 66)* | Sin diseño (el Modo caja se diseñó para el celular y la tablet) |
| Administrador | Sin diseño | **Panel lateral (`#417`, `#427`):** `WorkspaceSidebar` colapsable sin cabecera repetida (toggle ghost alineado con `Administración`) y los destinos Comercios · Nuevo comercio · Denuncias. Al pie, `"Volver a mi perfil"` |

Detalles de cada barra:

- **Barra inferior:** `paper`, borde superior `stroke`, hasta cuatro lugares (contando la cuenta o "Más") en grilla de igual ancho, de 60 px de alto. En pantallas táctiles se oculta mientras un campo tiene el foco, para que el teclado no deje el botón del formulario tapado (fila 57). El cliente hoy muestra tres (Comercios, Mis sellos y Perfil): Inicio está apagado y el asistente pasó a un botón flotante (#269), así que encender Inicio deja cuatro y la decisión de los cinco lugares ya no hace falta. Cada uno con ícono de lucide de 24 px arriba y la etiqueta en Inter 600 de 11 px. El destino actual lleva fondo `blue-soft` y `aria-current="page"`. Íconos que se ven en los tableros: Inicio (casa), Comercios (tienda), Mis sellos (cartón), Perfil (persona); en el panel: Menú (documento), Sellos (tilde en círculo), Caja (QR), Más (tres puntos); dentro de "Más", Empleados (personas).
- **Barra superior del cliente:** `paper`, borde inferior `stroke`, 72 px de alto. Logo a la izquierda, destinos centrados en Inter 500 de 15 px y el avatar a la derecha. El destino actual es una píldora `blue-soft` con borde `stroke` (`02-home-desktop`, `04-carton-desktop`, `05-sello-desktop`).
- **Panel lateral:** columna `paper` (`w-64` / `w-72`, con `WorkspaceSidebar` colapsable a `w-18` de solo íconos en `Administración` y `/perfil/*` desde `#417`, y en `/panel/[merchantId]/*` y `/comercios/[slug]` desde `#419` —en la ficha con `mobileFlow="stacked"`, apilada en `< lg` y fija colapsable en `lg+`—, delimitada entre `TopNav` y `AppFooter`) con borde derecho `stroke`. Destinos en `body`, con el actual en una caja con fondo `orange-soft`, borde `stroke` y `shadow-sm`.
- **Cómo quedó (#186):** ver [`design.md`](design.md) › Navegación. Diferencias con los tableros:
  - **Asistente fuera de las barras ([#269](https://github.com/zgfnicolas/cartio/issues/269)):** el asistente ya no es un destino. Es un botón flotante abajo a la derecha que abre un panel sobre la pantalla actual (ver HU-11), así la barra inferior le deja el lugar a Inicio cuando se encienda y la **decisión abierta** de los cinco lugares ya no hace falta.
  - **Inicio apagado:** Inicio (`/inicio`, `02-home-mobile`) todavía espera su pantalla propia; mientras, `/` es la portada y el listado vive en `/comercios` (`#446`). Las dos barras muestran Comercios; para clientes con sesión, también Mis sellos (`/mis-sellos`, encendido en [#81](https://github.com/zgfnicolas/cartio/issues/81)). Mi QR va además en la barra superior, como en `05-sello-desktop`; la barra inferior no lo lleva ([#220](https://github.com/zgfnicolas/cartio/issues/220), fila 46).
  - **Escanear y Mi QR (#208):** en el celular van sin barra superior ni inferior, como en los tableros: el encabezado "✕ Sumar sello" (`FlowHeader`, el mismo en las dos pantallas desde #220) las reemplaza. En escritorio queda la barra superior, como en `05-sello-desktop`, y el "✕" se oculta.
  - **Un solo flujo "Sumar sello" ([#220](https://github.com/zgfnicolas/cartio/issues/220)):** "Mis sellos" tiene un solo botón "Sumar sello" (en el celular abre `/escanear` y desde `md`, `/mi-qr`), y las dos pantallas llevan debajo del encabezado el selector "Escanear \| Mi QR" (filas 48 a 51).
  - **Visitante:** ve la barra inferior del cliente con "Ingresar" en el lugar de "Perfil". En escritorio (`TopNav`, `#400`, `#408`), el único botón de cuenta es `"Ingresar"` (sin `"Probar demo"` ni `"Crear cuenta"` ni `"Sumá tu comercio"`). En la raíz `/`, cuando no hay sesión iniciada (`status === 'visitor'`, o mientras se verifica si el pedido no trajo la cookie indicadora, `#448`), el Hero (`HomeHeroStage`) muestra `"Explorar platos"` (`/platos`, flecha a la derecha), `"Probar demo"` (con ícono `Play`, o `"Ver mapa"` con ícono `Map` si el modo demo está apagado) y `"Preguntar a la IA"` (con ícono `Sparkles`, abriendo el panel flotante del asistente) junto a `CategoryLeadersShowcase`, sin `"Cómo funciona"`; quienes ya tienen sesión (o mientras se verifica, si el pedido trajo la cookie indicadora) ven la cabecera compacta `AuthenticatedWelcomeStrip` (sin botonera duplicada) seguida directo por los destacados (`HomeHighlightsSection`).
  - **Footer (#296):** filtra los enlaces con las audiencias posibles de la sesión según RN-27. El administrador no ve destinos de cliente, y mientras se recupera la sesión o el perfil no llegó se muestran solo los enlaces comunes.
  - **Barra superior (`#400`, `#404`, `#408`):** global en todas las rutas (en `/escanear` y `/mi-qr` solo desde `md`), fondo sólido `cream` con píldora de zona aproximada en memoria (visible en celular y escritorio) y `.no-print`. Los destinos `primary` van como texto con subrayado `orange` de 3 px (`aria-current="page"` en rutas y `aria-current="location"` con scroll-spy en las anclas de portada para visitantes); los destinos `operational` (`Panel`, `Modo caja`, `Panel comercios`, `Denuncias`, `Nuevo comercio`) llevan ícono y borde (`min-h-11`). El avatar abre `AccountMenu` desplegable con la etiqueta de rol debajo del nombre (sin subrayado) y los mismos nombres, orden e íconos que `/perfil` (`accountAccessItemsFor`, con `Mis reseñas` solo si el email está verificado, `RN-22`).
  - **Etiqueta de rol ([#369](https://github.com/zgfnicolas/cartio/issues/369), `#404`, sin diseño):** con sesión se ve "Cliente", "Dueño", "Empleado" o "Admin" sin subrayado en la tarjeta del perfil (en todos los tamaños) y debajo del nombre en `AccountMenu`. "Dueño" lleva al Panel del dueño y "Empleado", al Modo caja. No se muestra hasta saber el rol (RN-27).
  - **Panel del dueño ([#90](https://github.com/zgfnicolas/cartio/issues/90), `#404`, `#419`, `#427`):** lo montan las rutas `/panel/[merchantId]`, con los destinos que ya tienen pantalla, incluido Reseñas desde [#91](https://github.com/zgfnicolas/cartio/issues/91). El sidebar (`WorkspaceSidebar` colapsable) omite la cabecera repetida y alinea el toggle ghost con `"Gestión"`, y al pie lleva "Abrir Modo caja", "Ver ficha pública" (`/comercios/[slug]`, cuando hay `slug`) y los enlaces enmarcados con ícono "Cambiar de comercio" y "Volver a mi perfil" (con `collapsedFooter` al contraer). Al inicio de `<main>` (en celular y escritorio) muestra una franja compacta `role="region"` (`aria-label="Comercio activo"`) con `MerchantLogo` y nombre del comercio; desde `#431` no repite el estado `Abierto ahora`/`Cerrado` (`RN-41`), que queda en la tarjeta "Estado de la ficha" de Perfil y horarios. En el celular la navegación pasa a la barra inferior Menú · Sellos · Caja · Más; "Más" abre una hoja con Perfil y horarios, Empleados, Reseñas, Métricas y visitas, Ver ficha pública (con `slug`), Cambiar de comercio y Volver a mi perfil. Un comercio desactivado muestra "Este comercio está desactivado." y quien no es dueño, "No tenés acceso a este comercio.", en los dos casos sin el panel.
  - **Panel del administrador:** `/admin/comercios`, sus rutas de alta y edición, y `/admin/denuncias` montan el panel. Se accede desde Perfil. La API controla el rol (RN-27).
- **Mi QR en el celular:** el índice dice que se abre desde el inicio, y `12d-perfil-mobile` también lo lista en el perfil. Los dos accesos valen. No está en la barra inferior (#220).

## Decisiones de diseño

Tomadas de `00-indice` › Decisiones y de `Main` › Decisiones y supuestos.

1. **Estilo:** neobrutalista de `design.md`. El error usa el rojo `#B42318` (`error`), siempre con ícono y texto.
2. **Sumar un sello (ADR 0007):** con el **QR rotativo del comercio** y una geocerca de **150 m** (RN-04), o con el **QR del cliente** que escanea la caja. Sin PIN. Los QR son de un solo uso, viven 60 s y se renuevan cada 30 s (RN-03).
3. **Sucursales:** no hay selector de sucursal. Cada sucursal es un comercio con su propio cartón ("Cafetería Andén — Centro" y "— Barrio Norte"). La ficha avisa "También en Barrio Norte: …, con su propio cartón."
4. **Reseña en 3 pasos (RN-10):** paso 1, puntuación general y al menos un producto puntuado; paso 2, detalles opcionales; paso 3, texto de 80 a 2000 caracteres, etiquetas, "¿Volverías?" y hasta 3 fotos. Se puede saltear y vale 7 días (RN-12). `05e-resena-mobile` es la versión corta original: la que vale es `13a` a `13c`.
5. **"Nuevo" hasta 3 reseñas:** la Puntuación se muestra desde 3 reseñas; antes, el badge "Nuevo" (RN-14). El filtro de puntuación mínima deja afuera a los "Nuevo" y lo dice.
6. **Límite del asistente:** responde solo con datos del sistema y tiene 20 consultas por día (RN-30, RN-31). El contador "Te quedan N consultas hoy" aparece desde 5 restantes (#278); una repregunta y una respuesta "ocupado" no se descuentan.
7. **Motivo de denuncia en texto libre:** los documentos no fijan una lista de motivos.
8. **Vocabulario del glosario:** comercio (no "local"), recompensa (no "premio"), código de canje (no "PIN").
9. **Registro:** nombre, email, contraseña de 10 caracteres o más y aceptar términos; exige verificar el email para sumar sellos, canjear y reseñar (HU-01, RN-22).
10. **Supuestos del artefacto** (`Main`): un QR impreso en la mesa puede abrir el menú, pero nunca suma sellos; con el QR del cliente, la app consulta cada pocos segundos si la caja confirmó y, si no, ofrece "Actualizar"; los cartones de ejemplo son de 8 sellos con una recompensa principal y las demás se listan debajo; la instalación de la PWA usa el aviso propio del navegador, sin pantalla aparte; los "[foto]" se reemplazan por las imágenes que carga el dueño.

## Pantallas por historia de usuario

Para cada historia: los tableros, qué se ve y qué se puede hacer en cada pantalla, sus estados, las reglas que aplica y el ticket de la web que la implementa. Los tickets de la API ya están cerrados salvo donde se indica.

Sobre los **estados de carga**: el artefacto no dibuja ninguno. Todos quedan **sin diseño** en el artefacto y valen las reglas generales de `design.md` › Esqueleto de carga.

### HU-01 — Registrarme con mi email y verificarlo

- **Tableros:** `01-login-mobile`, `01b-registro-mobile`, `01c-verificar-mobile`, `01-login-desktop`.
- **Reglas:** RN-22 (email verificado; el enlace vence a las 24 h y se reenvía hasta 3 veces por hora).
- **Ticket:** [#72](https://github.com/zgfnicolas/cartio/issues/72) (8.4, registro) y [#73](https://github.com/zgfnicolas/cartio/issues/73) (8.5, ingreso). API: #35, #36, #37.

> **Estado actual en la web (`#412`, `#417`):** ver fila 60 en la tabla de desviaciones del rediseño editorial. En `/ingresar` y `/registrarse` (en la vista del formulario) el `<h1>` es `sr-only` —tras el envío en `/registrarse`, `"Revisá tu email"` es visible—, no se muestra `AuthFooter` debajo de la tarjeta, y el botón de demo dice `"Probar demo"` con ícono `Play`. En `/sumar-comercio` se muestra solo el `<h1>` `"Sumá tu comercio a Cartio"` arriba del formulario y al pie queda solo el aviso de revisión con enlace a `"Términos y privacidad"` (sin `"Ver el menú sin cuenta"`). En `/demo` se muestra la vitrina dinámica `CategoryLeadersShowcase`, tarjetas horizontales apiladas, sin `<AuthFooter>`, sin mencionar `"del seed"` y con enlace `"ingresá acá"` hacia `/ingresar`.

**`01-login-mobile` — Iniciar sesión, con error.** Sin barra de navegación.
1. Logo arriba a la izquierda.
2. `h1` "Tus sellos, en una sola cuenta" y debajo "Entrá para sumar sellos y canjear recompensas en tus comercios." en `body` `ink-muted`.
3. Barra segmentada "Iniciar sesión | Crear cuenta", con "Iniciar sesión" activa.
4. Banner de error: "**Email o contraseña incorrectos.** Revisalos y probá de nuevo."
5. Campos "Email" y "Contraseña", y debajo el enlace "Me olvidé la contraseña".
6. Primario a todo el ancho "Iniciar sesión".
7. Al pie, separado por una línea `line-muted`: el enlace "Ver el menú sin cuenta" y "Los menús se ven sin registrarte. La cuenta es para sumar sellos." en `caption` `ink-muted`.

Acciones: ingresar; pasar a "Crear cuenta"; ir a recuperar la contraseña (HU-23); seguir sin cuenta.

**`01b-registro-mobile` — Crear cuenta, con errores de campo.** Logo y la barra segmentada con "Crear cuenta" activa (sin el título de bienvenida). Campos "Nombre" y "Email" (sin contraseña: se elige desde el enlace del mail, #434); casilla "Acepto los [términos] y la [política de privacidad]." con los dos enlaces; Primario "Crear cuenta"; al pie, "Ver el menú sin cuenta". Errores bajo cada campo, con borde `error` y un ícono ⊘: "Escribí un email completo, por ejemplo nombre@correo.com."

**`01c-verificar-mobile` — Cuenta creada, falta verificar.**
1. Logo.
2. Círculo de 72 px `blue-soft` con ícono de sobre.
3. `h1` "Revisá tu email".
4. "Te mandamos un enlace a **lucia@ejemplo.com** para crear tu contraseña. El enlace vence en 24 horas."
5. Banner info `orange-soft`: "Si no lo ves en unos minutos, revisá la carpeta de spam o correo no deseado."
6. Secundario "Reenviar el enlace" y debajo "Podés pedirlo hasta 3 veces por hora." en `caption`.
7. Al pie, "¿Te equivocaste de email? Volver", que reabre el formulario (#434). El reenvío es público y por email, con 60 s de espera en la interfaz.

**`01d-crear-contrasena` — `/verificar-email` (#434).** `h1` "Creá tu contraseña" y "Es la que vas a usar para ingresar a Cartio."; campos "Contraseña nueva" y "Repetí la contraseña"; Primario "Crear mi cuenta". Al terminar, la web inicia sesión sola y muestra "Tu cuenta está lista" con "Ir a los comercios" (si el ingreso falla, "Ingresar"). Con un enlace vencido o usado: "Este enlace venció o ya se usó", un campo de email y "Mandar un enlace nuevo".

**`01-login-desktop` — Iniciar sesión.** Barra superior solo con el logo y "Ver el menú sin cuenta" a la derecha. Columna de 480 px: el `h1` y su bajada; debajo, una tarjeta `paper` con `shadow-lg` que contiene la barra segmentada, el banner de error, los campos, "Me olvidé la contraseña" y el Primario. Fuera de la tarjeta: "Los menús se ven sin registrarte. La cuenta es para sumar sellos, canjear y reseñar."

**Estados:** error de credenciales y errores de campo, dibujados. El enlace de verificación vencido o ya usado: **sin diseño** (el de recuperación sí está, en `12c`). Pantalla de verificación exitosa: **sin diseño**.

- **Acceso rápido de demo (`/demo`, #290, #412, #417):** cuando `NEXT_PUBLIC_DEMO_MODE=true`, `/ingresar` agrega `"Probar demo"` (con ícono `Play`) debajo del envío y el pie suma `"Probar demo"`. La pantalla `/demo` (`noindex`) usa `AuthShell` con `liveShowcase` (`CategoryLeadersShowcase`) y sin `<AuthFooter>`, muestra 3 tarjetas horizontales apiladas con su acción en un clic (`Cliente` → `/`, `Dueño de comercio` → `/panel`, `Empleado (Modo caja)` → `/caja`; no hay acceso de administrador, texto sin `"del seed"` y una nota con `"ingresá acá"` hacia `/ingresar`), bloquea doble envío mientras responde y enfoca el banner de error ante fallos. Si el flag está apagado o ausente, oculta los enlaces, muestra un aviso de modo demo no disponible en `/demo` y ofrece volver a `/ingresar` o `/`.
- **Solicitud para sumar un comercio (`/sumar-comercio`, #291, #412):** accesible desde `"Sumá tu comercio"` en el pie común (y `MerchantCtaBand` en la portada). Usa `AuthShell`/`AuthFooter` (`showMenuLink={false}`) debajo de `TopNav` y con `AppFooter` al pie (sin barra inferior móvil ni asistente), muestra solo el `<h1>` `"Sumá tu comercio a Cartio"` arriba del formulario y conserva al pie únicamente el aviso de revisión con enlace a `/terminos-y-privacidad`; prellena nombre y email si el Usuario ya tiene sesión iniciada (salvo Administrador, RN-27) sin pisar ediciones manuales; el envío es un Server Action con `useActionState` (#302, ADR 0014) que valida en el servidor, llama a `POST /api/v1/merchants/onboarding-requests` (`202`) y funciona sin JavaScript; muestra confirmación enfocada con opción de volver al inicio o enviar otra solicitud, enfoca el primer campo con error y enfoca `role="alert"` ante `503`/`429`.

### HU-02 — Ver los comercios en una lista con filtros

- **Tableros:** `09a-listado-mobile`, `09b-filtros-mobile`, `09e-sin-resultados-mobile`, `09-descubrir-desktop` y la sección Comercios de `02-home-mobile`.
- **Reglas:** RN-14 ("Nuevo"), RN-15 (orden "Mejor puntuados"), RN-41 ("Abierto ahora").
- **Rutas (`#446`):** la lista y el mapa viven en `/comercios` y el catálogo de platos en `/platos`, con un selector "Comercios | Platos" arriba de los dos. Los filtros quedan en la URL, las listas suman de a una página con "Cargar más" (sin carga automática al bajar) y las URL viejas de la portada (`/?view=map`, `/?mode=platos` y los filtros) redirigen al catálogo. Elegir una zona desde la portada lleva a `/comercios`, ordenado por cercanía.
- **Ticket:** [#75](https://github.com/zgfnicolas/cartio/issues/75) (9.1), con [#198](https://github.com/zgfnicolas/cartio/issues/198) (9.12, diseño del artefacto) y [#189](https://github.com/zgfnicolas/cartio/issues/189). "Cerca tuyo": [#95](https://github.com/zgfnicolas/cartio/issues/95) (12.2).

**`09a-listado-mobile` — Comercios: lista con filtros.**
1. Encabezado `paper`: `h1` "Comercios" a la izquierda y la barra segmentada "Lista | Mapa" a la derecha, con "Lista" activa.
2. Fila de chips con desplazamiento horizontal: "Filtros · 3" (con ícono de ajustes, abre la hoja) y los filtros activos como chips `blue-soft` ("Cerca tuyo", "Abierto ahora", "Cafetería").
3. Línea de resumen en `caption` `ink-muted`: "6 comercios · ordenados por distancia".
4. Lista de [tarjetas de comercio](#tarjeta-de-comercio-listado), una columna, separadas por `space-4`.
5. Barra inferior del cliente con "Comercios" activa.

Acciones: abrir la ficha tocando la tarjeta; marcar o quitar favorito (HU-22); abrir filtros; pasar a Mapa (HU-03).

**`09b-filtros-mobile` — Hoja de filtros.** [Hoja inferior](#hoja-inferior) con título "Filtros" y "Limpiar". Secciones, cada una con su título en `label`:
- "Ordenar": chips "Mejor puntuados" y "Cerca tuyo" (elección única). Debajo: ""Cerca tuyo" pide tu ubicación. No la guardamos."
- "Tipo": Restaurante, Cafetería, Heladería, Comida rápida, Panadería.
- "Cuándo": "Abierto ahora".
- "Puntuación mínima": "★ 3 o más", "★ 4 o más", "★ 4,5 o más". Debajo: "Deja afuera a los comercios "Nuevo" (menos de 3 reseñas)."
- "Rango de precio": $, $$, $$$, $$$$.
- "Etiquetas de producto": Sin TACC, Vegano, Vegetariano, Picante, Sin lactosa.

Pie: "Cancelar" (Secundario) y "Ver 6 comercios" (Primario, con la cantidad que va a quedar).

**`09e-sin-resultados-mobile` — Sin resultados y sin ubicación.**
1. `h1` "Comercios".
2. Banner `sunken`: "**No tenemos tu ubicación** Sin permiso de ubicación no podemos ordenar por cercanía. Te mostramos los mejor puntuados. Tu ubicación nunca se guarda." y el Secundario "Permitir ubicación".
3. Fila de chips: "Filtros · 3" y los activos quitables ("Heladería ✕", "Sin TACC ✕", "★ 4,5+ ✕").
4. Estado vacío centrado, **sin tarjeta**: círculo punteado de 64 px con "0" en `display`, `h2` "No encontramos comercios con esos filtros", el texto "Probá sacar algún filtro. La puntuación mínima deja afuera a los comercios "Nuevo", que todavía tienen menos de 3 reseñas." y el Primario "Limpiar filtros".

**`09-descubrir-desktop` — Comercios: lista y mapa.** Tres columnas bajo la barra superior. *(Es el artefacto; la web muestra una sola vista a la vez a todo el ancho, ver la diferencia 52.)*
1. **Filtros** (columna izquierda, siempre visible): "Ordenar" con radios "Cerca tuyo" y "Mejor puntuados"; "Tipo" con chips; casilla "Abierto ahora"; "Puntuación mínima" con "Todas, 3+, 4+, 4,5+" y "Deja afuera a los "Nuevo""; "Precio"; "Etiquetas"; y el enlace "Limpiar filtros".
2. **Lista** (centro): `h1` "Comercios" con "6 resultados" a la derecha; tarjetas con logo cuadrado de iniciales, nombre, "Tipo · distancia · precio", "★ 4,6 (38) · Abierto", badges ("Recompensa lista", "Sellos: 3 de 8", "Sin TACC") y corazón. La tarjeta del comercio elegido en el mapa lleva borde `blue`. Al pie, el Secundario "Cargar más".
3. **Mapa** (derecha): ver HU-03.

**Estados:** vacío por filtros y sin ubicación, dibujados. Sin comercios publicados: **sin diseño**. Error al cargar: **sin diseño**.

### HU-03 — Ver los comercios en un mapa

- **Tableros:** `09c-mapa-mobile`, `09-descubrir-desktop`.
- **Reglas:** RN-41 (filtro "Abierto ahora").
- **Ticket:** [#97](https://github.com/zgfnicolas/cartio/issues/97) (12.4). API: [#96](https://github.com/zgfnicolas/cartio/issues/96).

**`09c-mapa-mobile` — Mapa con comercio seleccionado.**
1. Encabezado igual al listado, con "Mapa" activa en la barra segmentada, y la fila de chips ("Filtros · 1", "Abierto ahora").
2. Mapa de OpenStreetMap a todo el ancho, con su estilo por defecto y "© OpenStreetMap" abajo a la derecha.
3. [Marcadores de `design.md`](design.md#marcador-del-mapa): comercios como círculos `paper` de 40 px con iniciales; el seleccionado en `orange` de 52 px; un grupo en `blue` con la cantidad ("4"); la ubicación del cliente como punto `blue` con aro.
4. Botón cuadrado arriba a la derecha con ícono de mira (`aria-label` "Centrar en mi ubicación").
5. Tarjeta flotante abajo, sobre el mapa: nombre en `h3`, "Cafetería · 350 m · ★ 4,6 (38)" (o "Nuevo") y debajo "Hasta $15.000 por persona" (el tablero no dibuja el precio), estado abierto/cerrado, botón "Ver ficha" (`Secundario`) y botón "Cómo llegar" (`Azul`).
6. Barra inferior del cliente.

Cada marcador es un botón con el nombre del comercio en un texto accesible (`"Cafetería Andén — Centro"` o `", seleccionado"`; el grupo, `"4 comercios"`).

**En escritorio** (`09-descubrir-desktop`), el artefacto deja el mapa en la columna derecha fija al hacer scroll, con el botón "Centrar en mi ubicación" con texto y la tarjeta flotante abajo del mapa. La web no parte la pantalla: el mapa ocupa todo el ancho cuando se elige "Mapa" (diferencia 52), y el botón con texto y la tarjeta flotante se mantienen.

**Estados:** decididos en `#97`: zona sin comercios ("No encontramos comercios en esta zona.", "Ver la zona con comercios" —vuelve al centro del mapa— y "Limpiar filtros" si hay filtros activos; diferencia 55), área mayor a `1°` ("Acercá el mapa para ver comercios en esta zona."), resultados truncados y error de carga ("No pudimos cargar el mapa" con "Reintentar"). Error de teselas: **sin diseño**. Sin ubicación: el banner de `09e` (dibujado solo en la lista); la web lo muestra también en el mapa y con el motivo del fallo (diferencia 54).

### HU-04 — Ver la ficha y el menú de un comercio

> **Estado actual en la web (`#419`, `#423`):** ver filas 65 y 66 de *Diferencias con lo implementado*. La ficha pública ocupa todo el ancho con `WorkspaceSidebar` colapsable (`mobileFlow="stacked"`, sin cabecera duplicada: `MerchantLogo` va junto al `<h1>`; `Secciones` + `Categorías` sincronizadas con los filtros + datos, horarios `RN-41` y acciones), `MerchantMenuSection` reemplaza la barra sticky por buscador y chips rápidos (`Destacados` y etiquetas, 100 % en el cliente) y `MerchantReviewsSection` suma una tarjeta resumen superior (`RN-10`, `RN-14`).

- **Tableros:** `09d-ficha-mobile`, `03-menu-mobile`, `03b-menu-sesion-mobile`, `03-menu-desktop`.
- **Reglas:** RN-14 (Puntuación o "Nuevo"), RN-41 (abierto y horarios), RN-10 ("Visita verificada"), RN-18 (respuesta del comercio), RN-16 (denunciar).
- **Ticket:** [#76](https://github.com/zgfnicolas/cartio/issues/76) (9.2, ficha y menú), [#77](https://github.com/zgfnicolas/cartio/issues/77) (9.3, reseñas) y [#198](https://github.com/zgfnicolas/cartio/issues/198) (9.12, diseño del artefacto y esqueleto).

**`09d-ficha-mobile` — Ficha con reseñas.** Es la ficha completa.
1. Encabezado sobre la portada: "←" a la izquierda y el botón Secundario "Favorito" con corazón a la derecha (`aria-label` "Agregar a favoritos").
2. **Portada** a todo el ancho, de unos 150 px de alto.
3. `h1` con el nombre del comercio.
4. Fila: badge de tipo, badge de precio ("Hasta $15.000 por persona"; el tablero muestra los signos) y "★ 4,6 (38 reseñas)".
5. Datos en `body-sm`: dirección; "● **Abierto** · hoy de 7:30 a 21:00"; servicios ("Para llevar · Wi-Fi · Mesas afuera"); medios de pago ("Efectivo · Débito · Crédito · Transferencia o QR").
6. Acciones: "Cómo llegar" (Azul, HU-05) y "Llamar" (Secundario).
7. Barra segmentada "Menú | Reseñas (38)" a todo el ancho; en el tablero está activa "Reseñas".
8. **Reseñas:** `h2` "Reseñas verificadas" y "Más nuevas primero" a la derecha. Cada reseña es una tarjeta con: nombre del autor y el badge "Visita verificada"; "★★★★★ 5 · hace 2 días · desayuno"; los productos puntuados ("Medialunas x3 ★5 · Café con leche ★4"); el texto; las fotos en miniaturas; la "Respuesta del comercio" en una caja `sunken` con borde izquierdo `ink`; y el enlace "Denunciar" abajo a la derecha (HU-10, RN-16).
9. Enlace "Ver las 38 reseñas".

**`03-menu-mobile` — Menú público, sin sesión.**
1. Encabezado `paper`: "←", logo centrado e "Ingresar" como enlace a la derecha.
2. Cabecera del comercio: logo de 56 px con iniciales, nombre en `h1`, badge de tipo y "★ 4,6 (38 reseñas)".
3. Dirección con ícono de pin, "● **Abierto** · hoy de 7:30 a 21:00" con ícono de reloj y el enlace "Ver todos los horarios".
4. "Cómo llegar" (Azul).
5. Aviso de otras sucursales: "También en Barrio Norte: [Cafetería Andén — Barrio Norte], con su propio cartón."
6. Caja `orange-soft` con ícono de regalo: "**Sumá sellos acá:** 8 sellos = 1 café con leche de regalo." y el Primario "Iniciá sesión para sumar sellos".
7. Chips de categorías con desplazamiento horizontal ("Cafetería", "Pastelería", "Salado", "Bebidas frías"); la actual en `blue-soft`. Llevan a cada sección.
8. Secciones por categoría con su `h2` y las [tarjetas de producto](#tarjeta-de-producto-menú-público).
9. Al pie, en `caption`: "Precios en pesos. El menú es para consultar: los pedidos se hacen en el mostrador."

**`03b-menu-sesion-mobile` — Menú con sesión.** Encabezado con "←" y el nombre del comercio. Los chips de categorías quedan **fijos arriba** al desplazarse, con una sombra dura debajo. Debajo, una caja `orange-soft` con el cartón resumido: "**Tu cartón acá:** 5 de 8 sellos", el enlace "Ver cartón", la fila de círculos, "8 sellos = 1 café con leche de regalo. Te faltan 3." y el Primario "Sumar sello". Después siguen las secciones del menú.

**`03-menu-desktop` — Menú del comercio.** Barra superior del cliente y columna de 480 px: enlace "← Comercios"; cabecera con logo, nombre, tipo y Puntuación; dirección, horario y enlace "Horarios" con "Cómo llegar" (Azul) a la derecha; la caja `orange-soft` "Sumá sellos acá" con "Tu cartón: 5 de 8 · te faltan 3" en `mono-sm` y el Primario "Sumar sello"; chips de categorías y secciones del menú.

**Cómo conviven ficha y menú:** en el celular, la ficha (`09d`) tiene las pestañas "Menú | Reseñas"; el menú (`03-menu-mobile`) es la misma ficha con la pestaña "Menú", con la cabecera resumida. La ficha con la pestaña "Menú" activa no está dibujada como tablero propio: se arma con la cabecera de `09d` y el contenido de `03-menu-mobile`.

**Estados:** producto sin foto y agotado, dibujados. Comercio sin reseñas, menú vacío, comercio inexistente o desactivado, y error al cargar: **sin diseño**.

### HU-05 — Abrir la ubicación en Google Maps

- **Tableros:** `09d-ficha-mobile` (botón "Cómo llegar"); también en `03-menu-mobile`, `03-menu-desktop` y en la tarjeta flotante del mapa (`09c-mapa-mobile`).
- **Reglas:** ninguna.
- **Ticket:** [#97](https://github.com/zgfnicolas/cartio/issues/97) (12.4).

"Cómo llegar" es un botón **Azul** con ícono de flecha de navegación. Es un enlace hacia afuera que abre Google Maps con la ubicación del comercio. No tiene pantalla propia.

### HU-06 — Mostrar mi QR en la caja

- **Tableros:** `05b-mi-qr-mobile`, `05c-esperando-mobile`, `05d-exito-mobile`; en escritorio, `05-sello-desktop`.
- **Reglas:** RN-01 (solo el servidor suma), RN-02 (un sello por día), RN-03 (QR de un solo uso, 60 s, se renueva cada 30 s), RN-22 (email verificado).
- **Ticket:** [#79](https://github.com/zgfnicolas/cartio/issues/79) (10.1) y [#207](https://github.com/zgfnicolas/cartio/issues/207) (10.7, alinea la pantalla con los tableros).
- **Versión del artefacto:** `1797079953-b025`, leída el 12/12/2026 (las otras pantallas siguen en la versión de arriba).

**`05b-mi-qr-mobile` — Mostrar mi QR a la caja.** Encabezado con "✕" y "Mi QR".
1. `h1` centrado "Mostrale este QR a la caja" y "La persona de la caja lo escanea y confirma tu visita."
2. [QR rotativo](#código-de-canje-y-qr-rotativo) grande, centrado, con `aria-label` "Tu QR para sumar un sello", y debajo "Se renueva en **0:18**".
3. Banner info `orange-soft`: "Es de un solo uso y cambia cada 30 segundos, así una captura no sirve."
4. Al pie, en `body-sm`: "Lucía · subí el brillo si la caja no lo lee".

**`05c-esperando-mobile` — Esperando la confirmación.** Encabezado "✕ Sumar sello". Centrado: círculo de 120 px con un indicador giratorio, `h1` "Estamos confirmando tu visita", el nombre del comercio, "Tarda unos segundos. No cierres la app.", un banner info `paper` ("Si mostraste tu QR, la caja tiene que tocar "Confirmar". Si ya lo hizo y no ves el sello, actualizá.") y el Secundario "Actualizar".

**`05d-exito-mobile` — Sumaste un sello.** Encabezado "✕ Sumar sello".
1. "✓ Visita confirmada" en `label` `success`.
2. `display` "Sumaste un sello".
3. Cartón grande del comercio con el contador "6/8"; el sello nuevo lleva un aro `blue` y entra con un rebote de 200 ms, de punteado a `lime` (sin movimiento con "reducir movimiento").
4. "**Te faltan 2** para el café con leche."
5. Variante si completó el cartón: banner `lime` con ícono de regalo "**Recompensa lista.** Ya podés canjear tu café con leche."
6. Primario "Seguir".

**`05-sello-desktop` — Sumar un sello (escritorio).** Con la barra superior y "Mi QR" activa. En la columna de 480 px: `h1` "Mostrale este QR a la caja", "La persona de la caja lo escanea y confirma tu visita. Cada visita suma un sello, una vez por día en cada comercio.", el QR con "Se renueva en 0:18", el banner "Es de un solo uso y cambia cada 30 segundos. Cuando la caja confirme, vas a ver el sello en tu cartón.", un banner `paper` con ícono de celular "Para **escanear el QR del comercio** abrí Cartio en tu celular: necesitamos la cámara y tu ubicación." y el Secundario "Ya me confirmaron: ver mi cartón". En escritorio no se escanea: solo se muestra el QR.

**Estados:** email sin verificar: `05-error-sin-verificar-mobile` (HU-07). La caja confirmó: en el celular y en escritorio la pantalla pasa sola al éxito. En el celular, "Ya me escanearon" lleva a `05c`. El rechazo de la caja (ya sumó hoy, miembro del comercio) se muestra en la caja (HU-12) y el cliente no lo ve: a los 60 s, "Todavía no vemos tu visita" con "Volver a mostrar mi QR" (sin diseño). Si la consulta falla o no hay conexión, `05c` lo avisa.

### HU-07 — Escanear el QR del comercio al pagar

- **Tableros:** `05-sello-mobile`, `05-sello-errores-mobile`, `05-error-fuera-mobile`, `05-error-ubicacion-mobile`, `05-error-ya-sumaste-mobile`, `05-error-sin-verificar-mobile`; el éxito es `05d-exito-mobile` y la invitación a reseñar, `13a` (HU-10). En escritorio, `05-sello-desktop` remite al celular.
- **Reglas:** RN-02, RN-03, RN-04 (150 m), RN-22.
- **Ticket:** [#80](https://github.com/zgfnicolas/cartio/issues/80) (10.2); el ajuste al artefacto, [#208](https://github.com/zgfnicolas/cartio/issues/208) (10.8).
- **Versión leída:** `1797003707-e651` (la del resto del documento es `1796787879-d0b8`).

**`05-sello-mobile` — Escanear el QR de la caja.** Encabezado "✕ Sumar sello": barra `paper` a todo el ancho con borde inferior `stroke`, "✕" de 24 px sin borde en un área de 44 px y el título en `label`. En el celular no hay barra superior ni inferior.
1. `h1` "Escaneá el QR de la caja" y "Cuando pagues, pedile a la persona de la caja que toque **"Cobrar con sello"**. Aparece un QR en su pantalla: apuntalo con la cámara." Los dos, alineados a la izquierda.
2. Visor de la cámara: rectángulo `ink` de 300 px de alto, radio `radius-lg` y borde de 3 px, con un marco cuadrado centrado de 180 px, borde de 4 px `cream` y un anillo `ink`.
3. Banner `paper` con ícono de pin `success`: "**Ubicación activada.** La usamos solo para confirmar que estás en el comercio. No la guardamos."
4. Enlace centrado "No puedo escanear: mostrar mi QR" (lleva a HU-06).

Los errores usan la [pantalla de resultado](#pantalla-de-resultado), con el encabezado "✕ Sumar sello":

| Tablero | Ícono y antetítulo | Título | Texto | Acciones |
| --- | --- | --- | --- | --- |
| `05-error-fuera-mobile` (RN-04) | Pin, "Error · lejos del comercio" | "Parece que no estás en el comercio" | "Para sumar con el QR de la caja tenés que estar a 150 metros o menos de Cafetería Andén — Centro." | Primario "Mostrar mi QR a la caja"; enlace "Probar de nuevo" |
| `05-error-ubicacion-mobile` (RN-04) | Pin tachado, "Error · ubicación" | "Activá la ubicación precisa" | "Necesitamos saber que estás en el comercio. Activá la ubicación precisa en tu celular, o mostrá tu QR y la caja confirma la visita." | Primario "Mostrar mi QR a la caja"; enlace "Cómo activar la ubicación" |
| `05-error-ya-sumaste-mobile` (RN-02) | Calendario con tilde, "Aviso · un sello por día" | "Ya sumaste el sello de hoy" | "En cada comercio se suma un sello por día. Volvé mañana a Cafetería Andén — Centro y sumá el próximo." | Secundario "Ver mi cartón"; enlace "Volver al inicio" |
| `05-sello-errores-mobile` (RN-03) | Reloj, "Error · QR vencido" | "Ese QR ya no sirve" | "Cada QR dura un minuto y se usa una sola vez. Pedile a la caja que toque "Cobrar con sello" de nuevo y escaneá el QR nuevo." | Primario "Escanear otra vez"; enlace "Mostrar mi QR" |
| `05-error-sin-verificar-mobile` (RN-22) | Sobre en `blue-soft`, "Aviso · falta un paso" | "Verificá tu email para continuar" | "Te mandamos un enlace a lucia@ejemplo.com. Cuando lo toques, vas a poder sumar sellos, canjear y reseñar." | Primario "Reenviar el enlace" (público y por email, #434); enlace "Seguir viendo el menú" |

**`05d-exito-mobile` — Visita confirmada.** Sin tarjeta, alineado a la izquierda, con el encabezado "✕ Sumar sello". "✓ Visita confirmada" en `label` `success`; `display` de 40 px "Sumaste un sello"; el cartón con el contador y "Te faltan 2…"; la variante "Recompensa lista" cuando se completa; Secundario "Escribir una reseña" (lleva a `/resenas/nueva?visitId=…`, HU-10) y Primario "Seguir" (lleva al inicio).

**Estados sin diseño** (se resuelven con la [pantalla de resultado](#pantalla-de-resultado) y sus textos actuales, en [#208](https://github.com/zgfnicolas/cartio/issues/208)): enviando ("Confirmando tu visita"); cámara denegada o no disponible; QR que no es de Cartio; miembro del comercio que escanea (RN-08, del lado del cliente); comercio no encontrado o desactivado; error genérico.

**Sin diseño, se decide en el ticket:** el paso previo de permisos de cámara y ubicación. Decisión de [#208](https://github.com/zgfnicolas/cartio/issues/208): se piden juntos, primero la ubicación y después la cámara, al tocar "Activar cámara y ubicación". La pantalla usa el esqueleto de `05-sello-mobile` con el visor apagado y el Primario adentro, y un banner `paper` con "**Vamos a usar tu cámara y tu ubicación solo mientras escaneás el QR.** La ubicación sirve para confirmar que estás en el comercio y no la guardamos." Si se niega la ubicación, no se abre la cámara: va a `05-error-ubicacion-mobile`. Con el visor abierto, el banner dice lo del tablero ("Ubicación activada") y, al leer el QR, se toma una lectura nueva de la ubicación, que es la que viaja a la API (RN-04, RNF-09).

### HU-08 — Ver mis cartones de sellos

- **Tableros:** `04-carton-mobile`, `04b-carton-progreso-mobile`, `04c-carton-completo-mobile`, `04-carton-desktop`; el resumen está en "Mis cartones" de `02-home-mobile` y `02b-home-vacio-mobile`.
- **Reglas:** RN-06 (vencimiento), RN-25 (visita anulada), RN-26 (recompensas).
- **Ticket:** [#81](https://github.com/zgfnicolas/cartio/issues/81) (10.3).

**Inicio del cliente — `02-home-mobile`.** Es la pantalla de "Inicio" y es distinta de "Comercios".
1. Encabezado con logo y avatar.
2. `h1` "Hola, Lucía" y "¿Dónde comés hoy?" en `body` `ink-muted`.
3. Primario "Escanear QR del comercio" (ícono de escanear) y debajo Secundario "Mostrar mi QR en la caja" (ícono de QR), los dos a todo el ancho.
4. `h2` "Mis cartones" con el enlace "Ver todos" a la derecha, y las [tarjetas de cartón compactas](#tarjeta-de-cartón-compacta). Primero las que tienen la recompensa lista.
5. `h2` "Comercios", campo "Buscar por nombre" (con lupa y el ejemplo "Por ejemplo, Andén") y tarjetas de comercio.
6. Barra inferior con "Inicio" activa.

**`02b-home-vacio-mobile` — Inicio sin cartones.** En "Mis cartones", en lugar de las tarjetas: una caja con borde **punteado** `ink`, cuatro círculos de sello vacíos, "**Tu primer sello te espera**", "Cuando pagues en un comercio de Cartio, pedile a la caja el QR y escanealo. Cada visita suma un sello.", el Primario "Escanear QR del comercio" y el enlace "O mostrá tu QR en la caja". El buscador muestra una búsqueda en curso ("helad") con el resultado "2 comercios con "helad"" en `caption`.

**`04-carton-mobile` — Cartón vacío.** Encabezado "← Mis sellos". `h1` con el comercio, "Recompensa: café con leche por 8 sellos", el cartón grande con "0/8" y todos los sellos punteados, "Todavía no tenés sellos acá. Cada visita suma uno.", el Primario "Sumar mi primer sello" y, en `caption`, "Los sellos de Barrio Norte no se suman a los de Centro: cada comercio tiene su cartón."

**`04b-carton-progreso-mobile` — Cartón en progreso, con historial.**
1. Encabezado "← Mis sellos", `h1` con el comercio y "Recompensa: café con leche por 8 sellos".
2. Cartón grande "5/8", con "**Te faltan 3** para el café con leche." y "El sello más próximo vence el 2/6/2027."
3. `h2` "Otras recompensas": filas con el producto y el costo en `mono` ("Medialunas de manteca x3 · 10 sellos").
4. `h2` "Historial de visitas": filas separadas por `line-muted`, con "Mié 2/12 · 9:14" a la izquierda y "+1 sello" a la derecha. Una visita anulada va tachada y con el badge "Anulada".
5. Enlace "Ver historial completo".

**`04c-carton-completo-mobile` — Recompensa disponible.** El cartón lleva el badge `lime` "Recompensa lista" en lugar del contador y todos los sellos en `lime`, con el último (regalo) con aro `ink`. Debajo: "**Completaste el cartón.** Canjealo por una pizza muzzarella chica.", el Primario "Canjear" con ícono de regalo y "Pedí el canje cuando estés en el comercio: el código dura 15 minutos. Los sellos se descuentan recién cuando la caja lo entrega."

**`04-carton-desktop`.** Barra superior con "Mis sellos" activa; columna de 480 px con "← Mis cartones", logo, nombre, "Recompensa: … · [Ver menú]", el cartón grande, el Primario "Sumar sello" a todo el ancho, "Otras recompensas" e "Historial de visitas" (la anulada dice "Anulada por el comercio").

**Estados:** cartón vacío y lista sin cartones, dibujados. La lista completa de "Mis sellos" (la pantalla a la que lleva "Ver todos" y el destino "Mis sellos"): **sin diseño**; hoy existe solo como "Mis cartones" del inicio. Sellos vencidos y comercio desactivado (RN-24: el cartón se ve pero no se suma): **sin diseño**.

### HU-09 — Canjear una recompensa

- **Tableros:** `04c-carton-completo-mobile` (inicio), `04d-canje-mobile`, `04e-canjeado-mobile`.
- **Reglas:** RN-07 (canje en dos pasos, código de un solo uso que vence a los 15 min), RN-09 (se descuentan los sellos que vencen antes).
- **Ticket:** [#82](https://github.com/zgfnicolas/cartio/issues/82) (10.4). API: [#57](https://github.com/zgfnicolas/cartio/issues/57), [#58](https://github.com/zgfnicolas/cartio/issues/58) y [#59](https://github.com/zgfnicolas/cartio/issues/59).

**`04d-canje-mobile` — Código para la caja.** Encabezado "← Canje".
1. El comercio en `caption` `ink-muted`, centrado.
2. `h1` "Mostrale este código a la caja" y "Recompensa: **pizza muzzarella chica**".
3. El [código de canje](#código-de-canje-y-qr-rotativo) "482 913" y "Vence en **14:32**".
4. Banner info `orange-soft`: "Es de un solo uso. La persona de la caja lo ingresa y te entrega la recompensa."
5. Destructivo a todo el ancho "Cancelar canje" y "Si lo cancelás o vence, no perdés ningún sello."

**`04e-canjeado-mobile` — Recompensa entregada.** Encabezado "← Mis sellos". Banner de éxito "**Canje entregado.** Disfrutá tu pizza muzzarella chica."; el comercio y la recompensa; el cartón con el título "Cartón nuevo" y "0/8"; "Empezás de nuevo con tu próxima visita."; `h2` "Canjes" con filas "Jue 3/12 · Pizza muzzarella chica" y el badge "Entregado".

**Estados sin diseño (resueltos en [#82](https://github.com/zgfnicolas/cartio/issues/82)):** canje vencido del lado del cliente y canje cancelado (por el cliente o por otra regla `RN-08`/`RN-24`) usan la [pantalla de resultado](#pantalla-de-resultado) con anuncio accesible (`role="status"`); la confirmación antes de cancelar usa el [diálogo de confirmación](#diálogo-de-confirmación) con la acción segura `"Seguir con el código"` enfocada por defecto. En `04e-canjeado-mobile` se reutiliza `StampCard` con el título `"Cartón nuevo"` cuando el saldo queda en `0` (`"Tu cartón"` si conserva saldo).

### HU-10 — Dejar una reseña detallada, con fotos

- **Tableros:** `13a-resena-paso1-mobile`, `13b-resena-paso2-mobile`, `13c-resena-paso3-mobile`, `13d-resena-errores-mobile`, `05f-resena-enviada-mobile`, `13e-mis-resenas-mobile`, `13f-denunciar-mobile`. `05e-resena-mobile` es la versión corta original y **no se implementa**.
- **Reglas:** RN-10 (visita verificada; puntuación, un producto y 80 a 2000 caracteres), RN-11 (una por visita), RN-12 (7 días), RN-13 (edición por 48 h y borrado), RN-16 (denuncias y reseñas ocultas), RN-17 (hasta 3 fotos JPG, PNG o WebP de 2 MB).
- **Ticket:** [#83](https://github.com/zgfnicolas/cartio/issues/83) (10.5) y [#84](https://github.com/zgfnicolas/cartio/issues/84) (10.6, denunciar).

**Encabezado de los tres pasos:** "←", `h1` "Reseñar Cafetería Andén" y debajo "Visita del 5/12 · quedan 5 días para reseñar" en `caption`; luego la [barra de pasos](#barra-de-pasos).

**`13a-resena-paso1-mobile` — Paso 1 de 3: puntuación y productos.**
1. "Puntuación general \*" en `h3` y cinco estrellas `mustard` de 32 px con borde `ink`; debajo "4 de 5 · Muy bueno".
2. "¿Qué pediste? \*" en `h3` y "Puntuá al menos un producto del menú."
3. Lista de productos del menú como tarjetas con casilla, nombre y precio en `mono`. Al marcar uno, la tarjeta suma `shadow-md` y cinco estrellas para puntuarlo.
4. Primario "Siguiente" al pie.

**`13b-resena-paso2-mobile` — Paso 2 de 3: detalles (todo opcional).**
- Los detalles opcionales se muestran abiertos, como en este tablero; no se pliegan.
- "Aspectos": filas con estrellas para Comida, Atención, Ambiente, Limpieza y Relación precio-calidad.
- "Momento": Desayuno, Almuerzo, Merienda, Cena, Trasnoche.
- "Modalidad": En el local, Para llevar, Delivery.
- "Ocasión": Solo, Pareja, Familia, Amigos, Trabajo.
- "Espera": Menos de 10 min, 10 a 20 min, 20 a 40 min, Más de 40 min.
- "Gasto por persona": campo con "$".
- Pie: "Atrás" (Secundario) y "Siguiente" (Primario), en fila.

**`13c-resena-paso3-mobile` — Paso 3 de 3: tu opinión.**
1. "Título (opcional, hasta 80)".
2. "Tu reseña \*": área de texto con "Entre 80 y 2000 caracteres" a la izquierda y el contador "172 / 2000" a la derecha, en `success` cuando llega al mínimo.
3. "Etiquetas" (selección múltiple): Buena atención, Rápido, Porciones abundantes, Buen precio, Lindo ambiente, Ideal para ir en familia, Apto para trabajar.
4. "¿Volverías?": Sí / No.
5. "Fotos Hasta 3 · JPG, PNG o WebP · 2 MB cada una": miniaturas de 96 px con un botón "✕" (`aria-label` "Quitar foto") y una casilla punteada "+ Agregar".
6. Banner `blue-soft`: "Tu reseña se publica con tu nombre y la marca "Visita verificada". Podés editarla durante 48 h."
7. Pie: "Atrás" y "Publicar reseña".

**`13d-resena-errores-mobile` — Errores de validación.** "Paso 3 de 3 · Hay datos para corregir". Banner de error "Revisá 3 datos antes de publicar" con enlaces a cada error ("El texto es muy corto", "Una foto pesa más de 2 MB", "Falta puntuar un producto (paso 1)"). Errores en su lugar, con ícono ⚠: "Escribí al menos 80 caracteres." (con el contador "24 / 2000" en `error`), la miniatura que falló con borde `error` y "IMG_2204.HEIC no se subió", "IMG_2204.HEIC no se pudo subir: usá JPG, PNG o WebP de hasta 2 MB." y "Podés subir hasta 3 fotos. Quitá una para agregar otra.". Si la ventana venció: banner de error "**Ya no podés reseñar esta visita** Pasaron los 7 días desde la visita, o la visita ya tiene una reseña." y "Publicar reseña" deshabilitado (borde punteado, sin sombra).

**`05f-resena-enviada-mobile` — Reseña publicada.** Encabezado "✕ Tu reseña". Pantalla de resultado de éxito: tilde `success` en círculo, `h1` "Publicaste tu reseña", "Gracias por contar cómo te fue. Aparece como **reseña verificada** en Cafetería Andén — Centro.", una tarjeta con la vista previa de la reseña (estrellas, badge "Visita verificada", producto y texto), "Podés editarla durante 48 horas o borrarla cuando quieras." y el Secundario "Volver al inicio".

**`13e-mis-resenas-mobile` — Mis reseñas.** Encabezado "← Mis reseñas" y barra inferior con "Perfil" activa. Una tarjeta por reseña con el comercio, un estado a la derecha, "★ 4 · hace 17 h" y el comienzo del texto:
- **Editable:** badge `blue-soft` "Editable 31 h más" y los botones "Editar" (Secundario) y "Borrar" (Secundario con texto `error`).
- **Ya no editable:** "Ya no se puede editar" en `caption` `ink-muted`, la respuesta del comercio si la hay y solo "Borrar".
- **Oculta por moderación:** tarjeta `sunken` con borde punteado, badge "Oculta por moderación" en `error`, "Solo vos la ves. No cuenta para la Puntuación y no se puede editar." y "Borrar".
- Diálogo al borrar: "¿Borrar tu reseña de Cafetería Andén?", "Deja de verse y de contar para la Puntuación. Esa visita no habilita otra reseña." con "Cancelar" y "Borrar" (Destructivo).

**`13f-denunciar-mobile` — Denunciar una reseña.** Hoja inferior sobre la ficha: "Denunciar reseña", "Reseña de Martín G. · Una denuncia por persona y reseña. La revisa el administrador.", "Motivo \*" como texto libre (ejemplo: "Contanos qué tiene de malo esta reseña"), contador de hasta 500 caracteres, "Las respuestas del comercio no se pueden denunciar.", y "Cancelar" con "Enviar denuncia" (Primario). Después de enviar: estado de éxito "**Recibimos tu denuncia** No te vamos a mandar un mail con el resultado." Si ya la denunció, se muestra "Ya denunciaste esta reseña"; al superar el límite, "Llegaste al límite de 10 denuncias por día, probá más tarde". En ambos errores el motivo queda escrito.

**Cómo se llega a reseñar:** después de sumar un sello (`05d-exito-mobile`), el botón "Escribir una reseña" lleva a `/resenas/nueva?visitId=…`. El formulario usa los datos de esa visita; no se agrega un historial de visitas.

**Estados sin diseño:** editar una reseña (formulario de edición), lista de "Mis reseñas" vacía, y denuncia repetida.

### HU-11 — Preguntarle al asistente dónde comer algo

- **Tableros:** `10a-asistente-mobile`, `10b-asistente-sin-datos-mobile`, `10c-asistente-limite-mobile`, `10d-asistente-ocupado-mobile`, `10-asistente-desktop`. Dibujan el asistente como una pantalla con su pestaña. **Desde #269 manda el bloque "Cómo quedó: un panel en lugar de una pantalla"**, más abajo; los tableros siguen valiendo para los textos y los estados (sin datos, límite, ocupado).
- **Reglas:** RN-30 (solo datos del sistema), RN-31 (20 consultas por día; una repregunta y "ocupado" no descuentan; tope de 40 pedidos por día).
- **Ticket:** [#102](https://github.com/zgfnicolas/cartio/issues/102) (13.4); el panel flotante, [#269](https://github.com/zgfnicolas/cartio/issues/269). La API se implementó en [#99](https://github.com/zgfnicolas/cartio/issues/99) a [#101](https://github.com/zgfnicolas/cartio/issues/101).

**`10a-asistente-mobile` — Respuesta con comercios.**
1. Encabezado `paper`: `h1` "Asistente", debajo "Responde solo con comercios, platos y reseñas de Cartio" en `caption`, y la nota "Hasta 20 consultas por día". El tablero no dibuja un contador; desde #278 el panel avisa "Te quedan N consultas hoy" desde 5 restantes.
2. Conversación:
   - **Pregunta del usuario:** burbuja `ink` con texto blanco, alineada a la derecha.
   - **Respuesta:** burbuja `paper` con borde `stroke`, alineada a la izquierda.
   - **Comercios citados:** debajo de la respuesta, una tarjeta por comercio con logo de iniciales, nombre, tipo y solo el estado/distancia que devuelva el servidor, producto y precio en `mono`, puntaje y cantidad de reseñas, citas sin autor y el enlace "Ver comercio".
   - **Fuente:** "Los datos de precios y puntajes salen de Cartio." en `caption`, sin inventar una hora de actualización.
   - **Sugerencias:** botones con preguntas completas ("¿Dónde hay milanesas?", "¿Qué platos veganos ofrecen?"); son preguntas completas.
3. Compositor fijo abajo: campo "Tu pregunta" (ejemplo "Plato, precio o zona") y botón Primario "Preguntar". El campo y el botón van en la misma fila, con el contador `n/500` junto a la etiqueta. Enter envía y Shift+Enter agrega una línea; la ayuda de teclado se muestra solo desde `md`. Durante la espera se cancela desde la tarjeta pendiente ("Cancelar consulta"). Al enviar o reintentar, la pantalla sube hasta la pregunta. En `caption`: "Tus preguntas las procesa un proveedor externo de IA. No compartas datos personales."
4. Barra inferior con "Asistente" activa.

**Memoria del asistente (#327, HU-28; sin tablero).** En el perfil del cliente (`/perfil`), después de los accesos, la sección "Memoria del asistente" con un interruptor apagado por defecto (`role="switch"`, 44 px) y el texto de consentimiento: qué se guarda, que las restricciones de salud son datos sensibles (Ley 25.326), que apagarla borra todo y que la baja también. Con la memoria activada lista cada preferencia (texto del servidor en segunda persona, "Sos vegano"; "Pendiente" si es deducida y aún no confirmada) con "Borrar", y "Borrar todo" con confirmación en un diálogo; apagar con preferencias guardadas también confirma. En la respuesta del asistente, cuando el servidor aplicó preferencias, una línea "Tuve en cuenta que sos vegano y evitás maní." antes del resumen de criterios. **Datos libres (#328):** el texto de consentimiento suma que también guarda frases sobre los gustos ("evito los lugares ruidosos"); debajo de las preferencias, la lista "Otras cosas que recuerdo" muestra cada frase con su propio texto, "Pendiente" si es deducida y todavía no confirmada, y su "Borrar" (apagar y "Borrar todo" cuentan los dos tipos). En la respuesta, si el asistente usó alguna, una segunda línea: "Tuve en cuenta lo que me contaste: "Evita los lugares ruidosos"." Sin tablero en el artefacto: sale de `docs/design.md`.

**`10b-asistente-sin-datos-mobile` — Sin datos (RN-30).** La API envía "No encontré eso en Cartio". La pantalla no inventa por qué faltan resultados y agrega "No te voy a recomendar lugares que no están en el sistema." Debajo, botones con preguntas completas ("¿Dónde hay milanesas?", "¿Qué platos veganos ofrecen?") y el enlace "Buscar con filtros".

**`10c-asistente-limite-mobile` — Límite diario (RN-31).** Solo cuando la API devuelve `assistant_daily_limit`, la respuesta explica: "**Llegaste a las 20 consultas de hoy** Mañana vas a poder volver a preguntar. Mientras tanto, buscá comercios con los filtros." y ofrece "Ver comercios". El compositor queda deshabilitado. Antes de alcanzarlo, desde 5 restantes, el panel avisa "Te quedan N consultas hoy" (#278). El tope técnico de 40 pedidos (`assistant_request_limit`) se muestra con el mismo estado y su propio texto: "Llegaste al máximo de pedidos de hoy al asistente".

**`10d-asistente-ocupado-mobile` — Ocupado (RN-31).** La respuesta es un banner de error: "**El asistente está ocupado, probá en un minuto** Tu pregunta no se descontó de las 20 del día." con el Secundario "Reintentar". Cuando el servidor llegó a su tope diario de tokens (`assistant_server_busy`), el aviso dice "El asistente llegó a su límite de hoy. Volvé a probar mañana." y no ofrece reintentar; con el tope de tokens del cliente (`assistant_token_limit`) se ve como el límite diario (#278).

**`10-asistente-desktop`.** Barra superior con "Asistente" activa. Columna central de unos 520 px con borde `stroke` a los lados: encabezado con "Asistente", "Responde solo con comercios, platos y reseñas de Cartio. Nunca inventa." y la nota estática "Hasta 20 consultas por día". Los comercios citados van en **tres tarjetas en fila**. El compositor dice "Preguntar" con texto.

**Cómo quedó: un panel en lugar de una pantalla ([#269](https://github.com/zgfnicolas/cartio/issues/269)).** Los tableros dibujan una pantalla con su pestaña; para una tarea corta eso sacaba al cliente de lo que estaba mirando. Desde #269:
- **Botón flotante:** abajo a la derecha, por encima de la barra inferior, en todas las pantallas del cliente y del visitante salvo los pasos de cuenta (`/ingresar`, `/registrarse`, `/demo`, `/sumar-comercio`, `/verificar-email`, `/recuperar-contrasena`, `/definir-contrasena`), Escanear y Mi QR, el panel del dueño, el Modo caja y `/admin`. No se muestra al administrador (RN-27). En el celular es un círculo `orange` de 56 px con el ícono de chat (`aria-label` "Preguntar al asistente"); desde `md` lleva además el texto "Preguntar". Con el mapa en pantalla sube para no tapar la atribución de OpenStreetMap, y con el teclado abierto se oculta.
- **Panel:** en el celular, hoja inferior modal del 85 % del alto, con manija, fondo de tinta y foco atrapado. Desde `md`, panel flotante no modal de 400 px de ancho abajo a la derecha (hasta 620 px de alto): se puede seguir usando la página, y tocar afuera no lo cierra. En los dos se cierra con ✕ o con Escape, y el foco vuelve al botón.
- **Encabezado:** `h2` "Asistente de IA" con el ícono de destellos a la izquierda ([#286](https://github.com/zgfnicolas/cartio/issues/286)) y "Responde solo con comercios, platos y reseñas de Cartio." en `caption`.
- **Conversación:** vive mientras dura la pestaña: cerrar el panel o cambiar de pantalla no la borra ni corta una consulta en curso; cambiar de cuenta la vacía. No se guarda en ningún lado.
- **Recomendaciones:** una lista vertical numerada del 1 al 3, en el orden del servidor. Cada comercio es una tarjeta-fila que es entera un enlace a la ficha: número, iniciales, nombre, tipo, estado y distancia si vienen, plato y precio en `mono`, estrella con puntaje y reseñas y una cita recortada a dos líneas con su nota (por ejemplo "5/5"). Muestra una sola cita por comercio: el puntaje del plato y las demás reseñas están en la ficha. En el celular, tocarla cierra el panel; en escritorio queda abierto.
- **Criterios y motivos ([#277](https://github.com/zgfnicolas/cartio/issues/277), [#332](https://github.com/zgfnicolas/cartio/issues/332)):** debajo del mensaje y arriba de la lista, una línea en `ink-muted` con los filtros con los que buscó ("Busqué platos de menos de $ 10.000 abiertos ahora", incluyendo dieta, gasto por persona, recompensas, novedad, ocasión, momento, modalidad, espera o tipo de ordenamiento según lo aplicado); no aparece si no hay filtros. Cada tarjeta suma una línea "Por qué: …", con hasta 4 de los 17 motivos verificables con datos o `signals` de la tarjeta (precio, puntaje, reseñas, abierto ahora, distancia, coincidencia, dieta, ambiente, atención, espera, precio-calidad, porciones, familia, trabajo, recompensa, popularidad y novedad). Los textos salen de códigos y filtros del servidor, nunca de texto del modelo.
- **Progreso:** reemplaza la tarjeta pendiente. Una línea `sunken` sin borde ni sombra, con un indicador que gira, el texto de lo que hace el servidor en `ink-muted` y "Cancelar" como enlace. "Ver pasos" despliega los pasos reales del SSE (hecho y en curso). Al terminar queda como resumen de una línea, por ejemplo "Buscó en menús y reseñas", armado solo con las herramientas que informó el servidor (hasta 11 herramientas).
- **Conversación corta ([#278](https://github.com/zgfnicolas/cartio/issues/278)):** el panel manda las últimas 3 vueltas como contexto (solo en memoria; el servidor vuelve a validar los ids). Cada pregunta nueva puede apoyarse en la anterior ("y algo más barato").
- **Repregunta:** si la pregunta es muy abierta ("algo para comer") el asistente puede aclarar antes de recomendar. La pregunta y los chips los arma la web desde valores cerrados ("¿Priorizo precio o puntaje?" con "Más barato" y "Mejor puntuado"); tocar un chip manda la respuesta directo, sin llenar el campo, y la burbuja del cliente muestra el texto del chip. Los chips quedan solo en la última vuelta. Como máximo 2 repreguntas seguidas: la tercera vuelta recomienda o se abstiene.
- **Repregunta libre y dimensiones nuevas ([#333](https://github.com/zgfnicolas/cartio/issues/333), `#423`):** si el servidor manda una pregunta libre ya validada, se muestra en lugar de la cerrada. Hay tres dimensiones más: `entity` ("¿A cuál te referís?", con los nombres de los comercios o platos de la base), `price_amount` ("¿Qué monto querés decir?", con los montos en pesos) y `place` ("¿Dónde querés buscar?", con las zonas del catálogo). En la de zona hay además un botón `"Buscar cerca mío"` (si ya hay zona o GPS activo en el navbar) o `"Elegir zona"` (que abre `AreaSelectorDialog` del navbar). La burbuja del cliente muestra el nombre que tocó.
- **Lo que entendí y relajación ([#333](https://github.com/zgfnicolas/cartio/issues/333)):** el resumen de criterios suma la zona y lo excluido ("sin picante", "que no sean heladerías", "en Costanera"). Si el servidor relajó restricciones, debajo del mensaje una línea en negrita dice qué no se cumple ("No se cumple: abierto ahora."), con textos de la web para cada código cerrado, y la tarjeta de un comercio cerrado muestra "Abre hoy a las 20:00" o "Abre mañana a las…".
- **Chips de refinamiento:** debajo de la última respuesta, "Más barato" y "Abierto ahora"; y "Cerca mío" cuando la ubicación aproximada está activa ([#279](https://github.com/zgfnicolas/cartio/issues/279)). Se oculta el que la búsqueda ya aplicó. Repiten la pregunta original con el cambio y cuentan como una consulta con respuesta.
- **Ubicación compartida con el navbar ([#279](https://github.com/zgfnicolas/cartio/issues/279), `#423`, RNF-09):**
  - El asistente reutiliza por defecto la zona aproximada elegida o el GPS activado desde `AreaSelectorDialog` del navbar (`~100 m`, solo en memoria, sin guardarse ni enviarse al modelo). Se quitó el chip `"Usar mi ubicación"`, los banners de GPS y el diálogo de permiso propios del compositor.
  - Cuando hay una zona o GPS activo, el compositor muestra una línea compacta (`Zona activa: <zona>`) con enlaces `"Cambiar zona"` (abre `AreaSelectorDialog`) y `"Quitar zona"`.
  - Con la ubicación activa, las tarjetas muestran la distancia aunque la pregunta no filtre por cercanía.
  - Si la pregunta pide cercanía sin zona activa y el catálogo tiene al menos 2 zonas, el servidor repregunta con la dimensión `place` (#333); si no hay repregunta posible, responde `"Necesito tu ubicación para buscar cerca tuyo"` (`reason: 'location_required'`) y ofrece `"Elegir zona"` para abrir `AreaSelectorDialog` del navbar (en móvil cierra temporalmente la hoja del asistente para evitar doble modal y la reabre al cerrar el selector).
- **Compositor:** etiqueta "Tu pregunta" con el contador `n/500`, el campo y un botón de ícono (flecha, `aria-label` "Preguntar"). Debajo, en `caption`, "Hasta 20 consultas por día" y el aviso de Groq. Desde 5 restantes se suma "Te quedan N consultas hoy".
- **Sugerencias ([#286](https://github.com/zgfnicolas/cartio/issues/286)):** en el estado vacío, un catálogo de 12 preguntas de ejemplo (platos, dieta, presupuesto, horario, puntaje, servicios, medios de pago, reseñas y preguntas abiertas) mostradas de a 3, que rotan cada 8 s (pausando en hover/foco y sin rotación automática con `prefers-reduced-motion`) junto al botón `"Otras ideas"`, que avanza el grupo, lo anuncia a lectores de pantalla y detiene la rotación automática. En la abstención quedan 3 sugerencias fijas.
- **Visitante:** el panel explica el asistente y ofrece "Ingresar" y "Crear cuenta". Solo el ingreso vuelve a `/asistente`, que abre el panel sobre la portada: el registro no inicia sesión (la sesión se inicia al crear la contraseña desde el enlace del mail, #434), así que "Crear cuenta" no tiene a dónde volver.
- **`/asistente`:** ya no es una pantalla. Abre el panel y cambia la URL por `/`.

**Estados sin diseño, resueltos en #102, #279 y #332:** conversación vacía, progreso con fases reales del SSE (sin texto token por token) y, mientras busca, la herramienta que usa el servidor (#264, #332: "Buscando platos en los menús…", "Buscando comercios…", "Leyendo reseñas de clientes…", "Revisando la ficha del comercio…", "Revisando la carta del comercio…", "Comparando comercios…", "Buscando recompensas activas…", "Ubicando la zona pedida…", "Consultando el catálogo de Cartio…"); las tarjetas de la respuesta entran de a una, sin animación si el sistema pide menos movimiento, cancelación, errores previos o terminales con reintento manual, visitante invitado a ingresar (#269), rol no permitido y email sin verificar. No se persisten preguntas ni coordenadas: al enviar viaja la pregunta actual, las últimas 3 vueltas de la pestaña (#278, solo en memoria) y, si el cliente activó su ubicación, las coordenadas redondeadas a 100 m (#279, sin guardarse ni loguearse).

### HU-12 — Escanear el QR del cliente (empleado)

> **Estado actual en la web (`#423`):** ver fila 66 de *Diferencias con lo implementado*. Sin banda negra permanente ni botón `"Salir"` cuando `TopNav` está visible; solo muestra una barra compacta `bg-ink` (`"Modo caja · Entrega de canje en curso"`) durante `deliveryPending` (`RN-07`). `/caja` usa tarjetas en 2 columnas (`MerchantLogo`, rol, badge `Activo` `RN-24` y `"Abrir caja"`); `/caja/[merchantId]` usa cabecera operativa `paper` (`"Cambiar de comercio"` e `"Ir al panel"` para dueños) y 3 tarjetas táctiles (`"Cobrar con sello"` en `orange`; `"Escanear QR del cliente"` y `"Entregar canje con código"` en `paper`).

- **Tableros:** `06-caja-mobile`, `06d-qr-cliente-mobile`, `06c-sello-sumado-mobile`, `06-error-ya-sumo-mobile`, `06-error-miembro-mobile`; QR vencido en `06-caja-errores-mobile`.
- **Reglas:** RN-02, RN-03, RN-08 (los miembros no suman donde trabajan).
- **Ticket:** [#85](https://github.com/zgfnicolas/cartio/issues/85) (11.1).

Todas las pantallas del Modo caja llevan el [encabezado del Modo caja](#encabezados-de-celular). Los botones miden al menos 48 px.

**`06-caja-mobile` — Inicio del Modo caja.**
1. `h1` "¿Qué querés hacer?" y "Cada acción queda registrada a tu nombre." en `caption`.
2. Banner `paper` con ícono de info: "Hoy: **23** sellos sumados · **2** canjes entregados".
3. Al pie, apiladas y grandes: Primario "Cobrar con sello" (ícono de QR, HU-13), Secundario "Escanear QR del cliente" (ícono de escanear) y Secundario "Entregar canje con código" (ícono de regalo, HU-14).

**`06d-qr-cliente-mobile` — Confirmar la visita.**
1. Visor de la cámara (`ink`) con el marco del QR en `lime`: el QR ya se leyó.
2. "✓ QR leído" en `label` `success`.
3. Tarjeta `paper` con `shadow-md`: avatar con la inicial, el nombre del cliente en `h2` y "Lleva 5 de 8 sellos acá".
4. "Confirmá solo si Ana pagó en esta visita." en `caption`.
5. Al pie: Primario "Confirmar visita" y Secundario "Cancelar".

**`06c-sello-sumado-mobile` — Sello sumado.** Pantalla de resultado de éxito con círculo `lime` y tilde: `h1` "Sello sumado a Ana", "Ya tiene **6 de 8** sellos en este comercio.", "Mié 3/12 · 10:42 · registrado por Bruno" en `caption` y el Primario "Listo, siguiente cliente".

En caja están disponibles **Escanear QR del cliente** (#85) y **Entregar canje con código** (#87). Al leer el QR, se cierra la cámara y el visor marca la lectura sin guardar una imagen. El resultado muestra el día de negocio de la visita y el nombre del operador. Las respuestas actuales de la API no incluyen la hora de la visita, el progreso del cartón ni los totales del día.
En el #85 está disponible **Escanear QR del cliente** y en el #86 se suma **Cobrar con sello** como botón Primario (el escaneo del cliente pasa a Secundario); la entrega de canjes queda para #87. Al leer el QR del cliente, se cierra la cámara y el visor marca la lectura sin guardar una imagen. En `06c-sello-sumado-mobile`, el flujo del QR del cliente (`06d`) muestra el día de negocio de la visita y el nombre del operador, mientras que el del QR del comercio (`06b`) muestra el nombre de pila del cliente y el operador (sin fecha de negocio). Las respuestas actuales de la API no incluyen la hora de la visita, el progreso del cartón ni los totales del día.

Errores, con la pantalla de resultado y el Secundario "Volver al inicio":

| Tablero | Ícono y antetítulo | Título | Texto |
| --- | --- | --- | --- |
| `06-error-ya-sumo-mobile` (RN-02) | Calendario, "Aviso · un sello por día" | "Este cliente ya sumó el sello de hoy" | "Ana ya tiene su sello del 3/12 en este comercio. Mañana puede sumar otro." |
| `06-error-miembro-mobile` (RN-08) | Persona, "Aviso · no permitido" | "No se puede sumar este sello" | "El QR es de alguien que trabaja en este comercio. Los miembros no suman sellos ni canjean donde trabajan." |
| `06-caja-errores-mobile` (RN-03) | Reloj en `error`, "Error · QR vencido" | "Ese QR ya no sirve" | "Pasó el minuto o ya se usó. Pedile al cliente que abra "Mi QR" de nuevo y escaneá el nuevo." (con Primario "Escanear otra vez" y el enlace "Volver al inicio") |

**Estados sin diseño:** selector de comercio cuando el empleado trabaja en más de uno (#85 lo pide), permiso de cámara, y cliente sin email verificado.

### HU-13 — Mostrar el QR del comercio al cobrar (empleado)

- **Tableros:** `06b-cobrar-mobile`, `06c-sello-sumado-mobile`, `06-caja-errores-mobile`.
- **Reglas:** RN-03, RN-04.
- **Ticket:** [#86](https://github.com/zgfnicolas/cartio/issues/86) (11.2).

**`06b-cobrar-mobile` — Cobrar con sello.** `h1` "Que el cliente escanee este QR", "Desde su app Cartio, estando en el comercio.", el QR grande con `aria-label` "QR del comercio, de un solo uso", "Se renueva en **0:24** · sirve para un solo sello", "Esperando el escaneo…" con un indicador giratorio y, al pie, el Secundario "Cancelar". Cuando el cliente escanea, pasa a `06c-sello-sumado-mobile`.

**Estados sin diseño (resueltos en [#86](https://github.com/zgfnicolas/cartio/issues/86)):** QR del comercio ya usado del lado de la caja (la caja ve el resultado, no un error de QR). Carga inicial con esqueleto accesible; sin conexión al emitir con banner de error; error de emisión con tarjeta de alerta y `"Reintentar"`; vencimiento en el servidor (`expired`) o a los 60 s ocultando el QR hasta pulsar `"Generar QR nuevo"`; aviso durante el polling conservando el QR vigente; y pérdida de acceso (`403`/`404`) con pantalla de resultado y revalidación de membresías.

### HU-14 — Entregar un canje con el código del cliente (empleado)

- **Tableros:** `06e-codigo-canje-mobile`, `06f-canje-encontrado-mobile`, `06-error-canje-invalido-mobile`, `06-error-canje-usado-mobile`.
- **Reglas:** RN-07, RN-09.
- **Ticket:** [#87](https://github.com/zgfnicolas/cartio/issues/87) (11.3).

**`06e-codigo-canje-mobile` — Ingresar el código.**
1. `h1` "Código de canje" y "Pedile al cliente el código de 6 dígitos de su app."
2. Seis casillas de 40 × 48 px en dos grupos de tres, con los dígitos en `mono`; la casilla actual lleva borde `blue` y `shadow-sm`. Es un solo campo accesible ("Código de canje de 6 dígitos").
3. Teclado numérico propio en grilla de 3 columnas: 1 a 9, "Borrar" (`aria-label` "Borrar todo"), 0 y un ícono de borrar (`aria-label` "Borrar un dígito"). Cada tecla es un botón `paper` de 48 px con `shadow-md`.
4. Botón "Buscar canje", deshabilitado hasta tener los 6 dígitos.

**`06f-canje-encontrado-mobile` — Canje encontrado.** El código "482 913" en `mono` arriba; tarjeta con `shadow-lg`: badge `lime` "Canje pendiente", el producto en `h2` ("Café con leche"), "Para **Ana** · 8 sellos" y "Vence en 11:05" en `mono-sm`. Debajo: "Entregá el café y después marcalo. Los 8 sellos se descuentan en ese momento." Al pie: Primario "Marcar como entregado" y Secundario "Volver".

**`06-error-canje-invalido-mobile` — Código inválido o vencido.** Las seis casillas con borde `error` y el banner de error "**Código inválido o vencido.** Revisá los números con el cliente. Si pasaron 15 minutos, tiene que pedir el canje de nuevo." Al pie, Primario "Corregir el código".

**`06-error-canje-usado-mobile` — No se pudo entregar.** Pantalla de resultado con un regalo tachado en `error`, "Error · no se pudo entregar", `h1` "No entregues la recompensa", "A Ana ya no le alcanzan los sellos (venció alguno) o el canje lo entregó otra persona. El canje quedó cerrado." y el Secundario "Volver al inicio".

**Estados sin diseño:** confirmación de entrega exitosa (después de "Marcar como entregado").

La lista de pendientes es solo de consulta y muestra hasta 50 resultados, sin códigos ni acciones de entrega. El código se mantiene en memoria durante el flujo. Una entrega de resultado incierto se puede reintentar con la misma clave de idempotencia.

### HU-15 — Cargar y editar mi menú (dueño)

- **Tableros:** `07-menu-editor-mobile`, `07b-producto-form-mobile`, `07c-producto-guardado-mobile`, `07-menu-editor-desktop`.
- **Reglas:** RN-26 (un producto archivado desactiva su recompensa). Que un producto con reseñas o recompensas se archive en lugar de borrarse lo dice el tablero de escritorio.
- **Ticket:** [#89](https://github.com/zgfnicolas/cartio/issues/89) (11.5).

**`07-menu-editor-mobile` — Lista.** Encabezado del panel. `h1` "Menú" con el enlace "Ordenar" a la derecha; Primario a todo el ancho "+ Agregar producto"; secciones por categoría ("Cafetería · 4") con filas `paper` que tienen la foto chica, el nombre, el precio en `mono-sm` y dos botones "↑" y "↓" (32 px en el tablero; la web usa 44, RNF-05) (`aria-label` "Subir <producto>" / "Bajar <producto>"). Un producto agotado va en fondo `sunken`, tachado y con el badge "Agotado". Barra inferior del panel con "Menú" activa.

**`07b-producto-form-mobile` — Formulario con errores.** Encabezado "Cancelar · Nuevo producto". Banner "Revisá 2 campos antes de guardar."; campos "Nombre", "Descripción (opcional)", "Precio" y "Categoría" (selector), con errores "Escribí el nombre del producto." e "Ingresá el precio, por ejemplo 4200."; la foto (cuadro "Sin foto" punteado, Secundario "Subir foto" y "JPG, PNG o WebP, hasta 2 MB"); interruptor "Disponible" con "Apagado = "Agotado"" (encendido en `blue`); Primario fijo al pie "Guardar producto".

**`07c-producto-guardado-mobile` — Producto guardado.** Banner de éxito "Guardaste "Cold brew de naranja". Ya se ve en el menú público."; la categoría con el producto nuevo resaltado (borde `success`) y el badge `lime` "Nuevo"; el enlace "Ver menú público".

**`07-menu-editor-desktop` — Editor de menú.** Panel lateral con "Menú" activo. Contenido en dos columnas:
1. **Izquierda:** `h1` "Menú" y "4 categorías · 14 productos. Los cambios se ven al instante en el menú público."; arriba a la derecha, Secundario "Nueva categoría" y Primario "+ Agregar producto". Cada categoría con su nombre en `h2`, la cantidad y el enlace "Renombrar". Filas con manija "⋮⋮" para arrastrar, foto, nombre, precio y las flechas. La fila en edición lleva borde `blue` ("Nuevo producto · Editando · sin guardar"). Categorías plegadas ("Salado · Bebidas frías" con "Mostrar") y "Ver 3 productos más". Al pie: "Arrastrá desde ⋮⋮ o usá las flechas para ordenar. Un producto con reseñas o recompensas no se borra: se archiva."
2. **Derecha:** el formulario "Nuevo producto" en una tarjeta con `shadow-lg` y "✕" (`aria-label` "Cerrar formulario"): los campos de `07b`, más los errores "Usá solo números, por ejemplo 4200." y "La foto pesa 3,4 MB. Elegí una de 2 MB o menos.", las "Etiquetas" (Sin TACC, Vegano, Vegetariano, Picante, Sin lactosa) como chips con casilla, el interruptor "Disponible" ("Si lo apagás, se ve tachado como "Agotado".") y "Cancelar" con "Guardar producto".

**Estados sin diseño:** menú vacío (primera vez), crear y renombrar categoría, confirmar el archivado de un producto, y editar un producto existente (se asume el mismo formulario).

### HU-16 — Configurar recompensas y vencimiento de sellos (dueño)

- **Tableros:** `08-programa-mobile`, `08-programa-desktop`.
- **Reglas:** RN-26 (la recompensa es un producto del menú, de 1 a 50 sellos), RN-06 (vencimiento entre 30 y 365 días).
- **Ticket:** [#89](https://github.com/zgfnicolas/cartio/issues/89) (11.5).

**`08-programa-desktop` — Programa de sellos.** Panel lateral con "Programa de sellos" activo. `h1` "Programa de sellos" y "Un sello por visita, sin importar lo que se gastó. Cada recompensa es un producto de tu menú."
1. **Recompensas:** `h2` con el Secundario "Nueva recompensa". Filas con el nombre, el costo en `mono` ("10 sellos") y un badge "Activa" o "Desactivada" (la desactivada en `sunken`). La que se edita lleva borde `blue` y "Editando".
2. **Editar recompensa** (tarjeta con `shadow-lg`): "Producto que se regala (cantidad 1)" como chips con los productos del menú; "Nombre de la recompensa" ("Entre 2 y 80 caracteres. Es lo que ve el cliente en su cartón."); "Sellos para completar el cartón" con botones "−" y "+" (`aria-label` "Un sello menos" / "Un sello más"), el número en `mono` grande y "Entre 1 y 50", y "Si cambiás el costo, vale para los canjes que se pidan desde ahora."; interruptor "Recompensa activa" con su ayuda; "Cancelar" y "Guardar recompensa".
3. **Vencimiento de los sellos:** "Vencen a los [180] días" y "Entre 30 y 365. El cambio vale para los sellos nuevos; los que ya se dieron conservan su vencimiento."
4. **Vista previa** (columna derecha): "Vista previa: así lo ve el cliente", el cartón del comercio con "Tu cartón 3/<costo>" y "Te faltan <n> para <recompensa>.", que cambia con "+" y "−". Si la recompensa está desactivada: "Desactivada: el cliente no la ve ni la puede pedir. Los canjes que ya están pendientes se mantienen." Al pie: "Ejemplo con un cliente que tiene 3 sellos. Tocá + y − para ver cómo cambia la grilla."

**`08-programa-mobile` — Editar recompensa.** Encabezado "Cancelar · Recompensa"; "Producto que se regala" (selector); el contador de sellos con "−" y "+"; el interruptor "Recompensa activa" ("Los clientes la ven y la canjean."); la vista previa del cartón; Primario "Guardar recompensa"; separado por una línea, "Los sellos vencen a los [180] días" con "Entre 30 y 365. Vale para los sellos nuevos."; barra inferior del panel con "Sellos" activa.

**Estados sin diseño:** comercio sin recompensas y lista de recompensas en el celular.

### HU-17 — Agregar y quitar empleados (dueño)

- **Tableros:** `14b-panel-empleados-desktop`.
- **Reglas:** RN-21 (empleados con cuenta verificada, sin invitaciones), RN-27 (el admin no puede ser empleado).
- **Ticket:** [#90](https://github.com/zgfnicolas/cartio/issues/90) (11.6).

**`14b-panel-empleados-desktop`.** `h1` "Empleados" y "Los empleados usan el Modo caja para sumar sellos y entregar recompensas. No responden reseñas ni editan el comercio."
1. Tarjeta "Agregar empleado": "La persona tiene que tener una cuenta de Cartio con el email verificado. No mandamos invitaciones.", campo "Email" y Primario "Agregar" en fila. Error: "No hay una cuenta verificada con ese email". Debajo: "Podés hacer hasta 20 búsquedas por hora. Te quedan 17."
2. Banner de éxito: "**Agregaste a Lucas Fernández como empleado** Ya puede abrir el Modo caja de Cafetería Andén."
3. Tabla con encabezado `sunken`: Nombre, Email, Desde (fecha en `mono`) y el botón "Quitar" (texto `error`).
4. Diálogo: "¿Quitar a Tomás Ruiz?", "Pierde el acceso al Modo caja en su próximo pedido. Los sellos que sumó siguen valiendo.", "Cancelar" y "Quitar empleado" (Destructivo).

**Estados sin diseño, resueltos en [#90](https://github.com/zgfnicolas/cartio/issues/90):** sin empleados, "Todavía no agregaste empleados."; en el celular, cada fila de la tabla se apila; un email mal escrito dice "Ingresá un email válido" y no gasta una búsqueda; una cuenta que ya es miembro, "Esta cuenta ya es miembro del comercio" debajo del campo. Las búsquedas que quedan salen de la API.

### HU-18 — Responder reseñas (dueño)

- **Tableros:** `14c-panel-resenas-desktop`.
- **Reglas:** RN-18 (una respuesta por reseña, de hasta 1000 caracteres, solo el dueño).
- **Ticket:** [#91](https://github.com/zgfnicolas/cartio/issues/91) (11.7).

**`14c-panel-resenas-desktop`.** `h1` "Reseñas", "Una respuesta por reseña, de hasta 1000 caracteres. Solo el dueño responde." y, arriba a la derecha, chips "Sin responder · 4" (elegido) y "Todas · 38".
1. **Reseña sin responder:** tarjeta con autor, "Visita verificada", "hace 1 semana · merienda", estrellas, productos y texto. Debajo, "Tu respuesta" con área de texto, "Se ve debajo de la reseña, con el nombre del comercio." y el contador "104 / 1000"; el enlace "Denunciar reseña" a la izquierda; "Cancelar" y "Publicar respuesta" a la derecha.
2. **Reseña respondida:** la respuesta en caja `sunken` con borde izquierdo `ink`, "Tu respuesta · hace 1 día" y los enlaces "Editar" (`blue`) y "Borrar" (`error`).
3. Error: banner "**La respuesta supera los 1000 caracteres** Acortala antes de publicarla."

**Estados implementados en #91:** listado en una columna en el celular, avisos distintos para comercio sin reseñas y filtro sin resultados, y diálogo de confirmación al borrar. Los filtros muestran los totales del servidor. El botón «Responder» abre y enfoca el editor. Si ya se publicó una respuesta desde otra sesión, el panel conserva el borrador y abre «Todas» para revisar la respuesta existente.

### HU-19 — Ver métricas de visitas, canjes y puntuación (dueño)

- **Tableros:** `14d-panel-metricas-desktop`.
- **Reglas:** RN-14 (Puntuación), RN-25 (no cuenta las visitas anuladas).
- **Ticket:** [#91](https://github.com/zgfnicolas/cartio/issues/91) (11.7).

**`14d-panel-metricas-desktop` (parte de métricas).** `h1` "Métricas y visitas" y "Últimos 30 días · sin contar visitas anuladas."
1. Cuatro tarjetas en fila, con el título en `caption`, el número en `mono` de 28 px y una bajada: "Visitas 438 · Promedio de 14,6 por día", "Canjes entregados 31 · Recompensas que se llevaron", "Puntuación de 30 días 4,5 · 12 reseñas publicadas en el período" y "Puntuación acumulada 4,6 · 38 reseñas en total".
2. "Visitas por día" con el rango "8/11 a 7/12": barras `ink` por día y la de hoy en `orange`, con las fechas de los extremos y "Hoy".

**Estados implementados en #91:** el detalle diario se presenta en una tabla desplegable accesible. Cero visitas se muestra como 0, el promedio del período sin reseñas como «Sin reseñas» y la Puntuación acumulada de menos de 3 reseñas como «Nuevo».

**Ampliación analítica (sin tablero aparte, diferencia respecto a `14d-panel-metricas-desktop`):** `/panel/[merchantId]/metricas` incorpora un tablero con 6 pestañas (`Resumen y OKRs`, `Horarios y caja`, `Clientes`, `Fidelización`, `Menú y diagnóstico` y `Visitas recientes`), barra de filtros en URL (8 presets, rango personalizado hasta 366 días, comparación, agrupación y 9 filtros avanzados), metas OKR editables, botón «Actualizar», clientes estrictamente anonimizados (`Cliente #1`, …) y exportación de informes (`.xlsx` de 6 hojas, CSV/JSON por sección, JSON completo y vista imprimible PDF de las 5 secciones con todos sus gráficos SVG).

### HU-20 — Dar de alta un comercio y su dueño (administrador)

- **Tableros:** `15b-admin-alta-desktop`; el éxito se ve en `15a-admin-comercios-desktop`.
- **Reglas:** RN-20 (alta por el administrador, programa de 180 días, dueño sin cuenta recibe un enlace de 24 h), RN-27.
- **Ticket:** [#92](https://github.com/zgfnicolas/cartio/issues/92) (11.8). Selector de ubicación: [#98](https://github.com/zgfnicolas/cartio/issues/98) (12.5, componente reutilizable `LocationPicker` listo para integrar).

**`15b-admin-alta-desktop`.** Panel lateral del administrador con "Nuevo comercio" activo. `h1` "Nuevo comercio" y "Queda publicado al guardar, con su programa de sellos de 180 días de vencimiento. Cada sucursal es un comercio aparte."
1. Resumen de errores "Revisá 2 datos" con enlaces.
2. **Columna izquierda:** "Nombre \*"; "Tipo \*" y "Rango de precio \*" (selectores, en fila); "Dirección \*"; "Ubicación en el mapa \*" con un mapa y el marcador `orange` ("Ubicamos la dirección; arrastrá el marcador para ajustarlo."); "Email del dueño \*" con el error "Ese email es de un administrador. Un administrador no puede ser dueño de un comercio." y "Si no tiene cuenta, la creamos y le mandamos un enlace para definir su contraseña (vence en 24 h)."
3. **Columna derecha:** tarjeta "Horarios \*" con un día por fila y "+ Franja" en `blue`; con error, la tarjeta lleva borde `error` y "Cargá al menos un horario". Al pie: "El dueño puede completar el resto del perfil después: descripción, fotos, teléfonos, servicios y medios de pago."
4. "Cancelar" y "Crear y publicar".

Al crear, vuelve a la lista con el banner "**Creaste Gelato Fiore** Quedó publicado con su programa de sellos (vencimiento de 180 días). Le mandamos a bruno.c@correo.com un enlace para definir su contraseña, que vence en 24 h."

**Implementación #92:** el plan aprobado utiliza campos de latitud y longitud. La API no confirma la entrega del correo, por eso la pantalla no la afirma. El alta muestra los errores con enlaces a los campos y, al crear, vuelve al listado con la confirmación y el vencimiento informado por la API.

### HU-21 — Revisar las reseñas denunciadas (administrador)

- **Tableros:** `15c-admin-denuncias-desktop`.
- **Reglas:** RN-16 (denuncias y moderación), RN-25 (denuncia automática al anular una visita).
- **Ticket:** [#93](https://github.com/zgfnicolas/cartio/issues/93) (11.9).

> **Estado actual en la web (`#417`, `#427`):** ver filas 64 y 67 en la tabla de desviaciones del rediseño editorial. Suma `WorkspaceSidebar` colapsable sin cabecera repetida (toggle ghost alineado con `Administración`) y franja superior de 2 KPIs reales (`Denuncias abiertas`, `Reseñas ocultas`) con `Badge` neutros para `Borrada` y `Visita anulada`.

**`15c-admin-denuncias-desktop`.** `h1` "Denuncias", "Al aceptar o rechazar se resuelven todas las denuncias abiertas de esa reseña. No se mandan mails." y chips "Abiertas · 3" (elegido) y "Reseñas ocultas · 5".
1. **Denuncia de usuarios:** tarjeta con "Reseña de Martín G. en Cafetería Andén — Centro · ★ 3 · hace 1 semana", el badge "2 denuncias", el texto de la reseña con borde izquierdo y una caja `sunken` "Motivos" con cada motivo y su autor (el dueño se marca "(dueño)"). Acciones: "Rechazar" (Secundario) y "Aceptar y ocultar" (Destructivo).
2. **Denuncia automática por visita anulada:** badge `blue-soft` "Automática por visita anulada", la caja "Motivo de la anulación" con el motivo del dueño y "La reseña sigue publicada hasta que decidas. Si la ocultás, no se puede restaurar porque su visita está anulada." Acciones: "Rechazar: dejarla publicada" y "Aceptar y ocultar".
3. **Reseñas ocultas:** tabla con Reseña, Comercio y "Ocultada" ("hace 3 semanas · por denuncia") y el botón "Restaurar". Si no se puede, el botón va deshabilitado (borde punteado) con "No se puede: la visita está anulada".
4. Al pie: "También podés ocultar cualquier reseña publicada desde su comercio, sin que haya una denuncia."

**Estados sin diseño:** sin denuncias abiertas, confirmación de ocultar y la acción de ocultar desde el comercio.

### HU-22 — Marcar comercios como favoritos

- **Tableros:** `11a-favoritos-mobile`, `11b-favoritos-vacio-mobile`; el corazón en `09a-listado-mobile`, `09d-ficha-mobile` y `09-descubrir-desktop`.
- **Reglas:** RN-24 (comercio desactivado), RN-27 (el admin no usa favoritos).
- **Ticket:** [#78](https://github.com/zgfnicolas/cartio/issues/78) (9.4) y [#198](https://github.com/zgfnicolas/cartio/issues/198) (9.12).

**`11a-favoritos-mobile` — Favoritos.** Encabezado "← Favoritos" y barra inferior con "Perfil" activa. "3 comercios guardados" en `caption`. Tarjetas con logo de iniciales, nombre, "Cafetería · San Juan 1240", "★ 4,6 · **Abierto**" (o "Cerrado · abre 14:00") y el corazón relleno `orange` a la derecha (`aria-label` "Quitar de favoritos"). Un comercio **desactivado** se ve atenuado, sin sombra: "Este comercio está desactivado: no aparece en búsquedas." y el enlace "Quitar".

**`11b-favoritos-vacio-mobile` — Vacío.** Estado vacío centrado, sin tarjeta: círculo punteado con un corazón, `h2` "Todavía no guardaste comercios", "Tocá el corazón en un comercio para tenerlo a mano acá." y el Primario "Explorar comercios".

**El corazón:** de trazo `ink` sin marcar y relleno `orange` marcado, en la tarjeta del listado. En la ficha es el Secundario "Favorito" con el corazón.

### HU-23 — Recuperar mi contraseña

- **Tableros:** `12a-recuperar-mobile`, `12b-recuperar-enviado-mobile`, `12c-nueva-contrasena-mobile`.
- **Reglas:** RN-22 (el enlace de recuperación vence a 1 h); sin enumeración de cuentas.
- **Ticket:** [#73](https://github.com/zgfnicolas/cartio/issues/73) (8.5).

> **Estado actual en la web (`#423`):** ver fila 66 de *Diferencias con lo implementado*. `/recuperar-contrasena` usa `<AuthShell liveShowcase>` (vitrina `CategoryLeadersShowcase` a la izquierda) y quita los enlaces redundantes `"Volver a ingresar"` debajo del formulario y en `"Revisá tu correo"` (se mantiene `"←"` / `"Volver al ingreso"` en `ScreenHeader`).

**`12a-recuperar-mobile` — Pedir el enlace.** Encabezado "← Recuperar contraseña" (`aria-label` "Volver al ingreso"). "Escribí el email de tu cuenta. Si existe, te mandamos un enlace para elegir una contraseña nueva.", campo "Email", Primario "Mandar enlace" y el enlace "Volver a ingresar". Al pie, banner `blue-soft`: "Podés pedir el enlace hasta 3 veces por hora."

**`12b-recuperar-enviado-mobile` — Enlace enviado.** Encabezado "← Revisá tu correo". Banner de éxito: "**Si el email tiene una cuenta, te mandamos un enlace.** Mostramos este mismo mensaje exista o no la cuenta, para proteger tus datos." Caja `paper`: "El enlace vence en **1 h** y sirve una sola vez. ¿No llegó? Revisá spam o promociones." Secundario "Mandar de nuevo" y el enlace "Volver a ingresar".

**`12c-nueva-contrasena-mobile` — Contraseña nueva.** Encabezado "Contraseña nueva", sin flecha. "Cuenta: sofia.r@correo.com"; campos "Contraseña nueva" (con el error "Usá al menos 10 caracteres.") y "Repetila"; caja `sunken` "Al guardarla se cierran todas tus sesiones abiertas, en todos los dispositivos."; Primario "Guardar y entrar". Si el enlace no sirve: banner de error "**Este enlace venció o ya se usó** Pedí uno nuevo; dura 1 h." con el enlace "Pedir otro enlace".

**Estados sin diseño:** las contraseñas no coinciden.

### HU-24 — Darme de baja

- **Tableros:** `12d-perfil-mobile`, `12e-baja-mobile`, `12f-baja-duenio-mobile`.
- **Reglas:** RN-23 (baja del usuario).
- **Ticket:** [#74](https://github.com/zgfnicolas/cartio/issues/74) (8.6).

> **Estado actual en la web (`#417`, `#423`):** ver filas 64 y 66 en la tabla de desviaciones del rediseño editorial. `/perfil`, `/perfil/sesiones`, `/perfil/resenas` y `/perfil/baja` comparten `ProfileWorkspaceShell` (`WorkspaceSidebar` colapsable en escritorio sin cabecera duplicada de avatar/nombre/rol, y diálogo `"Menú"` en celular); en `/perfil`, la derecha muestra `PageHeader`, franja de resumen (`Email`, `Tipo de cuenta`, `Seguridad`), grilla 2 columnas (`Foto` + `Tus datos`) y `Memoria del asistente` (solo cliente, `RN-43`).

**`12d-perfil-mobile` — Perfil.** Encabezado "Perfil" y barra inferior con "Perfil" activa.
1. Tarjeta con avatar de iniciales (círculo de 48 px), nombre en `h3`, email y el badge `success` "✓ Email verificado".
2. Campo "Nombre" y debajo "El email no se puede cambiar."
3. Lista agrupada en una tarjeta, con filas separadas por `line-muted` y "›" a la derecha: "Mi QR", "Favoritos" y "Mis reseñas".
4. Secundario "Cerrar sesión" a todo el ancho.
5. Enlace centrado "Darme de baja" en `error`.

**`12e-baja-mobile` — Darme de baja.** Encabezado "← Darme de baja".
1. Banner de error: "**La baja es irreversible** No vas a poder recuperar tu cuenta."
2. Caja `paper` "Qué pasa al darte de baja" con viñetas: "Se cierran todas tus sesiones.", "Tu nombre y tu email se reemplazan por datos anónimos.", "Perdés tus sellos: **14 en 3 cartones**.", "Se cancelan tus canjes pendientes." y "Se borran tus favoritos y tus consultas al asistente."
3. Grupo de opciones "Tus 4 reseñas": "Conservarlas" ("Siguen publicadas, firmadas como "Usuario dado de baja". Revisá que el texto no tenga datos tuyos.") y "Borrarlas" ("Se borran junto con sus fotos.").
4. "Confirmá con tu contraseña".
5. Destructivo a todo el ancho "Darme de baja" y el enlace "Cancelar".

**`12f-baja-duenio-mobile` — Baja bloqueada para un dueño.** Banner de error "**Pedile al administrador que transfiera tu comercio antes de darte de baja** Sos dueño de **Cafetería Andén — Centro**. Un comercio no puede quedar sin dueño."; caja `paper` "Cuando el administrador transfiera el comercio a otra cuenta, vas a poder darte de baja desde acá."; el botón "Darme de baja" deshabilitado (borde punteado) y el Secundario "Volver al perfil".

**Estados sin diseño:** cambio de foto de perfil, contraseña incorrecta en la baja y pantalla posterior a la baja.

### HU-25 — Anular una visita mal cargada (dueño)

- **Tableros:** `14d-panel-metricas-desktop` (parte de visitas); la denuncia automática que genera se ve en `15c-admin-denuncias-desktop`.
- **Reglas:** RN-25 (dentro de 24 h, con motivo; no se anula si el sello ya se usó; la visita sigue ocupando el día), RN-16 (si la visita tiene reseña, la reseña queda denunciada).
- **Ticket:** [#90](https://github.com/zgfnicolas/cartio/issues/90) (11.6).

**`14d-panel-metricas-desktop` (parte de visitas).** `h2` "Visitas de las últimas 24 h" y "Podés anular una visita dentro de las 24 h, con un motivo." Tabla con Hora (en `mono`), Cliente, Método ("QR del comercio" o "QR del cliente · Carla I.", con el empleado), Estado y la acción:
- "Con reseña" o "Sello en el cartón", con el botón "Anular".
- Badge `lime` "Sello canjeado", sin botón, con "No se puede anular: el sello ya se usó en un canje".
- Badge `error` "Anulada", con "Motivo: sumó dos veces por error".

Diálogo "Anular la visita de Sofía R. de las 09:41":
1. Si la visita tiene reseña, caja `sunken`: "**Esta visita ya tiene una reseña** La reseña no se oculta: queda denunciada a tu nombre, con este motivo, para que la revise el administrador."
2. "El sello sale de su cartón. La visita queda en el historial y sigue ocupando el día: no se puede volver a sumar hoy."
3. "Motivo" (área de texto).
4. "Cancelar" y "Anular visita" (Destructivo).

**Estados sin diseño, resueltos en [#90](https://github.com/zgfnicolas/cartio/issues/90):** sin visitas, "No hubo visitas en las últimas 24 h."; en el celular, filas apiladas; con más de 50 visitas, "Ver más"; una visita del día anterior dice "Ayer 09:41" en la tabla y "de ayer a las" en el diálogo, que cambia "no se puede volver a sumar hoy" por "por ese día" (el tablero no contempla ese caso); los rechazos de la API (ventana vencida, sello ya canjeado) se muestran en el diálogo. Vive en la pestaña `Visitas recientes` (`?tab=visits`) del tablero de `/panel/[merchantId]/metricas`.

### HU-26 — Desactivar o reactivar un comercio y transferir su dueño (administrador)

- **Tableros:** `15a-admin-comercios-desktop`, `15d-admin-dialogos-desktop`.
- **Reglas:** RN-24 (comercio desactivado), RN-27 (el nuevo dueño no puede ser administrador).
- **Ticket:** [#92](https://github.com/zgfnicolas/cartio/issues/92) (11.8).

> **Estado actual en la web (`#417`, `#427`):** ver filas 64 y 67 en la tabla de desviaciones del rediseño editorial. Suma `WorkspaceSidebar` colapsable sin cabecera repetida (toggle ghost alineado con `Administración`), franja superior de 3 KPIs reales (`Total`, `Activos`, `Desactivados`) y `Badge` de estado de publicación (`default` `bg-lime` para `Activo`, `tag` `bg-sunken` para `Desactivado`, sin punto de horario ni candado).

**`15a-admin-comercios-desktop` — Comercios.** `h1` "Comercios", "Solo el administrador da de alta, desactiva, reactiva y transfiere comercios." y el Primario "Nuevo comercio" arriba a la derecha. Buscador "Buscar por nombre o dirección" y chips "Todos · 24", "Activos · 22" y "Desactivados · 2". Tabla con Comercio (logo de iniciales y nombre), Tipo, Dueño (nombre y email) y Estado (badge "● Activo" en `success` u "○ Desactivado"), con las acciones "Transferir" y "Desactivar" (texto `error`) o "Reactivar". Las filas desactivadas van en `sunken`.

**`15d-admin-dialogos-desktop` — Confirmaciones.**
- **Desactivar:** "¿Desactivar Cafetería Andén — Centro?" con la lista "Mientras esté desactivado: No aparece en el listado, el mapa, la ficha ni el asistente. Sus clientes ven su cartón, pero no pueden sumar sellos ni canjear. Se cancelan sus **3 canjes pendientes**. El dueño y los empleados no entran al panel ni al Modo caja. Las visitas de los últimos 7 días no se pueden reseñar." y una caja `sunken` "Al reactivarlo, los canjes cancelados no vuelven y los sellos siguen venciendo mientras tanto." Acciones: "Cancelar" y "Desactivar" (Destructivo).
- **Transferir:** "Transferir Horno Norte", "Dueño actual: **Rosa V.** · rosa.v@correo.com", campo "Email del nuevo dueño" con el error "El nuevo dueño no puede ser un administrador.", "Rosa V. deja de ser dueña al confirmar. Cada comercio tiene un solo dueño." y "Cancelar" con "Transferir" (Primario). Después: banner de éxito "**Transferiste Horno Norte a Julián T.** Rosa V. ya puede darse de baja si quiere."

**Estados sin diseño:** confirmación de reactivar y búsqueda sin resultados.

### HU-27 — Cargar el perfil, las imágenes y los horarios (dueño)

> **Estado actual en la web (`#419`, `#427`):** ver filas 65 y 67 de *Diferencias con lo implementado*. `OwnerPanelShell` usa `WorkspaceSidebar` colapsable sin cabecera repetida (toggle ghost junto a `Gestión`) y muestra el contexto `Comercio activo` (`MerchantLogo`, nombre y estado `RN-41`) al inicio de `<main>`; `OwnerProfileScreen` agrega arriba del formulario `"Pulso rápido de los últimos 30 días"` (`useMerchantMetrics` con degradación segura ante error o carga); `OwnerMerchantPicker` suma `MerchantLogo`, `Badge` `"Activo"` (`RN-24`) y acceso directo a `"Modo caja"`.

- **Tableros:** `14a-panel-perfil-desktop`.
- **Reglas:** RN-41 (horarios: una franja puede pasar la medianoche; 24 h se carga 00:00 a 00:00).
- **Ticket:** [#88](https://github.com/zgfnicolas/cartio/issues/88) (11.4). Ubicación en el mapa: [#98](https://github.com/zgfnicolas/cartio/issues/98) (12.5, componente reutilizable `LocationPicker` listo para integrar).

**`14a-panel-perfil-desktop`.** Panel lateral con "Perfil y horarios" activo. `h1` "Perfil y horarios", "Lo que ven tus clientes en la ficha del comercio." y, arriba a la derecha, Secundario "Ver ficha" y Primario "Guardar cambios".
1. **Columna izquierda:** "Logo" (cuadrado con iniciales) y "Portada" (con el Secundario "Cambiar"), con "JPG, PNG o WebP de hasta 2 MB."; "Descripción"; "Dirección" y "Rango de precio" en fila; "Ubicación" con un mapa y el marcador `orange` ("Arrastrá el marcador hasta la puerta del comercio."); "Teléfono" e "Instagram" en fila; "Servicios" (Para llevar, Delivery, Wi-Fi, Mesas afuera, Accesible, Estacionamiento) y "Medios de pago" (Efectivo, Débito, Crédito, Transferencia o QR) como chips con casilla.
2. **Columna derecha:** tarjeta "Horarios" con "Una franja puede pasar la medianoche". Un día por fila, con franjas "[07:30] a [13:00]" y un "✕" (`aria-label` "Quitar franja"). Casos dibujados: dos franjas en un día; franja superpuesta con borde `error` y "Esta franja se superpone con 07:30 a 21:00."; franja que pasa la medianoche con el badge `blue-soft` "hasta el sábado 02:00"; "00:00 a 00:00" con el badge "Abierto 24 h"; día sin franjas con "Cerrado" y "+ Franja". Al pie: "Para abrir las 24 h, cargá 00:00 a 00:00. Feriados y cierres temporales no están en esta versión."

**Estados sin diseño:** guardado exitoso, error al subir una imagen y versión de celular del panel de perfil.

### HU-30 — Ver y cerrar mis sesiones

- **Tableros:** ninguno; el artefacto no dibuja esta pantalla.
- **Ticket:** [#382](https://github.com/zgfnicolas/cartio/issues/382).

**Acceso.** En `/perfil`, para todos los roles, la fila "Sesiones" arriba de "Cerrar sesión".

**`/perfil/seguridad`.** "← Contraseña", y el formulario "Contraseña actual", "Contraseña nueva" (10 caracteres o más), "Repetí la contraseña nueva", la casilla "Cerrar sesión en los otros dispositivos" (marcada) y el botón "Guardar contraseña". Un error de la actual o de "es igual a la actual" va en su campo; el resto, arriba. Al guardar, el formulario se vacía y un banner de éxito toma el foco: "Cambiaste tu contraseña. Te mandamos un aviso por mail." Cuentas de demo: banner "Las cuentas de demo no pueden cambiar la contraseña." sin formulario. El destino "Contraseña" va en el grupo Seguridad, antes de "Sesiones", para todos los roles.

**`/perfil/sesiones`.** "← Sesiones" y dos listas de tarjetas: "Activas" y "Cerradas y vencidas". Cada tarjeta lleva el dispositivo ("Chrome en Windows" o "Dispositivo sin identificar"), "Abierta el", "Última actividad" y, si está activa, "Vence el", en hora de Argentina (RN-40). La actual va primera con el badge "Este dispositivo"; las otras, "Cerrada" o "Vencida". Cada activa tiene el Secundario "Cerrar" y, si hay más de una, abajo va "Cerrar las demás". Las dos acciones piden confirmación en un diálogo; cerrar la actual lleva a ingresar. Cuentas de demo: banner informativo "Esta cuenta de demo la comparten varias personas" y solo la propia. Estados: carga (esqueleto) y error con "Reintentar".

## Inconsistencias dentro del artefacto

El artefacto tiene algunas diferencias entre sus propios tableros. Hasta que se corrija el artefacto, se implementa lo que dice la columna "Qué vale".

| Dónde | Qué pasa | Qué vale |
| --- | --- | --- |
| Logo en casi todos los tableros | El logo es un cuadrado `orange` con un ícono y la palabra "Zarpo", y su `aria-label` también dice "Zarpo". Es un resto de otra marca. `09-descubrir-desktop` y `10-asistente-desktop` dicen "Cartio" en texto plano | El logotipo de `design.md`: "cartio" en Bricolage 800, minúscula, en `ink`, con el ícono que define [#186](https://github.com/zgfnicolas/cartio/issues/186). Nombre accesible "Cartio, inicio" |
| `02b-home-vacio-mobile` | La barra inferior tiene cuatro destinos (Inicio, Mis sellos, Mi QR, Perfil) | La barra de cinco del índice: Inicio, Comercios, Asistente, Mis sellos, Perfil |
| `09-descubrir-desktop` y `10-asistente-desktop` | La barra superior marca el destino actual con un subrayado `orange` de 3 px, muestra "Sofía R." en lugar del avatar y no tiene el logo de los demás | La barra de `02-home-desktop`: píldora `blue-soft` con borde y avatar. #186 tomó el subrayado `orange` para la barra superior: hay que elegir uno y corregir el otro |
| Panel lateral | En `07-menu-editor-desktop` y `08-programa-desktop` el destino actual va en `blue-soft`; en `14a` a `15d`, en `orange-soft` | `orange-soft` con borde, como dice #186 |
| `08-programa-desktop` | El tablero muestra variables sin completar (`{{rewardName}}`, `{{cost}}`) porque es interactivo en el lienzo | Los valores de ejemplo de `08-programa-mobile` |
| Algunos títulos de ejemplo | Varios títulos se ven con tipografía serif (el nombre del comercio en el Modo caja, en el panel y en el mapa) porque el tablero pide una fuente sin respaldo | Bricolage Grotesque, como todos los títulos |
| `05e-resena-mobile` | Reseña corta en una sola pantalla | La reseña en 3 pasos (`13a` a `13c`) |

## Diferencias con lo implementado

Comparación entre el artefacto y la web de `develop` al 10/12/2026 (hasta #74, #77 y #78). Cada diferencia queda resuelta o con su issue.

| # | Diferencia | Artefacto | Web hoy | Resolución |
| --- | --- | --- | --- | --- |
| 1 | Color `cream` | `#fff6e9` | `#fff6e9` | Resuelta en [#198](https://github.com/zgfnicolas/cartio/issues/198): la web volvió al color del artefacto |
| 2 | Tarjeta de comercio | Baja, sin portada, con logo de iniciales de 48 px, "tipo · distancia · precio" y, abajo de una línea, Puntuación y sellos | Con portada 16:9, badge de tipo, precio y dirección | Resuelta en [#198](https://github.com/zgfnicolas/cartio/issues/198) (fase 2): tarjeta baja, una columna en el celular y dos o tres desde `sm`. La dirección se queda, debajo de "Tipo · distancia" y del precio (sin los signos `$$` desde #381). El tinte de las iniciales es `orange-soft` o `blue-soft`, sin `lime` (manda la web). Los sellos llegan con [#81](https://github.com/zgfnicolas/cartio/issues/81) |
| 3 | Inicio y Comercios | Pantallas distintas: Inicio (`02-home-mobile`) con Mis cartones y Comercios (`09a-listado-mobile`) con el listado | El listado está en `/comercios` y la raíz `/` es la portada con los destacados (`#446`) | [#186](https://github.com/zgfnicolas/cartio/issues/186) (8.7); [#81](https://github.com/zgfnicolas/cartio/issues/81) (10.3) implementó `/mis-sellos` con cartones e historial y dejó Inicio (`/inicio`) para un ticket propio |
| 4 | Navegación | Barra inferior en el celular, barra superior en escritorio, panel lateral para dueño y admin | `TopNav` global en todas las rutas (salvo `< md` en `/escanear` y `/mi-qr`, y en `/caja` durante `deliveryPending`, `RN-07`), barra inferior en pantallas de cliente y panel lateral montado para dueño y admin. Destinos sin pantalla, apagados (ver Navegación) | Resuelta en [#186](https://github.com/zgfnicolas/cartio/issues/186) (8.7), [#90](https://github.com/zgfnicolas/cartio/issues/90) y `#404`; cada ticket de pantalla enciende su destino |
| 5 | Logo | "Zarpo" en el artefacto (ver Inconsistencias) | "cartio" en texto | Manda `design.md`; el ícono definitivo ya está ([#186](https://github.com/zgfnicolas/cartio/issues/186)) |
| 6 | Ingreso y registro | Una sola pantalla con la barra segmentada "Iniciar sesión \| Crear cuenta", el título "Tus sellos, en una sola cuenta" y "Ver el menú sin cuenta" | Dos páginas, `/ingresar` ("Ingresar") y `/registrarse` ("Registrate") | Resuelta en [#198](https://github.com/zgfnicolas/cartio/issues/198) (fase 5) y actualizada en `#412` (fila 60): las dos rutas quedan (`?next=` y los enlaces de los mails siguen igual) unidas por la barra segmentada. En `#412`, `/ingresar` reemplazó el título y la bajada visibles por `<h1 className="sr-only">Iniciar sesión</h1>`, y tanto `/ingresar` como `/registrarse` quitaron `AuthFooter` / `"Ver el menú sin cuenta"`. En `#434` el registro no pide contraseña: "Revisá tu email" lleva "Reenviar el enlace" (público y por email, con 60 s de espera en la interfaz) y "¿Te equivocaste de email? Volver", sin "Seguir sin verificar". `/verificar-email` pasa a "Creá tu contraseña" con el botón "Crear mi cuenta" (la contraseña se elige acá, una sola vez); al terminar la web inicia sesión sola y muestra "Tu cuenta está lista". Esa pantalla no muestra "Cuenta: email", porque el enlace no trae el email. Los términos y la política son una sola página, con un solo enlace |
| 7 | Estados vacíos | Centrados, sin tarjeta, con círculo punteado e ícono (`09e`, `11b`, `02b`) | Dentro de un `Card` | Resuelta en [#198](https://github.com/zgfnicolas/cartio/issues/198): `EmptyState` en el listado (fase 2), el menú y las reseñas (fase 3) y favoritos con "Explorar comercios" (fase 4). Manda el artefacto |
| 8 | Favorito marcado | Corazón relleno `orange` en la tarjeta; Secundario "Favorito" en la ficha | Corazón con un `Check` y fondo `blue-soft` | Resuelta en [#198](https://github.com/zgfnicolas/cartio/issues/198): corazón relleno `orange` en la tarjeta (fase 2) y Secundario "Favorito" en la ficha (fase 3), sin token nuevo |
| 9 | Íconos de tipo de comercio | El artefacto no muestra íconos en los chips ni en los badges de tipo | Sin íconos | [#189](https://github.com/zgfnicolas/cartio/issues/189) (9.6) agrega algo que el artefacto no tiene: si se hace, se suma al artefacto |
| 10 | Filtros en el celular | Hoja inferior con todas las secciones y "Ver 6 comercios" | Barra de chips y diálogo "Más filtros" | Resuelta en [#198](https://github.com/zgfnicolas/cartio/issues/198) (fase 2): hoja inferior con las seis secciones y la fila de chips sin recortes. El botón dice "Ver comercios" sin el número: la API no da el total sin pedir la lista |
| 11 | Lista y mapa | Barra segmentada "Lista \| Mapa" en Comercios; en escritorio, filtros, lista y mapa en tres columnas | Solo lista | Resuelta en [#97](https://github.com/zgfnicolas/cartio/issues/97) (12.4): en móvil/tablet lleva la barra "Lista \| Mapa" arriba de los chips (`?view=map`) sin montar Leaflet hasta abrir "Mapa". En escritorio usa dos columnas (lista a la izquierda con tarjeta resaltada en `blue` y mapa fijo a la derecha) conservando la fila horizontal y hoja de filtros, y la tarjeta flotante va abajo del mapa con "Ver ficha" y "Cómo llegar" |
| 12 | Ficha del comercio | Pestañas "Menú \| Reseñas (38)", "Cómo llegar" y "Llamar", caja "Sumá sellos acá" y aviso de otras sucursales | Menú y reseñas en secciones seguidas, sin pestañas ni "Cómo llegar" | Pestañas "Menú \| Reseñas (N)" con la pestaña en la URL, "Llamar" y "Cómo llegar" (con la ubicación que ya trae la ficha): resueltos en [#198](https://github.com/zgfnicolas/cartio/issues/198) (fase 3). "Sumá sellos acá": [#81](https://github.com/zgfnicolas/cartio/issues/81) y [#80](https://github.com/zgfnicolas/cartio/issues/80). Otras sucursales: v1.0, la API no las relaciona |
| 13 | Perfil | Tarjeta con iniciales, badge "Email verificado", lista Mi QR · Favoritos · Mis reseñas, "Cerrar sesión" y "Darme de baja" | Con subida de foto (#40, #74) y sin la lista de accesos | Resuelta en [#198](https://github.com/zgfnicolas/cartio/issues/198) (fase 4): tarjeta con avatar, email y "Email verificado", accesos (Mi QR y Favoritos; "Mis reseñas" cuando exista su pantalla), "Cerrar sesión" y "Darme de baja". La foto queda, como acción de la tarjeta (la pide la API, #40) |
| 14 | Baja | Todo en una pantalla, con el botón Destructivo | Agrega un diálogo final "¿Seguro que querés darte de baja?" | Resuelta: la baja es su propia pantalla (`/perfil/baja`, [#198](https://github.com/zgfnicolas/cartio/issues/198)) y la confirmación extra sigue `design.md` (acción destructiva con confirmación). El dueño ve `12f` cuando la API responde que tiene un comercio |
| 15 | Footer | No hay footer: la barra inferior ocupa el pie | Enlace "Términos y privacidad" al pie del inicio | Resuelta en [#187](https://github.com/zgfnicolas/cartio/issues/187) y `#404`: la web suma `AppFooter` en todas las pantallas (incluidos `/panel`, `/admin` y pasos de cuenta), salvo `/caja`, `/escanear` y `/mi-qr`, arriba de la barra inferior y con `.no-print` (`design.md` › Pie de la app). Hay que pasarlo al artefacto |
| 16 | Ficha en escritorio | Columna de 480 px centrada (`03-menu-desktop`), igual que el celular | Desde `lg`: `WorkspaceSidebar` colapsable a la izquierda (`Secciones`, `Categorías`, datos, horarios `RN-41` y acciones) y a la derecha portada ancha, encabezado, pestañas, menú filtrable sin barra sticky y reseñas con tarjeta resumen (`RN-10`, `RN-14`). En `< lg` el sidebar queda apilado debajo del contenido principal para conservar el orden de lectura y foco | Resuelta a favor de la web en [#198](https://github.com/zgfnicolas/cartio/issues/198) y evolucionada en `#419` (fila 65). Hay que pasarlo al artefacto |
| 17 | Perfil en escritorio | Sin tablero de escritorio: la columna del celular | Desde `md`, `ProfileWorkspaceShell` con `WorkspaceSidebar` colapsable a la izquierda (accesos, cierre de sesión y baja) y a la derecha `PageHeader`, franja de resumen, grilla 2 columnas (`Foto` + `Tus datos`) y `Memoria del asistente` (`RN-43`) | Resuelta en [#198](https://github.com/zgfnicolas/cartio/issues/198) y evolucionada en `#417` (fila 64). Hay que pasarlo al artefacto |

Las diferencias 1, 2, 6, 7, 8, 10, 13 y 14 las resuelve [#198](https://github.com/zgfnicolas/cartio/issues/198). De la 12 queda pendiente "Sumá sellos acá" ([#81](https://github.com/zgfnicolas/cartio/issues/81) y [#80](https://github.com/zgfnicolas/cartio/issues/80)) y las otras sucursales (v1.0). Las filas 16 y 17 las decidió la web y hay que pasarlas al artefacto.

Las diferencias 18 a 25, 27, 29, 30 y 32 a 33 las resuelve [#208](https://github.com/zgfnicolas/cartio/issues/208) (la 27 queda sin "Cómo activar la ubicación", por decisión). La 28 y la 31 están resueltas sin el cartón ni la invitación a reseñar, que esperan a [#81](https://github.com/zgfnicolas/cartio/issues/81) y [#83](https://github.com/zgfnicolas/cartio/issues/83); la 34 la decide [#207](https://github.com/zgfnicolas/cartio/issues/207); la 35 la cierra [#220](https://github.com/zgfnicolas/cartio/issues/220). Las filas 21 (permisos juntos) y 26 (sin el nombre del comercio) las decidió la web y hay que pasarlas al artefacto.

### Escanear y sus resultados (HU-07)

Comparación de `/escanear` contra `05-sello-mobile`, los cinco `05-error-*` y `05d-exito-mobile`, hecha para [#208](https://github.com/zgfnicolas/cartio/issues/208) contra la versión `1797003707-e651` del artefacto y la web de `develop` al 12/12/2026. Las fases son las del plan [`208-scan-and-results-design.md`](plans/208-scan-and-results-design.md); cada fila pasa a "Resuelta" cuando termina su fase.

| # | Diferencia | Artefacto | Web hoy | Resolución |
| --- | --- | --- | --- | --- |
| 18 | Encabezado del flujo | Barra `paper` a todo el ancho con borde inferior `stroke`; "✕" de 24 px sin borde en un área de 44 px y "Sumar sello" en `label` | "✕" como botón con borde y sombra, sin barra, debajo de la barra del `AppShell` | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 2): `FlowHeader` |
| 19 | Barras de navegación | Ninguna en el celular | Barra superior (logo) e inferior | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 3): `/escanear` y `/mi-qr` sin barras en el celular y con la superior en escritorio |
| 20 | Paso previo de permisos | Sin diseño | Tarjeta con dos cajas y el Primario "Activar cámara y escanear"; solo pide la cámara | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 4): esqueleto de `05-sello-mobile` con el visor apagado (sin el marco, que taparía el botón), el Primario "Activar cámara y ubicación" adentro y el aviso de privacidad en un banner `paper` |
| 21 | Cuándo se pide la ubicación | El banner dice "Ubicación activada" con el visor abierto | Recién después de leer un QR de Cartio: si no se escanea nada, nunca se pide y el celular no muestra el indicador de ubicación | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 4): junto con la cámara, primero la ubicación. Al leer el QR se toma una lectura nueva, que es la que viaja a la API (RN-04, RNF-09). Hay que pasarlo al artefacto |
| 22 | Título y bajada | A la izquierda; "Cuando pagues, pedile a la persona de la caja que toque **"Cobrar con sello"**. Aparece un QR en su pantalla: apuntalo con la cámara." | Centrados, con otro texto | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 4): se toma el tablero |
| 23 | Visor | 300 px de alto, radio `radius-lg`, borde de 3 px; marco de 180 px con borde de 4 px `cream` y anillo `ink`. Fondo `#2b2926` | Cuadrado, `radius-md`, marco `inset-10` en `paper` | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 4): se toma el tablero, con `ink` en el fondo y `cream` en el marco: `#2b2926` no tiene token |
| 24 | Banner de ubicación | `paper`, borde `ink`, pin `success`, "**Ubicación activada.** …" | Caja propia con otro texto | Se toma el tablero, con un tono `plain` nuevo en `Banner`. Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fases 2 y 4) |
| 25 | Patrón de resultado | Sin tarjeta, sobre `cream`; círculo de 96 px con borde de 3 px y sombra `ink` de 4 px, ícono de 44 px; antetítulo de 13 px; `h1` de 28 px; acción principal pegada al pie y la alternativa como enlace | Dentro de un `Card` con `shadow-lg`; círculo de 64 px; acciones juntas; la alternativa como Secundario | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fases 2 y 5): `ResultScreen`. Se corrigió "Pantalla de resultado" (decía un círculo de 64 px). El `h1` usa el token de `design.md` (32 px) y no los 28 px del tablero |
| 26 | Nombre del comercio en los textos | En "fuera" y "ya sumaste" ("…Cafetería Andén — Centro") | No está: el QR solo trae el `merchantId` y la API no devuelve el nombre en el error | Resuelta a favor de la web: se descarta, los textos van sin el nombre. Hay que pasarlo al artefacto |
| 27 | Acción alternativa de ubicación | "Cómo activar la ubicación" (sin destino: `href="#"`) | Secundario "Probar de nuevo" | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 5): queda el enlace "Probar de nuevo", que vuelve a pedir los permisos. La ayuda "Cómo activar la ubicación" queda fuera de #208 por decisión: no tiene destino en el artefacto y no se crea un issue por ahora; si hace falta, se propone cuando se diseñe |
| 28 | Ya sumaste | Secundario "Ver mi cartón" y enlace "Volver al inicio" | Secundario "Volver al inicio" | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 5) salvo "Ver mi cartón": hasta que exista el cartón, Secundario "Volver al inicio" y sin enlace. "Ver mi cartón": [#81](https://github.com/zgfnicolas/cartio/issues/81) |
| 29 | QR vencido | "…Pedile a la caja que toque "Cobrar con sello" de nuevo y escaneá el QR nuevo." | "…Pedile a la caja uno nuevo y escanealo otra vez." | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 5): se toma el tablero |
| 30 | Sin verificar | Pantalla de resultado: sobre en `blue-soft`, "Aviso · falta un paso", "Verificá tu email para continuar" | `h1` "Sumar sello" y el banner de verificación | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 5): pantalla de resultado con el email real, Primario "Reenviar el enlace" (mismo reenvío, cupo y mensajes que el aviso de verificación) y el enlace "Seguir viendo el menú" a Comercios |
| 31 | Éxito | Sin tarjeta, alineado a la izquierda: "✓ Visita confirmada" en `label` `success`, `display` de 40 px "Sumaste un sello", cartón, "Te faltan 2…", variante "Recompensa lista", Primario "Seguir" | Tarjeta centrada con círculo `lime`, "Sello sumado" y "Vence el …" | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 5): mismo diseño sin el cartón, con la línea "Vence el …" (RN-40) en su lugar. #83 agrega el Secundario "Escribir una reseña" a `/resenas/nueva?visitId=…`; el Primario "Seguir" vuelve al inicio. El cartón: [#81](https://github.com/zgfnicolas/cartio/issues/81) |
| 32 | Enviando | Sin diseño en HU-07 (`05c` es de HU-06) | Tarjeta con esqueleto | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 5): `ResultScreen` con indicador giratorio, como `05c`, con su texto actual |
| 33 | Resultados sin tablero | Sin diseño (cámara denegada o no disponible, QR que no es de Cartio, miembro del comercio, comercio no encontrado, error genérico) | Mismo `Card` que los demás | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fase 5): `ResultScreen` con sus textos actuales |
| 34 | `/escanear` en escritorio | `05-sello-desktop` dice que en escritorio no se escanea | Se puede escanear con la cámara de la compu | Sin cambio en [#208](https://github.com/zgfnicolas/cartio/issues/208) ni en [#207](https://github.com/zgfnicolas/cartio/issues/207): sigue sin decidirse qué muestra `/escanear` en escritorio |
| 35 | Acceso a `/escanear` | Primario "Escanear QR del comercio" en el Inicio y "Sumar sello" en la ficha y el cartón | Botón "Sumar sello" en "Mis sellos"; el Inicio y la ficha todavía no lo tienen | Resuelta en [#220](https://github.com/zgfnicolas/cartio/issues/220): se sacó el destino provisorio "Escanear" de la barra inferior que había puesto [#208](https://github.com/zgfnicolas/cartio/issues/208) |

### Mi QR, la espera y el éxito (HU-06)

Comparación de `/mi-qr` contra `05b-mi-qr-mobile`, `05c-esperando-mobile` y `05-sello-desktop`, hecha para [#207](https://github.com/zgfnicolas/cartio/issues/207). Las filas siguen la numeración de la tabla anterior.

| # | Diferencia | Artefacto | Web hoy | Resolución |
| --- | --- | --- | --- | --- |
| 36 | Navegación de Mi QR en el celular | Flujo a pantalla completa: solo la barra "✕ Mi QR", sin logo ni barra inferior (`05b`, `05c`) | Barra con el logo arriba, "✕ Mi QR" debajo y barra inferior | Resuelta en [#208](https://github.com/zgfnicolas/cartio/issues/208) (fila 19), que entró antes: `AppShell` saca las barras de `/mi-qr` y `/escanear` en el celular y deja la superior desde `md` |
| 37 | Encabezado del flujo | Barra `paper` con borde inferior `stroke`; "✕" de 24 px sin caja, en un área de 44 px; título en `label` | "✕" dentro de un botón con borde y sombra; sin barra | Resuelta con el `FlowHeader` de `flow-header.tsx`, de [#208](https://github.com/zgfnicolas/cartio/issues/208) (fila 18); [#207](https://github.com/zgfnicolas/cartio/issues/207) lo usa en `/mi-qr`. El título va en `label` (14 px semibold, `design.md`), no en los 16 px negrita del tablero. Desde `md` el encabezado no se ve |
| 38 | Tarjeta del QR | Solo el QR: borde `stroke-thick`, radio `radius-lg`, `shadow-lg`, 18 px de padding y QR de 232 px | `Card` con el QR, la cuenta regresiva, la barra de progreso y "Renovar ahora" adentro | Resuelta en #207 (fase 3): tarjeta solo con el QR de 232 px |
| 39 | Cuenta regresiva | Debajo de la tarjeta: ícono de renovar y "Se renueva en **0:18**" en mono, con `role="timer"`; sin barra de progreso | Texto y número a los lados y una barra de progreso con `role="progressbar"` | Resuelta en #207 (fase 3): temporizador con `role="timer"` debajo de la tarjeta. En la Fase 2 del rediseño UI/UX se agregó un anillo radial SVG decorativo alrededor de la renovación de 30 s (`RN-03`) manteniendo `role="timer"` |
| 40 | "Renovar ahora" | No está | Botón Secundario dentro de la tarjeta | Resuelta en #207 (fase 3): se sacó; "Generar QR nuevo" queda en el estado vencido, que el artefacto no dibuja |
| 41 | Banner del celular | Banner info `orange-soft` con ícono, alineado a la izquierda | `div` centrado y sin ícono | Resuelta en #207 (fase 3): `<Banner tone="info">` de `ui/` |
| 42 | Mi QR en escritorio (`05-sello-desktop`) | Barra superior con "Mi QR" activa y sin "✕"; columna de 480 px; `h1` de 40 px; bajada de 18 px con "Cada visita suma un sello, una vez por día en cada comercio."; QR de 280 px con 22 px de padding; cuenta regresiva de 17 px sin ícono; banner `orange-soft` con otro texto ("Cuando la caja confirme, vas a ver el sello en tu cartón."); banner `paper` con ícono de celular; Secundario "Ya me confirmaron: ver mi cartón" | La misma columna del celular, con la barra superior | Resuelta en #207 (fase 4), con textos y medidas del tablero, salvo la cuenta regresiva, que va en 18 px (`body-lg`, el token más cercano a los 17). El Secundario "Ya me confirmaron: ver mi cartón" lleva a `/mis-sellos` (#81 ya llegó); en escritorio no hay `05c` |
| 43 | Esperando la confirmación (`05c-esperando-mobile`) | "✕ Sumar sello"; círculo de 120 px con indicador; `h1` "Estamos confirmando tu visita" con `role="status"`; nombre del comercio; "Tarda unos segundos. No cierres la app."; banner `paper`; Secundario "Actualizar" | No existe | Resuelta en #207 (fase 5). La API no avisa que la caja escaneó: la pantalla consulta `GET /me/visits?limit=1` cada 4 s, y una visita no anulada creada después de que se emitió el QR es la confirmación (las dos horas son del servidor). Si la consulta falla, `05c` lo avisa. Se llega con "Ya me escanearon" (solo en el celular). El nombre del comercio no se conoce hasta que existe la visita, así que el `h1` va sin él. Si a los 60 s no aparece la visita, "Todavía no vemos tu visita" (sin diseño). El cambio lo anuncia una región `status` propia de la pantalla, montada desde el principio, y el `h1` sigue siendo un encabezado. El éxito es el `05d` sin el cartón que armó #208 (`visit-confirmed-view.tsx`, compartido con el escaneo), con el nombre del comercio |
| 44 | `screens.md` desactualizado | El círculo de `05c` mide 120 px | `screens.md` decía 72 px | Resuelta en #207, fase 1: HU-06 corregida; manda el artefacto |
| 45 | Banner `paper` de `05c` y de escritorio | Fondo `paper` con borde `ink` e ícono | `Banner` `neutral` de `ui/`: fondo `sunken` | Resuelta en #207 (fases 4 y 5): el tono `plain` de `Banner`, que agregó [#208](https://github.com/zgfnicolas/cartio/issues/208) |
| 46 | Acceso a Mi QR en el celular | Se abre desde el inicio y el perfil; no está en la barra inferior | Desde "Sumar sello" de "Mis sellos" y desde el perfil; el Inicio todavía no existe (fila 3) | Resuelta en [#220](https://github.com/zgfnicolas/cartio/issues/220): se sacó el destino provisorio de la barra inferior que había puesto #207 |
| 47 | Posición del contenido en `05b` | Arranca debajo de la barra (padding de 20 px) y sigue desde arriba; solo `05c` se centra en vertical | El contenido se centra en vertical en todos los estados | Resuelta en #207 (fase 3): el contenido arranca debajo de la barra, con 18 px entre bloques |

Las diferencias 36 a 47 son de HU-06 y las resuelve [#207](https://github.com/zgfnicolas/cartio/issues/207); la 46 la cierra [#220](https://github.com/zgfnicolas/cartio/issues/220). Se compararon con la versión `1797079953-b025` del artefacto. Dos medidas del tablero no se siguen y quedan así, aceptadas el 12/12/2026 porque mandan los tokens de [`design.md`](design.md): el `h1` del celular mide 32 px (`h1`) y el tablero usa 28; el título del encabezado va en `label` (14 px) y el tablero lo dibuja en 16 px negrita.

### Un solo flujo "Sumar sello" (HU-06 y HU-07)

Decidido en [#220](https://github.com/zgfnicolas/cartio/issues/220). Hay que pasarlo al artefacto.

| # | Diferencia | Artefacto | Web hoy | Resolución |
| --- | --- | --- | --- | --- |
| 48 | Título del encabezado de Mi QR | `05b-mi-qr-mobile` dice "Mi QR" | "✕ Sumar sello" | Resuelta a favor de la web: "✕ Sumar sello" en las dos pantallas; el método lo marca el selector |
| 49 | Cambiar de método | Sin selector: cada pantalla es un tablero aparte | Selector "Escanear \| Mi QR" debajo del encabezado, en celular y escritorio | Resuelta a favor de la web: barra segmentada de enlaces con `aria-current="page"`. Al cambiar, la pantalla anterior se desmonta (cámara apagada, QR sin renovar) y el foco pasa al `h1` de la nueva |
| 50 | Entrada desde "Mis sellos" | Primario "Escanear QR del comercio" con "Mostrar mi QR en la caja" como botón Secundario o enlace, en el Inicio y los estados vacíos | Un solo botón "Sumar sello", visible con y sin cartones; los estados vacíos no llevan botones propios | Resuelta a favor de la web: en el celular abre `/escanear` y desde `md`, `/mi-qr`. Es Secundario cuando un cartón ya muestra "Canjear" como Primario (con el email verificado, RN-22) (`design.md`: un solo Primario a la vista) |
| 51 | Administrador y confirmación en curso | — | Sin selector para el administrador (RN-27) ni mientras se confirma la visita | Decidido en [#220](https://github.com/zgfnicolas/cartio/issues/220): salir mientras se confirma ocultaría que el sello quizá ya se sumó |

### Listado y mapa (HU-02 y HU-03)

Decidido en [#239](https://github.com/zgfnicolas/cartio/issues/239). Hay que pasarlo al artefacto.

| # | Diferencia | Artefacto | Web hoy | Resolución |
| --- | --- | --- | --- | --- |
| 52 | Lista y mapa en escritorio (`09-descubrir-desktop`) | Tres columnas a la vez: filtros, lista y mapa | Una sola vista a la vez en todos los tamaños, con "Lista \| Mapa" a la derecha del `h1`: la lista en una grilla de 1, 2 o 3 columnas y el mapa a todo el ancho | Resuelta a favor de la web: con la vista partida, las tarjetas quedaban apretadas en la mitad izquierda y el mapa en la derecha. La vista se guarda en `?view=map` |
| 53 | Mapa en el celular | Pantalla propia con el selector "Lista \| Mapa" (`09c-mapa-mobile`) | Igual, pero el mapa vuelve a medir su contenedor al montarse (`ResizeObserver` e `invalidateSize`), para que no quede cortado ni en gris | Resuelta en #239 |
| 54 | Ubicación denegada, no disponible o sin HTTPS | Solo el banner "No tenemos tu ubicación" de `09e` | Un banner visible en la lista y en el mapa, con su motivo: permiso denegado, tiempo agotado, ubicación no disponible o conexión sin HTTPS (el navegador solo da la ubicación en HTTPS). Antes "Cerca tuyo" y "Centrar en mi ubicación" desaparecían en silencio | Resuelta en #239. Si la ubicación aproximada falla, se reintenta una vez con GPS antes de mostrar el error. La ubicación sigue solo en memoria (RNF-09) |
| 55 | "Cerca tuyo" en el mapa | El punto `blue` con aro del cliente | Además, el mapa se recentra en el cliente, dibuja el círculo del radio cercano y, si en esa zona no hay comercios, ofrece "Ver la zona con comercios" (vuelve al centro configurado del mapa) | Resuelta en #239 |

### Rediseño editorial UI/UX (portada, navegación, pie y `/quienes-somos`)

Desviaciones intencionales sobre el artefacto aprobadas por el usuario en el rediseño UI/UX (`docs/plans/392-editorial-ui-redesign.md`), los ajustes de exploración y búsqueda (`docs/plans/396-merchant-search-and-discovery-polish.md`), el rediseño del navbar con selector de zona aproximada (`docs/plans/400-navbar-area-selector-and-role-nav.md`), los ajustes de navbar visitante, hero y pie (`docs/plans/408-navbar-hero-and-footer-refinement.md`), el ajuste de wordmark del pie y limpieza de formularios de sesión y alta de comercio (`docs/plans/412-footer-wordmark-and-auth-forms-polish.md`), el sidebar modular colapsable de `/perfil/*`, `/admin/*` y `/demo` (`docs/plans/417-modular-sidebar-demo-profile-admin.md`) y el rediseño de `/comercios/[slug]` y `/panel/*` (`docs/plans/419-merchant-detail-and-owner-panel-redesign.md`) y el pulido de navbar, sidebars, Modo caja, recuperación y ubicación del asistente (`docs/plans/423-navbar-sidebar-cashier-recovery-assistant-polish.md`).

| # | Pantalla / pieza | Web hoy | Motivo |
| --- | --- | --- | --- |
| 56 | Portada `/` | `HomeHeroStage` (`orange` con arte lineal de cocina, CTAs `"Explorar platos"`, `"Probar demo"` —o `"Ver mapa"`— y `"Preguntar a la IA"` + `ink` con `CategoryLeadersShowcase`), cinta de categorías de la BD, `HomeHighlightsSection` («Explorá tu zona») con un buscador que lleva a `/comercios`, los 10 comercios y los 10 platos destacados de `GET /api/v1/home/highlights` (RN-47) y los botones `"Ver todos los comercios"` y `"Ver todos los platos"`, sellos y canjes, simulador de cartón (`StampBand`), roles (`RolesComparisonSection`) y `MerchantCtaBand` a sangre | La portada muestra poco y lleva a los catálogos, que tienen URL propia; el podio de 3 se sacó porque repetía los destacados (`#446`) |
| 57 | Barra superior (`TopNav`) | Global en todas las rutas (salvo `< md` en `/escanear` y `/mi-qr`, y en `/caja` durante `deliveryPending`, `RN-07`), con `.no-print`. Fondo sólido `cream` pegajoso con logo + píldora de zona aproximada en memoria (`AreaSelectorDialog`, 12 zonas y puntos de referencia de Corrientes y mapa con círculo de radio `1/2/5/10 km`, `RNF-09`, visible en celular y escritorio), enlaces por rol (`Explorar`/`Mejor puntuados`/`Sellos y canjes`/`Roles` con scroll-spy para visitantes, destinos de cliente incluido `Escanear` + bloque operativo `Panel`/`Modo caja` para dueños y empleados, gestión admin para `admin`, `RN-27`), únicamente `"Ingresar"` para visitantes (`#408`, sin `"Probar demo"` ni `"Crear cuenta"`) y `AccountMenu` desplegable con `RoleBadge` sin subrayado debajo del nombre, `accountAccessItemsFor` unificado con `/perfil` y cierre de sesión (`Mis reseñas` solo con email verificado, `RN-22`). Sin enlace «Sumá tu comercio» | Acompaña la evolución editorial, muestra la zona aproximada sin revelar dirección exacta, simplifica el encabezado de visitante y unifica cuenta/perfil (ver fila 66) |
| 58 | Pie (`AppFooter`) | Banda oscura `ink` con 3 columnas de ancho completo sin numeración (`Sobre nosotros`, `Descubrí`, `Contacto` con bloque de PWA instalable), línea divisoria horizontal, barra inferior con copyright a la izquierda y 3 enlaces legales horizontales a la derecha, y wordmark `Cartio` centrado en naranja al cierre (`#408`, `#412`), sin ícono lateral ni franja promocional `"¿Ya sabés qué comer hoy?"` | Estructura limpia de ancho completo con firma tipográfica de marca al pie |
| 59 | `/quienes-somos` | Página estática nueva con qué es Cartio, pilares y preguntas frecuentes | Acompaña el enlace `Quiénes somos` de la columna `Sobre nosotros` del pie |
| 60 | `/ingresar`, `/registrarse`, `/sumar-comercio`, `/recuperar-contrasena` y `/demo` | `AuthShell` sin `TicketDivider` duplicado (unión limpia con `AppFooter`), con `liveShowcase` en el panel izquierdo (`CategoryLeadersShowcase`) en las cinco pantallas. `/ingresar` y `/registrarse` con `<h1>` `sr-only` (en la vista del formulario) y sin `AuthFooter`; botón `"Probar demo"` con ícono `Play` en `/ingresar`. `/sumar-comercio` solo con el `<h1>` `"Sumá tu comercio a Cartio"` y `AuthFooter showMenuLink={false}` (`#412`). `/recuperar-contrasena` sin enlaces redundantes `"Volver a ingresar"` (`#423`). `/demo` sin `AuthFooter`, tarjetas horizontales apiladas, texto sin `"del seed"` y enlace `"ingresá acá"` (`#417`) | Evita repetición de encabezados y enlaces ya presentes en el navbar y el pie globales, mejora la legibilidad en `/demo` y corrige el corte visual contra `AppFooter` |
| 61 | `/mis-sellos` | Resumen `<dl>` superior con `Cartones`, `Sellos vigentes` y `Listas` (excluyendo comercios desactivados) | Lectura rápida del progreso antes del listado |
| 64 | `WorkspaceSidebar`, `/perfil/*` y `/admin/*` | Barra lateral modular colapsable (`w-64`/`w-72` ↔ `w-18`, solo íconos con `title` y nombre accesible `sr-only` al contraer, persistencia en `localStorage` con respaldo en memoria, delimitada entre `TopNav` y `AppFooter`). `/perfil`, `/perfil/sesiones`, `/perfil/resenas` y `/perfil/baja` usan `ProfileWorkspaceShell` (sidebar en `md+` y franja `"Cuenta activa"` con diálogo `"Menú"` en celular); `/perfil` suma `PageHeader`, franja de resumen (`Email`, `Tipo de cuenta`, `Seguridad`) diferenciada por rol (`RN-22`, `RN-27`) y grilla de 2 columnas (`Foto` + `Tus datos`). `/admin/*` usa `SideNav collapsible` con identidad `Admin`, tarjetas KPI con los `counts` existentes y `Badge` de estado de publicación y moderación (`#417`) | Estandariza la navegación entre espacios de trabajo, aprovecha el ancho de escritorio y permite contraer la barra lateral a solo íconos |
| 65 | `/comercios/[slug]`, `/panel` y `/panel/[merchantId]/*` (`#419`) | La ficha pública ocupa todo el ancho con `WorkspaceSidebar` (`mobileFlow="stacked"`, `w-72` ↔ `w-18` en `lg+`): secciones `Menú`/`Reseñas`, categorías del menú, descripción, horarios (`RN-41`), servicios, pagos y acciones; `MerchantMenuSection` reemplaza la barra sticky por buscador textual, chips `Destacados` y etiquetas (100 % en el cliente) y `MerchantReviewsSection` suma tarjeta resumen (`RN-10`, `RN-14`). `OwnerPanelShell` activa `SideNav collapsible` con estado (`RN-41`) y `"Ver ficha pública"`; `OwnerProfileScreen` suma `"Pulso rápido de los últimos 30 días"` (`useMerchantMetrics` + degradación segura); `OwnerMerchantPicker` suma `MerchantLogo`, `Badge` `Activo` (`RN-24`) y acceso directo a `"Modo caja"` | Elimina la barra sticky que tapaba platos, unifica el sidebar modular en las cuatro vistas y da contexto operativo inmediato al dueño |
| 66 | Pulido de `TopNav`, sidebars, `/caja`, `/recuperar-contrasena` y asistente (`#423`) | `<TopNav>` sticky directo en `AppShell` sin wrapper que separe el sidebar y un único `<AreaSelectorDialog>` global (`z-60`) en `AppShell`; sin cabeceras duplicadas en `WorkspaceSidebar` de `/perfil/*` y `/comercios/[slug]` (`MerchantLogo` junto al `<h1>`); Modo caja sin banda negra redundante (solo durante `deliveryPending`, `RN-07`), tarjetas de 2 columnas en `/caja`, cabecera operativa en `paper` y 3 tarjetas táctiles en `/caja/[merchantId]`; `/recuperar-contrasena` con `AuthShell liveShowcase` y sin `"Volver a ingresar"` repetido; el asistente reutiliza por defecto `useSharedUserLocation()` (`RNF-09`), elimina el chip `"Usar mi ubicación"`, los banners de GPS y el diálogo duplicado del compositor (mostrando `Zona activa` con `Cambiar zona`/`Quitar zona` cuando hay zona activa) y ofrece `"Elegir zona"` (abriendo `AreaSelectorDialog` del navbar, cerrando/reabriendo la hoja en móvil) ante `location_required` o clarificaciones `place` sin zona | Corrige el desacople sticky al scrollear, elimina duplicaciones entre navbar/sidebar/caja y unifica la fuente de ubicación en toda la app |
| 67 | Toggle ghost y sidebars sin cabecera repetida (`#427`) | `WorkspaceSidebar` renderiza el botón de contraer/expandir en estilo ghost (`border-transparent bg-transparent text-ink-muted hover:bg-sunken hover:text-ink`, 44×44 px) en la misma fila que el primer título de sección cuando no hay `header` (sin espacio vacío superior ni duplicar el título); `SideNav` acepta `sectionTitle` y deja de crear un bloque de respaldo cuando faltan `header` y `subtitle`; `OwnerPanelShell` (`sectionTitle="Gestión"`) mueve logo, nombre y estado `RN-41` a una franja compacta `"Comercio activo"` al inicio de `<main>` en todos los viewports; `AdminShell` (`sectionTitle="Administración"`) quita la tarjeta de identidad repetida con `TopNav` | Unifica los 4 sidebars (`ficha`, `perfil`, `dueño`, `admin`), recupera alto útil y evita desbordes del badge en el panel del dueño |

### Barra inferior del panel y teclado (#258)

Decidido en [#258](https://github.com/zgfnicolas/cartio/issues/258). Hay que pasarlo al artefacto.

| # | Diferencia | Artefacto | Web hoy | Resolución |
| --- | --- | --- | --- | --- |
| 62 | Destinos de la barra del dueño | `07-menu-editor-mobile` dibuja cinco: Menú · Sellos · Caja · Empleados · Más | Cuatro: Empleados pasa a "Más" | Resuelta a favor de la web: con cinco quedaban 59 px por lugar a 320 px y "Empleados" se recortaba en pantallas más angostas |
| 63 | Barra inferior con el teclado abierto | Sin diseño | En pantallas táctiles se corre fuera de la vista mientras un campo tiene el foco | Resuelta en #258: tapaba el botón del formulario |

## Tableros por historia

Resumen para buscar rápido. Es el índice del artefacto (`00-indice`).

| Historia | Rol | Tableros | Ticket web |
| --- | --- | --- | --- |
| HU-01 | cliente | `01-login-mobile`, `01b-registro-mobile`, `01c-verificar-mobile`, `01-login-desktop` | #72, #73 |
| HU-02 | visitante o cliente | `09a-listado-mobile`, `09b-filtros-mobile`, `09e-sin-resultados-mobile`, `09-descubrir-desktop`, `02-home-mobile` | #75 |
| HU-03 | visitante o cliente | `09c-mapa-mobile`, `09-descubrir-desktop` | #97 |
| HU-04 | visitante o cliente | `09d-ficha-mobile`, `03-menu-mobile`, `03b-menu-sesion-mobile`, `03-menu-desktop` | #76, #77 |
| HU-05 | visitante o cliente | `09d-ficha-mobile` ("Cómo llegar") | #97 |
| HU-06 | cliente | `05b-mi-qr-mobile`, `05c-esperando-mobile`, `05d-exito-mobile`, `05-sello-desktop` | #79, #207 |
| HU-07 | cliente | `05-sello-mobile`, `05-sello-desktop`, `05-sello-errores-mobile`, `05-error-fuera-mobile`, `05-error-ubicacion-mobile`, `05-error-ya-sumaste-mobile`, `05-error-sin-verificar-mobile` | #80 |
| HU-08 | cliente | `04-carton-mobile`, `04b-carton-progreso-mobile`, `04c-carton-completo-mobile`, `04-carton-desktop`, `02-home-mobile`, `02b-home-vacio-mobile` | #81 |
| HU-09 | cliente | `04c-carton-completo-mobile`, `04d-canje-mobile`, `04e-canjeado-mobile` | #82 |
| HU-10 | cliente | `13a-resena-paso1-mobile`, `13b-resena-paso2-mobile`, `13c-resena-paso3-mobile`, `13d-resena-errores-mobile`, `05f-resena-enviada-mobile`, `13e-mis-resenas-mobile`, `13f-denunciar-mobile` | #83, #84 |
| HU-11 | cliente | `10a-asistente-mobile`, `10b-asistente-sin-datos-mobile`, `10c-asistente-limite-mobile`, `10d-asistente-ocupado-mobile`, `10-asistente-desktop` | #102, #269, #279, #286, #332, #333 |
| HU-12 | empleado | `06-caja-mobile`, `06d-qr-cliente-mobile`, `06c-sello-sumado-mobile`, `06-error-ya-sumo-mobile`, `06-error-miembro-mobile` | #85 |
| HU-13 | empleado | `06b-cobrar-mobile`, `06c-sello-sumado-mobile`, `06-caja-errores-mobile` | #86 |
| HU-14 | empleado | `06e-codigo-canje-mobile`, `06f-canje-encontrado-mobile`, `06-error-canje-invalido-mobile`, `06-error-canje-usado-mobile` | #87 |
| HU-15 | dueño | `07-menu-editor-mobile`, `07b-producto-form-mobile`, `07c-producto-guardado-mobile`, `07-menu-editor-desktop` | #89 |
| HU-16 | dueño | `08-programa-mobile`, `08-programa-desktop` | #89 |
| HU-17 | dueño | `14b-panel-empleados-desktop` | #90 |
| HU-18 | dueño | `14c-panel-resenas-desktop` | #91 |
| HU-19 | dueño | `14d-panel-metricas-desktop` | #91 |
| HU-20 | administrador | `15b-admin-alta-desktop`, `15a-admin-comercios-desktop` | #92 |
| HU-21 | administrador | `15c-admin-denuncias-desktop` | #93 |
| HU-22 | cliente | `11a-favoritos-mobile`, `11b-favoritos-vacio-mobile`, `09a-listado-mobile`, `09d-ficha-mobile` | #78 |
| HU-23 | cliente | `12a-recuperar-mobile`, `12b-recuperar-enviado-mobile`, `12c-nueva-contrasena-mobile` | #73 |
| HU-24 | cliente | `12d-perfil-mobile`, `12e-baja-mobile`, `12f-baja-duenio-mobile` | #74 |
| HU-25 | dueño | `14d-panel-metricas-desktop`, `15c-admin-denuncias-desktop` | #90 |
| HU-26 | administrador | `15a-admin-comercios-desktop`, `15d-admin-dialogos-desktop` | #92 |
| HU-27 | dueño | `14a-panel-perfil-desktop` | #88 |
| HU-30 | todos los roles con sesión | sin tablero | #382 |
| HU-31 | todos los roles con sesión | sin tablero | #435 |
| HU-32 | visitante o cliente | sin tablero (portada `/`) | #446 |
