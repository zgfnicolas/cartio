# Changelog

Todos los cambios importantes del proyecto se registran acá. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y el versionado es [semántico](https://semver.org/lang/es/).

## [Sin publicar]

## [0.2.0-beta.22] - 2027-01-01

### Corregido
- En la portada sin sesión, los dibujos del hero y la cinta de categorías perdían su inclinación y sus ritmos: la CSP bloqueaba los atributos `style` que mandaba el servidor (`#448`).
- Accesibilidad (`RNF-05`, `#447`): los chips y los controles chicos miden 44 px, los números de "Cómo funcionan los sellos" tienen contraste suficiente, los botones de la caja y el de la cuenta se nombran con su texto visible, el asistente no suma un segundo encabezado de página, las flechas para ordenar el menú y el índice de los términos miden 44 px, las pantallas con sesión conservan su título cargando, con error o sin acceso, y las pantallas de administración y de editar reseña tienen título propio.
- La portada ya no se desborda a lo ancho en celulares: las grillas del hero y de "Mejor puntuados" crecían con su contenido. Las grillas que definen columnas desde un breakpoint las definen también para el celular, y las secciones de la portada comparten el mismo margen. En "Mejor puntuados", el celular oculta el logo para que el nombre no quede cortado (`#444`).

### Cambiado
- La portada carga primero lo que se ve (`RNF-03`, `#448`): sin sesión, el servidor ya manda la portada del visitante; las fotos pasan a WebP de menos de 150 kB y las de abajo cargan al acercarse, igual que las animaciones, el cartón de ejemplo y la conversación del asistente.
- La portada muestra los 10 comercios y los 10 platos destacados, sin filtros ni scroll infinito. La lista y el mapa pasan a `/comercios` y los platos a `/platos`, con los filtros en la URL; las URL viejas redirigen. Se quitó el podio de 3 comercios (`RN-47`, `#446`).
- `category-leaders` elige los ganadores y el podio en la base, en lugar de traer todos los comercios abiertos. La respuesta no cambia (`#445`).

### Agregado
- Buscadores y asistentes de IA (`#449`): `robots.txt`, `sitemap.xml`, `llms.txt`, canonical, Open Graph, tarjeta de Twitter y datos estructurados. En modo demo las fichas de comercios no se indexan.
- "Saltar al contenido" como primer Tab de la app, y tests de accesibilidad en Chrome para las pantallas públicas y con sesión (`#447`).
- `GET /api/v1/home/highlights`: los 10 comercios y los 10 platos destacados de la portada en un pedido (`RN-47`, `#445`).
- `npm run test:e2e -w apps/web`: tests con Playwright en Chrome que verifican, de 320 a 1440 px, que las pantallas públicas no tengan scroll horizontal (`#444`).

## [0.2.0-beta.21] - 2026-12-31

### Agregado
- Aviso por mail "Cambiaste tu contraseña de Cartio" al recuperar la contraseña, con fecha en horario de Argentina, dispositivo y sesiones cerradas (`RN-22`, `#433`).
- `npm run mail:preview -w apps/api` para ver las plantillas en el navegador (`#433`).
- Cambiar la contraseña desde `/perfil/seguridad`: `POST /api/v1/me/password` pide la actual, anula las recuperaciones pendientes, cierra las otras sesiones si se elige, avisa por mail y limita a 5 intentos cada 15 minutos. `GET /me` suma `sharedAccount` y las cuentas de demo no pueden cambiarla (`RN-46`, `HU-31`, `#435`).

### Cambiado
- El registro ya no pide contraseña: se elige una sola vez desde el enlace del mail, que además verifica el email y deja la sesión iniciada. El reenvío del enlace es público y por email (con 60 s de espera en la web), registrarse de nuevo con un email sin verificar reenvía el enlace y recuperar la contraseña también verifica una cuenta pendiente. `POST /auth/verify-email` ahora responde `200 {email}` (`RN-22`, `HU-01`, `#434`).
- Todos los mails comparten un diseño de marca (wordmark, tarjeta, botón, enlace en texto, vencimiento y pie) con su versión en texto plano, sin imágenes ni rastreo; la recuperación y el aviso de cambio pasan el tope diario de mails junto con la verificación, con un tope duro de 190 por día para todos (`#433`).
- Quita el badge `Abierto ahora`/`Cerrado` de la franja "Comercio activo" del panel del dueño: repetía el estado de la tarjeta "Estado de la ficha" (`RN-41`), que no cambia (`#431`).

## [0.2.0-beta.20] - 2026-12-30

### Cambiado
- Unifica el toggle ghost y quita las cabeceras repetidas en los sidebars (`#427`):
  - `WorkspaceSidebar`: integra el botón de contraer/expandir en estilo ghost (`border-transparent bg-transparent text-ink-muted hover:bg-sunken hover:text-ink`, 44×44 px) en la misma fila que el primer título de sección cuando no hay `header`, eliminando el espacio vacío superior y el recuadro del ícono sin duplicar el título.
  - `SideNav`: agrega `sectionTitle` opcional y deja de generar una tarjeta de respaldo cuando faltan `header` y `subtitle`.
  - `OwnerPanelShell` y `AdminShell`: quitan `header`/`collapsedHeader` del sidebar (`sectionTitle="Gestión"` y `sectionTitle="Administración"`); `OwnerPanelShell` muestra el logo, nombre y estado `Abierto ahora`/`Cerrado` (`RN-41`) en una franja compacta `"Comercio activo"` al inicio de `<main>` en todos los tamaños.

## [0.2.0-beta.19] - 2026-12-30

### Cambiado
- Pulido de navbar sticky, sidebars sin duplicados, Modo caja, recuperación y ubicación del asistente (`#423`):
  - `AppShell` y `TopNav`: quita el `<div>` envolvente de `<TopNav />` pasando `className` al `<header>` sticky para que la barra superior y `WorkspaceSidebar` no se separen al desplazar; `UserLocationProvider` comparte `areaDialogOpen` / `setAreaDialogOpen` / `openAreaSelector`.
  - Sidebars sin cabeceras duplicadas: quita avatar/nombre/rol del `WorkspaceSidebar` de `/perfil/*` y mueve `MerchantLogo` junto al `<h1>` principal en `/comercios/[slug]`.
  - Modo caja (`/caja` y `/caja/[merchantId]`): quita la banda negra redundante cuando `TopNav` está visible (conservando una barra compacta `bg-ink` solo durante `deliveryPending`, `RN-07`), renueva `/caja` con tarjetas en 2 columnas (`MerchantLogo`, rol, badge `Activo` `RN-24` y `"Abrir caja"`), suma cabecera operativa en `paper` (`"Cambiar de comercio"` e `"Ir al panel"` para dueños) y reemplaza los 3 botones de `"¿Qué querés hacer?"` por tarjetas táctiles (`Cobrar con sello` en `orange`; `Escanear QR del cliente` y `Entregar canje con código` en `paper`).
  - `/recuperar-contrasena`: activa `<AuthShell liveShowcase>` y quita los enlaces redundantes `"Volver a ingresar"` debajo del formulario y en `"Revisá tu correo"`.
  - Asistente de IA: conecta `AssistantProvider` a `UserLocationProvider` para enviar por defecto la zona detectada o elegida en el navbar (redondeada a 100 m y solo en memoria, `RNF-09`), quita el chip `"Usar mi ubicación"` y el diálogo GPS duplicado del compositor, y ofrece `"Elegir zona"` (abriendo `AreaSelectorDialog` del navbar) ante `location_required` o clarificaciones de zona.

## [0.2.0-beta.18] - 2026-12-30

### Cambiado
- Rediseño de `/comercios/[slug]` y `/panel` + `/panel/[merchantId]/*` con `WorkspaceSidebar` colapsable (`#419`, Ticket 2 de 2):
  - `WorkspaceSidebar`: agrega `mobileFlow="stacked"` para mantener un único `<aside>` en el DOM apilado en `< lg` y fijo colapsable en `lg+`.
  - `/comercios/[slug]`: layout de ancho completo delimitado entre `TopNav` y `AppFooter`, sidebar colapsable con secciones (`Menú`/`Reseñas`), categorías, descripción, horarios (`RN-41`), servicios, pagos y acciones; `MerchantMenuSection` reemplaza la barra sticky superpuesta por buscador y filtros rápidos por etiqueta y `Destacados` (en el cliente); `MerchantReviewsSection` suma tarjeta resumen (`RN-10`, `RN-14`).
  - `/panel` y `/panel/[merchantId]/*`: `OwnerPanelShell` activa `SideNav collapsible` con estado (`RN-41`), `"Ver ficha pública"` y acciones compactas contraídas (y en la hoja `"Más"` móvil); `OwnerProfileScreen` suma `"Pulso rápido de los últimos 30 días"` (`useMerchantMetrics` + degradación segura); `OwnerMerchantPicker` suma `MerchantLogo`, badge `Activo` (`RN-24`) y acceso directo a `"Modo caja"`.
- Rediseño de `/demo`, `/perfil/*` y `/admin/*` (`#417`, Ticket 1 de 2):
  - `/demo`: `AuthShell` con `liveShowcase` (`CategoryLeadersShowcase`), tarjetas horizontales apiladas, sin `<AuthFooter>`, texto sin `"del seed"` y enlace `"ingresá acá"` hacia `/ingresar`.
  - `/perfil`, `/perfil/sesiones`, `/perfil/resenas` y `/perfil/baja`: `ProfileWorkspaceShell` con `WorkspaceSidebar` colapsable en escritorio (`md+`) y menú desplegable en celular (`md:hidden`), manteniendo `accountAccessItemsFor` (`RN-22`, `RN-27`). `/perfil` suma `PageHeader`, franja de resumen de cuenta diferenciada por rol (sin endpoints nuevos) y bloque equilibrado de 2 columnas para foto y nombre.
  - `/admin/*`: `AdminShell` usa `SideNav collapsible` (`WorkspaceSidebar`) con cabecera de identidad `Admin`; `/admin/comercios` y `/admin/denuncias` suman franjas superiores de KPIs reales con los `counts` existentes y `Badge` consistentes (sin reutilizar `open`/`closed` de horario).

### Agregado
- Barra lateral modular colapsable (`WorkspaceSidebar`, `#417`): delimitada verticalmente entre `TopNav` y `AppFooter`, con botón para contraer a solo íconos (`w-18`, con `title` y nombre accesible `sr-only`) y expandir (`w-64`/`w-72`), persistencia en `localStorage` y reutilización desde `SideNav` y `ProfileWorkspaceShell`.

## [0.2.0-beta.17] - 2026-12-30

### Cambiado
- Ajuste de wordmark del pie y limpieza de formularios de sesión y alta de comercio (`#412`):
  - `AppFooter`: se quita el ícono `/icons/icon.svg` de la columna izquierda para que `Sobre nosotros`, `Descubrí` y `Contacto` ocupen todo el ancho (`lg:grid-cols-3`), y se agrega el wordmark decorativo `Cartio` (`aria-hidden="true"`) grande, centrado y en naranja (`text-orange`, `font-display`) debajo de la barra legal.
  - `AuthShell` y `AuthFooter`: se quita el `TicketDivider` duplicado de la columna izquierda de escritorio para corregir el escalón/corte contra el inicio de `AppFooter`, se aumenta el aire vertical de `<main>` (`py-10 sm:py-14`), se agrega `showMenuLink` opcional y se quita la prop `showMerchantOnboardingLink` sin uso en `AuthFooter`.
  - `/ingresar`, `/registrarse` y `/sumar-comercio`: `/ingresar` reemplaza el título y la bajada visibles por `<h1 className="sr-only">Iniciar sesión</h1>`, quita `AuthFooter` y cambia `"Probar demo en un clic"` a `"Probar demo"` con ícono `Play`; `/registrarse` quita `AuthFooter`; `/sumar-comercio` deja solo el título `"Sumá tu comercio a Cartio"` arriba del formulario y conserva únicamente el aviso de revisión con enlace a `"Términos y privacidad"` (`showMenuLink={false}`).

## [0.2.0-beta.16] - 2026-12-30

### Cambiado
- Ajuste de navbar de visitante, CTAs del hero y estructura del footer (`#408`):
  - `TopNav`: para visitantes se quitan `"Probar demo"` y `"Crear cuenta"`, dejando únicamente el botón `"Ingresar"`.
  - `HomeHeroStage`: se quita `"Cómo funciona"`, `"Explorar ahora"` pasa a `"Explorar platos"` (`/?mode=platos#explorar`) con flecha hacia abajo (`ArrowDown`) a la derecha, `"Probar demo en un clic"` pasa a `"Probar demo"` con ícono `Play` (y `"Ver mapa"` suma `Map`) y se agrega `"Preguntar a la IA"` con ícono `Sparkles` abriendo el panel flotante del asistente (o redirigiendo a `/asistente`).
  - `AppFooter` y `footer-links.ts`: se elimina la franja superior `"¿Ya sabés qué comer hoy?"` y se reestructura el pie sobre `bg-ink` con el ícono naranja solo a la izquierda (sin texto `"cartio"`), 3 columnas sin numeración (`Sobre nosotros`, `Descubrí`, `Contacto` con bloque informativo de PWA instalable), línea divisoria horizontal y barra inferior con copyright a la izquierda y 3 enlaces legales horizontales a la derecha (`RN-27`, Ley 25.326).

## [0.2.0-beta.15] - 2026-12-29

### Cambiado
- Alineación del panel del dueño, unificación de cuenta/perfil y navegación global (`#404`):
  - `AreaSelectorDialog`: se quita el rectángulo contenedor extra alrededor de "Usar mi ubicación aproximada".
  - `RoleBadge`, `AccountMenu` y `/perfil`: se quita el subrayado de la etiqueta de rol, se mueve de la barra horizontal de `TopNav` debajo del nombre dentro de `AccountMenu`, y `accountAccessItemsFor` unifica nombres, orden e íconos entre `AccountMenu` y `/perfil` (`RN-22`, `RN-27`).
  - `AppShell`, `TopNav`, `SideNav`, `AppFooter` y `AuthShell`: el navbar y el pie se muestran en todas las vistas (manteniendo `FlowHeader` en celular solo en `/escanear` y `/mi-qr`, ocultando `TopNav` en `/caja` durante una entrega de canje en curso por `RN-07` y omitiendo el pie solo en `/caja`, `/escanear` y `/mi-qr`), con altura sincronizada por `--top-nav-height`, sin logos duplicados y con `.no-print` para no ensuciar la exportación PDF de métricas.
  - `OwnerPanelShell` y `SideNav`: el encabezado del panel del dueño muestra `MerchantLogo` y el nombre del comercio (sin el subtítulo "Panel del dueño"), y "Cambiar de comercio" / "Volver a mi perfil" pasan a enlaces enmarcados con íconos alineados al sistema de diseño.
  - Formularios de dueño y admin: rango de precio legible en pesos (`formatPriceRangeText`), `PageHeader`, `Banner`, `Badge`, inputs estilizados, casillas `accent-blue` y botones de carga propios sin `<input type="file">` crudo visible.
  - Estados de carga: se reemplazan los textos `"Cargando …"` visibles por componentes `<Skeleton>` con `aria-busy="true"` y texto `sr-only`.

## [0.2.0-beta.14] - 2026-12-28

### Agregado
- Rediseño del navbar (`TopNav`, `#400`): píldora de zona aproximada en memoria (`RNF-09`, visible en celular y escritorio) con modal `AreaSelectorDialog` (12 zonas de Corrientes, selector de radio `1/2/5/10 km`, mapa Leaflet con círculo de área y GPS aproximado sin direcciones exactas), navegación por rol (`topNavigationFor`, `RN-27`) con scroll-spy para visitantes, botón `Crear cuenta` y menú desplegable `AccountMenu` con cierre de sesión.

### Cambiado
- Portada con sesión (`#400`): se elimina la botonera duplicada de `AuthenticatedWelcomeStrip` porque los accesos del rol pasan al navbar (`TopNav`).

## [0.2.0-beta.13] - 2026-12-28

### Agregado
- Buscador textual de comercios (`q`) en `GET /api/v1/merchants`, `GET /api/v1/merchants/map`, `POST /api/v1/merchants/nearby` (con límite de 60 pedidos/min por IP y redacción `RN-42` en logs) y `MerchantFiltersBar`, reutilizando los índices de búsqueda y trigramas existentes sin migraciones de BD (`#396`).

### Cambiado
- Portada y `/ingresar` (`#396`): `"Explorá tu barrio"` pasa a `"Explorá tu zona"`, el botón `"Comercios"` ahora despliega `"Ver en lista"` / `"Ver en mapa"` eliminando la barra duplicada embebida, `/ingresar` incorpora `CategoryLeadersShowcase` en el panel lateral (`liveShowcase`), se quitan los botones finales de `RolesComparisonSection` y el enlace `"Ver todos →"` en `"Mejor puntuados"`.

## [0.2.0-beta.12] - 2026-12-28

### Agregado
- Fase 1 del rediseño UI/UX editorial: escenario dual a sangre (`orange` con arte lineal de cocina + `ink` con `CategoryLeadersShowcase` desde `GET /api/v1/merchants/category-leaders` — excepción editorial de RN-15, RN-14, RN-24, RN-40, RN-41), cinta de categorías de la BD con botón de pausa accesible (WCAG 2.2.2), `DiscoveryHubSection` unificando `Comercios` (`Lista | Mapa`) y `Platos` (`?mode=platos`) con filtros estandarizados (`GET /api/v1/menu-items`, RN-14, RN-15, RN-24, RN-26, RN-40, RN-41), riel editorial continuo de sellos y canjes con podio real top 3 (`StampAndPodiumBand`), roles (`RolesBand`), `MerchantCtaBand` a sangre, página `/quienes-somos`, paralaje y reveals con `gsap` + `ScrollTrigger` (`prefers-reduced-motion`), assets editoriales propios `.jpg` con provenance, pie de página oscuro de 4 columnas indexadas (sin logo, wordmark gigante ni barra inferior) y mejoras en `/comercios/[slug]` (portada con paralaje, anclas `#plato-<id>` y badge para platos destacados).
- Fase 2 del rediseño UI/UX (App Cliente y conversión): `AuthShell` dividido editorial en escritorio con arte propio o `liveShowcase` (`CategoryLeadersShowcase`) para `/ingresar`, `/registrarse`, `/demo` (grilla de 3 columnas) y `/sumar-comercio`; resumen real `<dl>` y sombra `lime` en `/mis-sellos`; anillo radial SVG de renovación en `/mi-qr`; ticket troquelado con barra de tiempo en `/canjes/[redemptionId]`; badge mono en `/favoritos`; íconos y hover en `/perfil`; y encabezado de alto contraste `ink`/`lime` en el panel del asistente.
- Fase 3 del rediseño UI/UX (Operación): `SideNav` sticky con contexto en `sunken`; `OwnerPanelShell`, `OwnerMerchantPicker` con tarjetas interactivas y `AdminShell` con navegación móvil en chips; encabezado `ink`/`orange` y `"Salir"` destacado en `/caja`; y tablas enmarcadas, `PageHeader`, `Banner`, `EmptyState` y paginación con `Button` en `/admin/comercios` y `/admin/denuncias`.

### Cambiado
- Actualización de dependencias de producción (`#391`: `@tanstack/react-query` 5.108.4, `barcode-detector` 3.2.5, `lucide-react` 1.82.0) y de desarrollo (`#390`: `vitest` 5.1.2, `msw` 3.0.8, `lint-staged` 17.6.2, `eslint-config-prettier` 10.1.9, `@types/node` 26.6.11, `@types/react` 19.3.3, `@types/leaflet` 1.9.23).

## [0.2.0-beta.11] - 2026-12-27

### Agregado
- Tablero ampliado de estadísticas y OKRs del comercio en `/panel/[merchantId]/metricas` (100 % OLTP, sin OLAP ni pipelines): 6 pestañas (`Resumen y OKRs`, `Horarios y caja`, `Clientes`, `Fidelización`, `Menú y diagnóstico`, `Visitas recientes`), filtros combinables en URL hasta 366 días, anomalías MAD, heatmap 7×24, cohortes, radar, embudos, box-plot de gasto y clientes anonimizados (`Cliente #N`).
- 8 endpoints bajo `/api/v1/merchants/:merchantId/metrics/{overview,operations,customers,loyalty,diagnosis,goals,export}` con `Cache-Control: no-store`, rate limits dedicados y tabla `merchant_okr_targets` + 6 índices (migración `0016`; aplicar migración y habilitar RLS en Supabase antes de desplegar la API nueva).
- Exportación de informes en Excel `.xlsx` multi-hoja en el navegador (`write-excel-file`), CSV/JSON por sección, JSON completo y vista imprimible PDF de las 5 secciones completas con todos sus gráficos SVG.

## [0.2.0-beta.10] - 2026-12-26

### Agregado
- Pantalla "Sesiones" en el perfil (`#382`, HU-30): muestra dónde está abierta la cuenta (navegador, sistema y fechas) y deja cerrar una sesión o todas las demás. En una cuenta de demo se ve solo la propia.
- La API suma `GET /api/v1/me/sessions`, `DELETE /api/v1/me/sessions/:sessionId` y `POST /api/v1/me/sessions/revoke-others`; el inicio de sesión y la renovación guardan el navegador, que la baja borra (RN-23).

### Cambiado
- El precio de los comercios se muestra sin los signos `$` en la tarjeta, el mapa y la ficha: queda "Hasta $15.000 por persona", que en las tarjetas va en su propio renglón (`#381`).

## [0.2.0-beta.9] - 2026-12-25

### Agregado
- Etiqueta con el rol de la sesión (`#369`, RN-27): Cliente, Dueño, Empleado o Admin, junto al avatar y en el perfil; la de dueño y la de empleado llevan a su panel o al Modo caja.
- La tarjeta del mapa muestra el rango de precio del comercio (`#372`).

### Corregido
- La tarjeta y la ficha del comercio muestran cuánto significa el rango de precio (por ejemplo, "$$ hasta $15.000 por persona"), no solo los signos.

### Cambiado
- Todos los platos del seed tienen descripción (`#370`, RN-30). Se ve en cada entorno después de volver a correr el seed y el backfill de embeddings.

## [0.2.0-beta.8] - 2026-12-25

### Seguridad
- El acceso rápido de demo ya no permite entrar como administrador (`#368`, RN-27): `POST /api/v1/auth/demo-login` responde 400 a `role: 'admin'` y `/demo` muestra solo cliente, dueño y empleado.

## [0.2.0-beta.7] - 2026-12-24

### Agregado
- Herramientas personales del agente: favoritos, sellos y recompensas (`#334`, RN-06, RN-24, RN-30, RN-42, RN-44, HU-11): `my_favorites` y `my_stamps` (11 herramientas) y `scope: 'mine'` en las búsquedas ("algo vegano en mis favoritos", "¿dónde me falta poco para una recompensa?", "¿qué sellos se me vencen?"). El id del cliente sale solo de la sesión (los esquemas no tienen campo de cliente; un `customerId` en los argumentos se rechaza) y solo se leen datos de esa persona y de comercios activos; "mis comercios" son los favoritos activos más los comercios con sellos vigentes. La tarjeta muestra el avance (`signals.stampProgress`: "Tenés 3 sellos: te faltan 2 sellos para Café gratis · 1 por vencer"). Sin favoritos ni sellos, abstención con texto fijo (`reason: 'no_personal_data'`); la relajación nunca saca `mine`; desde que se lee un dato personal se excluyen los proveedores que entrenan. Contrato aditivo en `@cartio/shared` (`ASSISTANT_TOOL_NAMES`, `scope`, `stampProgress`, mensaje y `reason` de la abstención): **desplegar primero `apps/web` y después `apps/api`**. Sin migraciones. El eval de cobertura suma la dimensión `personal` (7 preguntas, 278 en total, oráculo con los favoritos y sellos vigentes del cliente de demo); su medición queda para el cierre del spec.
- Datos libres vectoriales del cliente (`#328`, RN-43, RN-42, RN-30, HU-28): además de las preferencias con clave cerrada, el asistente guarda frases cortas sobre los gustos (`kind = 'fact'`, máximo 160 caracteres) en `assistant_memories` con `embedding vector(384)` y búsqueda exacta por cliente (sin índice vectorial). Migración `0015_assistant_memory_facts.sql` (**aplicar migración en Supabase antes de desplegar la API nueva**): `key` pasa a ser opcional, suma `embedding` e `importance` y nuevos checks por tipo. Conciliación por similitud con umbrales calibrados con pares etiquetados (`eval:memory-facts`): casi idéntico refresca, contradicción explícita modifica, sin parecido agrega; el modelo solo ve referencias cortas (`m1`…), nunca ids; se descartan instrucciones, terceros, salud y datos personales; retención por puntaje (importancia, recencia con vida media de 30 días y uso) con tope de 20; los mismos controles que `#327` (consentimiento, pantalla "Otras cosas que recuerdo", borrar de a uno o todo, baja de cuenta) y la respuesta dice "Tuve en cuenta lo que me contaste" (`appliedFacts`). 8 casos `f01`–`f08` en `eval:assistant` con `EVAL_FACTS=on|off`; **la medición contra solo preferencias queda para el cierre del spec**. **Desplegar primero `apps/web` (Vercel) y después `apps/api` (Render).**
- Repreguntas en lenguaje natural, ambigüedad confirmada por el servidor y relajación de restricciones del asistente (`#333`, RN-30, RN-31, RN-40, RN-42): el modelo propone la ambigüedad y el servidor la confirma (`assistant-clarification.rules.ts`: entidad con varios candidatos, monto dudoso, cercanía sin ubicación, conflicto, falta de contexto y pedido vago) con tres dimensiones nuevas (`entity`, `price_amount`, `place`) y una pregunta libre opcional que solo se muestra si pasa un filtro de salida (largo, una línea con `?`, sin enlaces ni instrucciones, sin datos personales); relajación determinista del servidor (`assistant-relaxation.rules.ts`, hasta 3 intentos en orden fijo, sin tocar dietas, exclusiones ni entidades nombradas) con la lista cerrada `relaxed` y un mensaje fijo; `opensAt` ("Abre hoy a las 20:00") para comercios cerrados; criterios con zona y exclusiones; chips nuevos y "Usar mi ubicación" en la web; y eval de cobertura con preguntas por tipo de ambigüedad, casos de relajación y métricas por tipo. **Sin migraciones de base de datos; desplegar primero `apps/web` (Vercel) y después `apps/api` (Render).**
- Memoria de preferencias del cliente, opcional y con claves cerradas (`#327`, RN-43, RN-30, RN-40, RN-42, HU-28): tablas `assistant_memory_settings` y `assistant_memories` (migración `0014_assistant_memories.sql`: **aplicar migración y habilitar RLS en Supabase antes de desplegar la API nueva**), claves `diet`, `avoid`, `budget`, `area`, `likes_type`, `dislikes_type` y `occasion_default` (los valores se validan por clave: `avoid` es un término acotado que la persona nombró en su pregunta, `area` y los tipos salen del catálogo; `likes_type` se guarda pero todavía no pesa en el ranking), clasificación por reglas del servidor de lo que propone el modelo (frase en la pregunta, descarte de lo momentáneo, de datos personales y de negaciones deducidas), preferencias deducidas pendientes hasta repetirse otro día, vencimientos de 90/30/14 días y tope de 20 con limpieza en la próxima escritura; con la memoria activada se mezclan en la búsqueda (la pregunta actual manda), se evita el caché de planes y los proveedores que entrenan, y la respuesta dice "Tuve en cuenta que …" (`appliedPreferences`). Endpoints `GET/PUT/DELETE /api/v1/assistant/memories`, sección en `/perfil`, política de privacidad al día (datos de salud sensibles, Ley 25.326) y borrado al apagar la memoria o darse de baja. 4 casos de memoria en `eval:assistant` (corrida manual con `LLM_API_KEY`). **Desplegar primero `apps/web` (Vercel) y después `apps/api` (Render).**
- Herramientas del agente sobre el catálogo completo y ranking multicriterio determinista (`#332`, RN-15, RN-24, RN-26, RN-30, RN-31, RN-40, RN-42): reemplaza las 4 herramientas previas por 9 de solo lectura (`search_dishes`, `search_merchants`, `search_review_insights`, `get_merchant_details`, `get_menu`, `compare_merchants`, `find_rewards`, `resolve_place`, `list_vocabulary`) respetando límites de módulos (`redemptions-assistant.service.ts`, `assistant-catalog.service.ts`, ADR 0008); búsqueda híbrida (`search_tsv` con expansión de sinónimos desde `DEFAULT_SEARCH_SYNONYMS`, trigramas y `pgvector` en `menu`, 2 canales en `merchants`/`reviews`, fusionados con RRF) con filtros duros y exclusiones en SQL más criterios agregados sobre `merchant_insights_for_redaction`; ranking multicriterio determinista en el servidor (`assistant-ranking.rules.ts`, 7 rasgos normalizados modulados por `soft` y cláusulas explícitas de `sort`); ampliación a 17 motivos verificables (`ASSISTANT_HIGHLIGHTS`) con respaldo en `signals` y criterios extendidos en API y PWA (`apps/web`); y topes de bucle (`stopWhen` compuesto por `MAX_TOOL_ROUNDS = 5` y `MAX_LOOP_TOKENS = 12_000`, más `MAX_TOOL_CALLS = 8` en el ejecutor), permitiendo búsqueda por `placeSlug` sin exigir GPS y fallando cerrado ante zonas inexistentes. **Sin migraciones de base de datos; desplegar primero `apps/web` (Vercel) y después `apps/api` (Render).**
- Comprensión de la consulta y especificación estructurada de búsqueda del asistente (`#331`, RN-30, RN-40, RN-42): nuevo contrato `AssistantQuerySpec` (`assistantQuerySpecSchema` en `@cartio/shared`) con restricciones `hard`, exclusiones `exclude`, preferencias `soft`, orden `sort` y ambigüedades; prompt dinámico sanitizado y delimitado construido desde `AgentVocabulary` (`#325`); tabla `search_synonyms` (migración `0013_search_synonyms.sql`: **aplicar migración y habilitar RLS en Supabase**) con 56 sinónimos locales curados en el seed; normalización determinista de modismos, precios informales en ARS (`lucas`, `mil`, `k`, `gamba`) y momentos relativos (`RN-40`), con limpieza de campos resueltos por servidor y descarte validado de valores fuera del vocabulario (`assistant.query_spec_dropped_values` sin texto libre); vinculación de entidades activas con `pg_trgm` + `f_unaccent` (re-ejecutada en vivo ante aciertos de caché); migración completa del bucle, explicaciones, presentación (conservando términos dietarios en `query` hasta `#332`) y caché semántico (`#326`, sin cachear IDs vinculados ni especificaciones con `ambiguity`) reemplazando `assistant-plan.*`; y métricas de precisión/recall por campo en `eval:coverage`.
- Caché semántico de planes del asistente con `pgvector` (`#326`, RN-30, RN-42, RN-45): tabla `assistant_plan_cache` (migración `0012_assistant_plan_cache.sql`: **aplicar migración y habilitar RLS en Supabase**) para reutilizar planes validados (`assistantPlanSchema`, versión ligada a `ASSISTANT_PLAN_PROMPT` y `REDACTION_VERSION`) sobre preguntas independientes ya anonimizadas; búsqueda en dos pasos (coincidencia exacta normalizada sin embeber y similitud coseno HNSW con `Xenova/multilingual-e5-small`, umbral calibrado `0.935` y guardia determinista de polaridad/modificadores críticos), evaluación en vivo de herramientas y ubicación (`RN-30`), limpieza sin cron en cada escritura, degradación segura a `miss` sin romper consultas (`assistant.plan_cache_failed`), `planCacheStatus` en métricas/logs y script `eval:plan-cache`.
- Cadena de proveedores gratuitos del asistente con cambio automático (`#324`, RN-31, RN-42, RN-44): configuración validada (`ASSISTANT_PROVIDER_CHAIN`, claves y topes diarios por proveedor, omitiendo entradas sin clave y bloqueando proveedores con `needsCard: true`), carga dinámica de adaptadores de AI SDK (`assistant-providers.registry.ts`), tabla `assistant_provider_state` (migración `0011`: **aplicar migración y habilitar RLS en Supabase antes de desplegar la API nueva**) con escrituras atómicas en fecha UTC para conservar pausas tras reinicios de Render, clasificación de `429` (por minuto vs cuota diaria hasta reset acotado o medianoche UTC), `401`/`403`/`404` hasta medianoche UTC, `5xx`/timeout y `400`/`422` sin cambio, `AssistantProviderChainService` integrado por llamada al bucle de AI SDK (`#323`) respetando capacidades (`responseFormat: 'text'` + Zod cuando `jsonMode: false`) y privacidad (`trainsOnData` cerrado por defecto en `false`), tope diario por proveedor sin bloqueo global previo y `503 assistant_server_busy` si toda la cadena queda agotada.
- Catálogo completo del agente (`#325`, RN-15, RN-26, RN-30, RN-42): suma la tabla `places` (12 zonas y puntos de referencia de Corrientes capital en el seed con atribución ODbL) y las funciones/vistas SQL sin crons `merchant_insights` y `menu_item_insights` (migración `0010_agent_catalog_places_and_insights.sql`), filtrando comercios activos, productos no archivados, recompensas activas y reseñas publicadas anonimizadas con la versión vigente (`REDACTION_VERSION`). Agrega en `@cartio/shared` los esquemas estrictos con tope de bytes y `STATIC_AGENT_VOCABULARY` con alias, y en `apps/api` el servicio `assistant-catalog.service.ts` para `insights`, lugares y vocabulario completo (`AgentVocabulary`), listo para conectarse al agente en `#331`/`#332`.
- Anonimización de los textos libres (`#322`, RN-42, HU-29): un módulo puro en `@cartio/shared` tacha mail, teléfono, documento, tarjeta, enlace, usuario, dirección y nombre. Las reseñas, los platos reseñados y las respuestas guardan el original y una versión anonimizada, que es la única que ven el público, el dueño, el asistente, los embeddings y la búsqueda por palabras; una fila sin anonimizar con la versión vigente no se muestra. La pregunta al asistente se anonimiza antes de la cuota, el plan y el proveedor, y los logs no registran texto libre. Migración `0009`: columnas nuevas y `search_tsv` recreada; al arrancar, la API reprocesa sola lo pendiente (`npm run backfill:redaction -w apps/api` lo hace a mano). Es de mejor esfuerzo, no una garantía de anonimato.
- Eval de cobertura del asistente (`#330`): 251 preguntas sobre las 19 variables del catálogo, un oráculo calculado desde el seed, puntaje por restricciones, hit@3, repreguntas y abstenciones, el subconjunto `smoke` y `npm run eval:coverage -w apps/api`. Línea de base en `docs/eval/assistant-baseline.md`.

### Cambiado
- Bucle del asistente con AI SDK (`#323`): `generateText` con herramientas en lugar del SDK `openai` y un bucle a mano. El plan, las reglas (RN-30, RN-31, RN-42), las tarjetas, el SSE, los prompts y las variables `LLM_*` no cambian. El modelo de respaldo y el tope de 8 s por llamada pasan a un middleware, y se da de baja la dependencia `openai`. La memoria en Render se mide después del deploy.
- Política de privacidad al día con la anonimización (`#345`, RN-42): `/terminos-y-privacidad` ya no dice que no se detectan datos personales; explica qué se tacha, quién ve el original y quién la versión anonimizada, y que es un esfuerzo razonable, no una garantía.
- Skills y documentos del asistente al día con el spec 19: `agentic-rag` reescrita para AI SDK (bucle con `generateText`, esquemas relajados, `responder`, errores de proveedor) con una referencia nueva de cadena de proveedores, anonimización, caché de planes y memoria; ajustes en `pgvector-retrieval`, `web-compliance-readiness` y las skills de API y capas; `docs/stack.md` con las dependencias de AI SDK y `docs/sad.md` con la migración en curso.
- Prueba técnica de AI SDK y proveedores (`#321`): ADR 0015 (AI SDK sin LangChain, registro de proveedores, Groq principal con `gpt-oss-120b` y `gpt-oss-20b`, OpenRouter de respaldo), ADR 0006 reemplazado en parte, corredor del eval con AI SDK (`EVAL_RUNNER=ai-sdk`, `EVAL_MAX_RETRIES`) y medición de memoria. Medido: Groq da 100 pedidos por día con `gpt-oss-120b`.
- Plan del asistente agéntico (`#320`): `docs/plans/2026-12-20_ai-agent.md` define el spec 19 (AI SDK, catálogo completo de datos, comprensión de la consulta, ranking, repreguntas, cadena de proveedores gratuitos, memoria y anonimización) y sus 14 tickets. Solo documentación.
- Documentación del modo portfolio (`#318`): `docs/deployment.md` explica cómo dejar la API de producción siempre despierta dentro del plan gratuito de Render (suspender `cartio-api-dev`, monitor externo sobre `/api/health/ready`, control de las 750 horas), cómo volver al modo normal y qué no garantiza.

### Corregido
- Llamadas a herramientas rechazadas por el proveedor (`#360`, RN-30): con un solo criterio, el modelo mandaba `sort` o `soft` como objeto y Groq rechazaba la llamada con un 400 `tool_use_failed`, lo que obligaba a reintentar con el modelo de respaldo. El esquema del modelo acepta el objeto suelto y el servidor lo envuelve en un arreglo antes de validar; el Zod de las herramientas no cambia. El eval de cobertura aclara que su runner por defecto es el asistente de producción y que `EVAL_RUNNER=ai-sdk` es la prueba técnica de #321.
- Abstenciones con resultados válidos (`#360`, RN-30): el modelo respondía `answerable=false` aunque la búsqueda del servidor había traído resultados que cumplían (4 de 5 en la sonda del eval). Ahora el servidor muestra hasta 3 de esos resultados en su orden, con una guarda de palabras clave para no presentar vecinos semánticos de algo que no existe en el catálogo.
- Fallas del `smoke` del asistente (`#360`, RN-30): las búsquedas solo con filtros ("que acepte transferencia", "algo abierto ahora") ya no mandan la pregunta como texto y dejan de volver vacías; los sinónimos valen en plural ("postres") y se suman "restaurante" y "café" como tipo de comercio, con el catálogo base siempre presente; la respuesta del servidor cuenta las exclusiones como criterio y acepta "pizza" dentro de "Prepizza"; el eval reintenta un 429 hasta 5 veces y, desde el segundo reintento, espera la ventana por minuto completa antes de cortar.
- Categorías y lugares descartados en la comprensión (`#360`, RN-30): el vocabulario se recortaba al tope del prompt (6 KB) también para validar, y dejaba afuera categorías reales ("Postres") y todos los lugares; ahora el prompt sigue recortado y la validación usa el catálogo completo (hasta el tope general del agente, con aviso si se corta).

## [0.2.0-beta.6] - 2026-12-20

Solo documentación: sin cambios de código, de la API ni de la base de datos.

### Cambiado
- Documentación de qué corre en el servidor y qué en el navegador (`#314`): `apps/web/README.md` suma una sección con una tabla y los números medidos (36 de 37 `page`/`layout` son Server Components, 3 Server Actions) y corrige la descripción vieja que decía que el servidor no traía datos; el README raíz la referencia y el ADR 0013 marca lo que reemplazó el ADR 0014.

## [0.2.0-beta.5] - 2026-12-20

Sin migraciones ni cambios en la API: solo se despliega la web (Vercel).

### Cambiado
- Los formularios de contraseña envían con Server Actions y `useActionState` (`#310`, ADR 0014): pedir el enlace de recuperación (`requestPasswordRecovery`) y definir la contraseña con el enlace del mail en `/recuperar-contrasena`, `/definir-contrasena` y `/verificar-email` (`setPassword`). React Hook Form sigue validando en el navegador; el servidor vuelve a validar con los esquemas compartidos, elige la ruta de la API a partir de un valor cerrado, reenvía la IP del cliente (`RNF-08`) y, al guardar la contraseña, borra las cookies de sesión (`RN-20`, `RN-22`). **Verificar en `cartio-dev` que el límite por IP de `/recuperar-contrasena` cuenta por dispositivo antes de pasar a producción.**

## [0.2.0-beta.4] - 2026-12-20

Sin migraciones en la base de datos. **Desplegar primero la API (Render) y después la web (Vercel)**: la web nueva redirige al login si falta la cookie indicadora que emite la API nueva (ADR 0014).

### Agregado
- Recompensa destacada en las tarjetas de los listados públicos (`#296`, `RN-26`): `GET /api/v1/merchants` y `POST /api/v1/merchants/nearby` resuelven en lote sin N+1 (`loadFeaturedRewardsByMerchant`) la recompensa activa de menor costo en sellos cuyo producto del menú no está archivado, y `MerchantCard` la muestra como badge `reward` (`"N sellos · <recompensa>"`).
- Landing para visitantes en `/` (`#296`, `RNF-05`): cuando no hay sesión iniciada se muestran el Hero compacto con un cartón de sellos ilustrativo y accesos directos a `/demo` (cuando `NEXT_PUBLIC_DEMO_MODE=true`), `#comercios` y `/sumar-comercio`, la banda `"Cómo funciona Cartio"` y la banda `"¿Tenés un comercio gastronómico?"`; con sesión iniciada o mientras verifica se mantiene el acceso directo al directorio `Comercios`.

### Corregido
- Arranque en frío de Render (`#300`, `RNF-10`): con la API dormida, el primer pedido tardaba más de 60 s y la web se rendía a los 45 s, así que la app publicada no cargaba los comercios. Los reintentos pasan a un presupuesto de 90 s (hasta 12 intentos), con espera máxima de 15 s entre intentos, y el aviso ahora dice `"Estamos despertando el servidor… Puede tardar cerca de un minuto."`. Se agrega el runbook del 502 en `docs/deployment.md`.
- Ping anti-arranque-en-frío (`#300`): un workflow de GitHub Actions llama a `/api/health/ready` cada 10 minutos, de 08:00 a 24:00 de Argentina (mejor esfuerzo), para que la API de producción no duerma en horario de uso.

### Seguridad
- Protección de rutas con sesión en el servidor (`#301`, ADR 0014): la API emite junto con la cookie de refresh una cookie indicadora sin secretos (`__Host-cartio-session`, `HttpOnly; Secure; SameSite=Lax; Path=/`, misma duración que la sesión), y `proxy.ts` redirige con `307` a `/ingresar?next=<ruta>` las pantallas con sesión (`/mis-sellos`, `/mi-qr`, `/escanear`, `/favoritos`, `/canjes`, `/perfil`, `/resenas`, `/caja`, `/panel` y `/admin`) si falta. La borran el logout, la baja de la cuenta, el reset de contraseña, la verificación de email y un refresh con `401`. Es un chequeo optimista: `RequireSession` y la API siguen decidiendo. `route-protection.test.ts` falla si una pantalla con `RequireSession` queda sin cubrir. **Desplegar primero la API (Render) y después la web (Vercel).** Quien tenía la sesión abierta antes del despliegue ve el login una vez en la primera navegación completa a una ruta privada.

### Cambiado
- Listados desde el servidor (`#302`, ADR 0014): `/` y `/comercios/[slug]` precargan en un Server Component la primera página del listado, o el perfil, el menú y las reseñas, y las hidratan en TanStack Query, así las tarjetas y la ficha ya vienen en el HTML. Si la API tarda más de 2 s o está dormida, la pantalla pide los datos desde el navegador con el aviso de siempre (RNF-10).
- `/sumar-comercio` envía con un Server Action y `useActionState` (`#302`): valida en el servidor con el mismo esquema, reenvía la IP del cliente a la API para el límite de 3 solicitudes por hora (`RNF-08`) y funciona sin JavaScript. `next.config.ts` limita el cuerpo de los Server Actions a 20 kB. **Verificar en `cartio-dev` que el límite por IP sigue contando por dispositivo antes de pasar a producción.**
- README › Estado (`#299`): refleja el MVP desplegado en beta (`v0.2.0-beta.3`), con los enlaces de producción y de prueba, los datos de demo y el aviso del arranque en frío de la API en Render.
- Barra superior de escritorio (`TopNav`) para visitantes con accesos directos a `"Sumá tu comercio"` y `"Probar demo"` (condicional a `NEXT_PUBLIC_DEMO_MODE=true`), y pie común (`AppFooter`) renovado en 4 columnas con identidad de Cartio y las secciones `Explorar`, `Comercios y demo` y `Legal y contacto` (`#296`, `RNF-05`).

## [0.2.0-beta.3] - 2026-12-17

Sin cambios ni migraciones en la base de datos. Para habilitar en producción las dos novedades, configurar `DEMO_MODE=true` y `ADMIN_CONTACT_EMAIL` en Render (`cartio-api`) y `NEXT_PUBLIC_DEMO_MODE=true` en Vercel (`Production`).

### Agregado
- Formulario público `/sumar-comercio` para solicitar el alta manual de un comercio sin agregar tablas a la base (`#291`, `RNF-08`, `RNF-09`): `POST /api/v1/merchants/onboarding-requests` valida con Zod estricto, limita a 3 envíos por hora por IP, escapa HTML y envía el pedido por mail en segundo plano a `ADMIN_CONTACT_EMAIL` (`202 Accepted`; `503 onboarding_unavailable` si falta configurar), sin persistir ni loguear datos personales. En la web, `/ingresar`, `/registrarse` y el pie común enlazan a `/sumar-comercio` (con prellenado de nombre y email si hay sesión iniciada).
- Acceso rápido de demo por rol en un clic (`#290`, `RNF-08`, `RN-27`): cuando `DEMO_MODE=true` en la API y `NEXT_PUBLIC_DEMO_MODE=true` en la web (apagados por defecto), `/ingresar` y el pie enlazan a `/demo`, donde se puede entrar en un clic como `Cliente`, `Dueño de comercio`, `Empleado (Modo caja)` o `Administrador` mediante `POST /api/v1/auth/demo-login`. El servidor resuelve únicamente una lista cerrada con los 4 correos `.invalid` del seed, valida el rol global, aplica rate limit de 20 intentos cada 15 minutos por IP y emite una sesión real (JWT + cookie HttpOnly) sin exponer contraseñas.

## [0.2.0-beta.2] - 2026-12-16

### Agregado
- El asistente permite activar la ubicación aproximada con permiso previo (#279, RNF-09). El panel explica para qué sirve antes de pedir el permiso del navegador, redondea a ~100 m solo en memoria de la pestaña (sin guardar ni loguear) y habilita el chip `"Cerca mío"`. Con ubicación activa, las tarjetas muestran la distancia aunque la pregunta no filtre por cercanía; si el cliente niega el permiso o falla el GPS, el asistente sigue funcionando igual y, cuando una pregunta pide cercanía sin ubicación, responde `"Necesito tu ubicación para buscar cerca tuyo"` en lugar de abstenerse sin explicar. **Desplegar:** primero la web (Vercel) y después la API (Render).
- El asistente mantiene una conversación corta, repregunta y deja refinar la respuesta (#278). Recuerda las últimas 3 vueltas de la pestaña (solo en memoria; el servidor vuelve a validar cada id y trata el contexto como dato). Si la pregunta es muy abierta ("algo para comer") repregunta con 2 a 4 opciones cerradas que se muestran como chips, y debajo de cada respuesta ofrece "Más barato" y "Abierto ahora" ("Cerca mío" llega con la ubicación, #279). Límites nuevos (RN-31): una repregunta no descuenta de las 20 consultas, hay un tope de 40 pedidos por día y como máximo 2 repreguntas seguidas; la web avisa "Te quedan N consultas hoy" desde 5, y al llegar al tope diario de tokens del servidor (`ASSISTANT_DAILY_TOKEN_LIMIT`, 150.000 por defecto) responde "El asistente llegó a su límite de hoy" (503 `assistant_server_busy`) sin descontar. Cada cliente tiene además un tope de 25.000 tokens por día (429 `assistant_token_limit`), para que uno solo no agote el del servidor. El set de evaluación suma 7 casos de conversación (#103). **Desplegar en este orden:** aplicar la migración `0008_assistant_conversation` en cada base, después la web (Vercel) y por último la API (Render): una web vieja rechaza los campos nuevos de los eventos.
- Set de 35 preguntas del asistente y su medición con Groq real: `npm run eval:assistant -w apps/api` mide exactitud, abstenciones, tiempos, llamadas y tokens por tipo de pregunta, respetando los límites de la capa gratuita (#103, #276).
- Evaluación de la búsqueda del asistente: `npm run eval:search -w apps/api` mide Recall@5 y MRR de platos, comercios y reseñas sobre un set versionado de consultas (#275). Corre fuera del CI y necesita Docker y el modelo de embeddings local.
- Panel web de denuncias y reseñas ocultas para administrar la moderación y ocultar reseñas desde la ficha del comercio (#93, RN-16 y RN-25).
- Panel web para administrar comercios: listado, alta, edición, transferencia y cambio de estado (#92, HU-20 y HU-26). El listado administrativo agrega contadores; desplegar primero la API y después la web.
- Panel del dueño para responder y denunciar reseñas y consultar las métricas de los últimos 30 días (#91, HU-18 y HU-19).
- La API carga el modelo de embeddings al arrancar, en segundo plano, y completa sola los platos y reseñas con embedding pendiente (#266). La primera pregunta al asistente después de un despertar o un deploy ya no paga la carga del modelo, y el backfill manual queda solo para cargas grandes. `EMBEDDINGS_PRELOAD=false` lo desactiva.
- Mientras el asistente busca, la pantalla dice qué está haciendo de verdad (#264): "Buscando platos en los menús…", "Buscando comercios…", "Leyendo reseñas de clientes…" o "Revisando la ficha del comercio…". El evento `status` del SSE suma `tool` solo en la búsqueda, con el nombre de la herramienta que ejecuta el servidor (nunca texto del modelo, RN-30). Las tarjetas de la respuesta entran de a una, sin animación con movimiento reducido. Para desplegarlo: primero la web (Vercel) y después la API (Render).

### Cambiado
- El panel del asistente muestra el ícono de destellos junto al título `"Asistente de IA"` en el encabezado y amplía las sugerencias iniciales a 12 preguntas de ejemplo mostradas de a 3, con rotación automática cada 8 segundos en el estado vacío (pausando en hover/foco, respetando `prefers-reduced-motion` y con botón `"Otras ideas"`, #286).
- El asistente explica sus respuestas y ya no tira una respuesta entera por una cita mala (#277). Si una recomendación cita algo que no existe, se descarta solo esa y quedan las válidas; solo se abstiene si ninguna sirve. Arriba de la lista muestra con qué criterios buscó ("Busqué platos de menos de $ 10.000 abiertos ahora") y cada tarjeta dice por qué se recomienda ("Por qué: $ 8.500 · 4,6 en 5 reseñas · Abierto ahora · A 600 m"). El modelo elige los motivos de una lista cerrada y el servidor solo muestra los que tienen un dato verificado (RN-30). "Cerca" ahora ordena por distancia. **Desplegar:** primero la web (Vercel) y después la API (Render): una web vieja rechaza los campos nuevos del evento `reply`.
- El asistente entiende mejor lo que se le pide y cruza condiciones (#276). Primero planifica la pregunta (plato, comercio, reseñas, un comercio puntual o fuera de tema) y el servidor busca con filtros combinados en SQL: precio mínimo y máximo, categoría, orden (más barato, mejor puntuado), tipo de comercio, abierto ahora o en un día y hora ("el domingo a la noche"), rango de precios, servicios, medios de pago y puntaje mínimo. También encuentra un plato por su categoría ("hamburgesa"). Pasa a tres rondas y seis llamadas a herramientas (RN-31), y las preguntas fuera de tema se responden con una sola llamada a Groq. **Desplegar:** aplicar la migración `0007_category_search` en cada base antes de desplegar la API.
- El asistente encuentra lo que antes se le escapaba (#275). La búsqueda de platos, comercios y reseñas pasa a ser híbrida: por significado, por palabras (texto completo en español, sin tildes ni mayúsculas) y por trigramas para las faltas de ortografía, fusionados por relevancia. "milanesa", "milanesas", "Milanésa" y "milaneza" encuentran la milanesa, "fogon" o "pizeria" encuentran el comercio y una frase como "una heladería para ir con los chicos" ya no devuelve vacío. El Puntaje ajustado (RN-15) deja de ordenar antes que la relevancia y pasa a desempatar. Lo que no tiene relación con nada del sistema ya no devuelve resultados de relleno. En la evaluación con el seed de demo, el Recall@5 pasó de 36 % a 85 % y el MRR de 0,39 a 0,95. Para desplegarlo: primero las migraciones `0005` y `0006` (agregan las extensiones `unaccent` y `pg_trgm`, la función `f_unaccent` y columnas generadas con índices; no cambian datos) y después la API.
- El asistente deja de ser una pantalla y pasa a un panel que se abre desde un botón flotante abajo a la derecha, sin salir de lo que se está mirando (#269). En el celular es una hoja inferior alta; en escritorio, un panel flotante de 400 px que deja usar la página. La conversación sigue mientras dura la pestaña, aunque se cierre el panel o se cambie de pantalla. Las recomendaciones van en una lista vertical numerada, el progreso pasa a una línea gris con los pasos plegables y un resumen al terminar, y el botón de enviar es un ícono. "Asistente" sale de las barras de navegación y `/asistente` abre el panel sobre el listado. El visitante ve el botón y el panel lo invita a ingresar.

### Corregido
- El panel del asistente ya no corre su encabezado hacia arriba al enviar una pregunta (#271): el compositor se quedaba a mitad de la caja. El panel pasa a `overflow-clip`, que `scrollIntoView` no puede desplazar.
- El asistente ya no muestra "no disponible" cuando la respuesta final de Groq viene con `message` vacío o se queda sin tokens (#260). Se acepta `message` vacío (el servidor arma su propio texto), el paso final y la reparación piden `reasoning_effort: low`, suben los topes del paso final y la reparación, y un `400 json_validate_failed` se reintenta con el modelo de respaldo.
- En el celular, el compositor del asistente ya no tapa la conversación (#259): campo y botón van en una fila, el encabezado ocupa menos y al enviar la pantalla sube hasta la pregunta. La cancelación queda en la tarjeta pendiente y el ejemplo del campo pasa a "Plato, precio o zona".
- El panel del dueño ya no desborda en el celular: el perfil se ajusta al ancho de la pantalla y en el menú el nombre del producto ya no queda en una columna angosta (#258).
- La barra inferior del dueño pasa a cuatro lugares (Menú · Sellos · Caja · Más), con Empleados dentro de "Más", y en pantallas táctiles se oculta mientras se escribe para no tapar el botón del formulario (#258).
- El asistente ya no falla en la respuesta final cuando el modelo intenta seguir buscando (#256). El paso final recibe los resultados de las herramientas en un solo mensaje de datos, sin el historial de llamadas.
- Un `400 tool_use_failed` de Groq se reintenta una vez con el modelo de respaldo en lugar de mostrar "no disponible" (#256).
- El asistente ya no responde "no disponible" cuando el modelo omite un argumento opcional de una herramienta (#254). El esquema que se manda a Groq ya no exige los campos que tienen un valor por defecto (`near`, `openNow`, `limit`). Groq rechazaba esas llamadas con `400 tool_use_failed`.

## [0.2.0-beta.1] - 2026-12-14

Primera versión en producción (#206, Spec #204): `cartio-ar.vercel.app` desplegada desde `main`, con el mismo seed de demo que los otros entornos. Es una prerelease: el MVP sigue siendo la `0.2.0` (#108).

### Agregado
- Menú y programa de sellos en el panel del dueño (#89, HU-15 y HU-16). Gestión de categorías y productos con fotos, orden, disponibilidad y archivado. Edición de recompensas y vencimiento de sellos con las reglas RN-06 y RN-26.
- Pantalla privada del asistente (#102, HU-11): pregunta validada con Zod, progreso SSE real y respuesta final con tarjetas del servidor; abstención y errores con reintento manual; navegación para Clientes y visitantes, aviso de Groq y estados accesibles. No persiste conversaciones, no simula tokens ni muestra un contador de cuota no disponible.
- Bucle del asistente, cuota y SSE (#101, Spec #26):
  - `POST /api/v1/assistant/queries` para Clientes autenticados y verificados, con cuota persistente de 20 respuestas por día argentino, 3 por minuto y una consulta activa;
  - adaptador Groq con bucle acotado, validación Zod de argumentos y salida, fallback ante fallos transitorios no-429 y cancelación por deadline, desconexión y `SIGTERM`;
  - citas verificadas contra los resultados de las herramientas y tarjetas construidas por el servidor; salida inválida o sin evidencia produce abstención;
  - stream SSE con estados, heartbeat, backpressure y un único evento terminal; los errores anteriores al stream conservan su status HTTP y los posteriores se expresan como evento `error`.
- Panel del dueño: empleados y anulación de visitas (#90, HU-17, HU-25): panel lateral y, en el celular, barra inferior (con Menú y Programa de sellos en el mismo panel), alta y baja de empleados por email y visitas de las últimas 24 h con anulación con motivo. La API suma `since` y `lookupsRemaining` al equipo y el detalle de cada visita al historial del comercio, con `window=24h`.
- Panel del dueño para editar perfil, imágenes y horarios del comercio (#88).
- Selector de ubicación en el mapa (#98, spec #25): componente reutilizable `LocationPicker` (`next/dynamic` con `ssr: false`) con marcador naranja arrastrable, click en el mapa, campos numéricos Latitud/Longitud sincronizados y validados con `merchantLocationSchema` (6 decimales, RN-04), accesibilidad por teclado (RNF-05) y tests con `axe-core`, listo para integrarse en el alta del administrador (#92) y el perfil del dueño (#88).
- Mapa interactivo de comercios y "Cómo llegar" (#97, spec #25): vista de mapa con Leaflet, OpenStreetMap y agrupación de marcadores (`react-leaflet` + `react-leaflet-cluster`, cargado de forma diferida con `ssr: false` y CSS en `@layer vendor`), CSP actualizada para teselas OSM, barra "Lista | Mapa" (`?view=map`) en celular y vista dividida en escritorio, recarga del viewport al moverse respetando filtros, tarjeta flotante con "Ver ficha" y "Cómo llegar" (HU-03, HU-05).
- Entrega de canjes en Modo caja (#87): ingreso de código, vista previa, consulta de pendientes y confirmación de entrega con mensajes de error.
- Footer de la app (#187): logo, "Términos y privacidad", email de contacto y la aclaración de que es un proyecto del bootcamp, en las pantallas con navegación y arriba de la barra inferior del celular. No aparece en Mi QR, Escanear, el Modo caja ni el ingreso, y reemplaza el pie suelto del inicio.
- Herramientas del asistente (#100, Spec #26):
  - catálogo cerrado con cuatro herramientas internas (`search_menu_items`, `search_merchants`, `search_reviews`, `get_merchant`), argumentos estrictos con Zod y errores seguros;
  - búsquedas de productos y reseñas por pgvector usando `query: `, filtros de visibilidad en SQL y Puntaje ajustado de productos (RN-15);
  - búsqueda estructurada de comercios activos por nombre, tipo, horario y cercanía con PostGIS; la ficha devuelve hasta 50 productos disponibles;
  - los extractos de reseñas no incluyen datos del autor; no se agregan Groq, ruta HTTP, migraciones ni dependencias.
- Viewport del mapa en la API (#96, spec #25):
  - `GET /api/v1/merchants/map` con validación del rectángulo (`west`, `south`, `east`, `north`, tope `1°` por lado), operador espacial `&&` con `ST_MakeEnvelope` sobre el índice `ix_merchants_location`, filtros compartidos con el listado (`type`, `openNow`, `minScore`, `priceRange`, `tags`), orden por Puntaje ajustado (RN-15), `limit` (`1..200`, `100` por defecto), indicador `truncated` y `Cache-Control: public, max-age=60` sin sesión;
  - esquemas Zod `merchantMapQuerySchema`, `merchantMapPinSchema` y `merchantMapResponseSchema` en `packages/shared`, OpenAPI actualizado y tests de integración contra PostGIS real con verificación de `EXPLAIN`.
- Embeddings de productos y reseñas (#99, Spec #26):
  - `Xenova/multilingual-e5-small` `q8` se prepara en el `prebuild` de la API y se carga una sola vez bajo demanda; en runtime solo se permite leer la caché local ignorada por Git;
  - productos (`nombre + descripción + etiquetas`) y reseñas (`título + cuerpo`) se embeben después del commit con `passage: `, mean pooling y normalización; los cambios textuales invalidan el vector en la misma transacción y las tareas obsoletas no pueden escribirlo;
  - cola en memoria acotada y serial, con fallos recuperables mediante `NULL` y el comando `npm run backfill:embeddings -w apps/api -- --apply` (no ejecutado).
- Verificaciones locales rápidas (#230): separa los tests de `apps/web` en proyectos `node` (`vmThreads`, 22 archivos sin navegador en ~1,5 s) y `jsdom` (`forks` aislados), agrega `scripts/run-changed.mjs` (`lint:changed` y `format:changed`), suma `test:web:changed` y `test:api:unit` en `package.json`, y documenta la verificación en dos niveles en `AGENTS.md`, `CONTRIBUTING.md` y la plantilla de PR.
- Modo caja con el QR del comercio (#86): agrega "Cobrar con sello" en `/caja/[merchantId]` con QR rotativo cada 30 s, cuenta regresiva, polling cada 2 s con solapamiento de token anterior, confirmación "Sello sumado" con el nombre de pila del cliente y bloqueo ante pérdida de acceso.
- Selector de comercio y Modo caja con el QR del cliente (#85): los dueños y empleados verificados pueden elegir uno de sus comercios activos, escanear el QR y confirmar el sello después de ver el nombre de pila del cliente. Los comercios desactivados aparecen sin acceso a caja.
- Seed de demo grande y realista (#104, spec #27):
  - 30 comercios ficticios de Corrientes capital (6 por tipo), con direcciones y coordenadas reales, horarios, menús de 280 platos con precios de 2026 y 35 recompensas;
  - 42 personas (1 admin, 10 dueños, 6 empleados y 25 clientes, entre ellos `ana@`, `bruno@` y `carla@` del guion) y su historial: unas 1.070 visitas con sello (RN-01 a RN-09), canjes, unas 390 reseñas con fotos, respuestas del dueño y denuncias (RN-10 a RN-18, RN-25), y favoritos;
  - determinista (semilla fija, ids fijos, fechas relativas a ahora) y cargado en una transacción que verifica 37 reglas de negocio antes de confirmar;
  - el comercio B del guion queda a 43 m de Devlights (Junín 1250) y el A a 87 m, dentro de los 150 m de RN-04, y las reseñas, el asado y los comercios "Nuevo" que pide el guion no dependen de la fecha de la corrida;
  - 102 fotos de Unsplash (créditos en `assets/CREDITS.md`), 30 logos generados y 31 avatares ilustrados de DiceBear (CC0), que el seed sube al bucket `images` con `SEED_ALLOW_REMOTE=1`; antes de subir prueba la conexión y valida los archivos;
  - `ADMIN_SEED_PASSWORD` obligatoria y distinta de `DEMO_SEED_PASSWORD` en una base remota;
  - `docs/demo-data.md`: catálogo de las 42 cuentas por rol (con los comercios de cada dueño y empleado), los 30 comercios y qué probar con cada cuenta, y de dónde sale cada contraseña (nunca en el repo); un test avisa si el catálogo cambia y el documento no;
  - contra una base remota, además de `SEED_ALLOW_REMOTE=1` exige `SEED_CONFIRM_TARGET` con el destino, rechaza `NODE_ENV=production` y `?host=` en la URL, y solo sube fotos si el proyecto de Storage es el de la base (`seed-config.ts`, con test).
- Un solo flujo "Sumar sello" (#220): "Mis sellos" tiene un botón "Sumar sello" visible con y sin cartones (abre `/escanear` en el celular y `/mi-qr` en escritorio), y las dos pantallas comparten el título y el selector "Escanear | Mi QR". La barra inferior del celular deja de tener "Escanear" y "Mi QR". Sin cambios en las reglas ni en la API.
- Referencias del rango de precio (#190, Spec #22):
  - mapa `PRICE_RANGE_REFERENCES` en `apps/web/src/lib/merchant-labels.ts` con el gasto por persona de cada rango, tomado de `docs/data_model.md` (que sigue siendo la fuente): `$` hasta $8.000, `$$` hasta $15.000, `$$$` hasta $25.000 y `$$$$` más de $25.000;
  - los chips de "Rango de precio" de la hoja de filtros muestran el símbolo y la referencia ("`$$` · hasta $15.000") con la leyenda "Gasto por persona.", y su nombre accesible vuelve a ser el texto visible (WCAG 2.5.3);
  - el lector de pantalla lee "Rango de precio: hasta $15.000 por persona" en la tarjeta, en la ficha y en los chips removibles de la barra, en lugar de "2 de 4".
- Íconos de tipo de comercio, "Cerrado" y "Nuevo" (#189, Spec #22):
  - mapa único `MERCHANT_TYPE_ICONS` en `apps/web/src/lib/merchant-labels.ts` (`satisfies Record<MerchantType, LucideIcon>`): `restaurant` → `UtensilsCrossed`, `cafe` → `Coffee`, `ice_cream_shop` → `IceCreamCone`, `fast_food` → `Hamburger`, `bakery` → `Croissant`;
  - los chips de tipo de la barra y de la hoja de filtros llevan el ícono a la izquierda del texto, decorativo (`aria-hidden`), a 16 px; los badges lo llevan a 14 px, decisión documentada en `docs/design.md`;
  - la variante `closed` del `Badge` rinde el candado `Lock` automáticamente, en simetría con el punto `success` de la variante `open`;
  - "Nuevo" lleva `BadgePlus` en la tarjeta del comercio, en la ficha y en los productos del menú (`RN-14`); en la ficha, el estado cerrado de la línea de horarios muestra el candado en lugar del punto gris, conservando el punto verde para "Abierto".
- Canje en la web (#82):
  - botón `"Canjear"` (y `"Ver código de canje"` si ya existe un pendiente) en los cartones de `/mis-sellos`, con `Idempotency-Key`, desambiguación accesible para múltiples recompensas (`RN-26`) y respeto de `RN-22` y `RN-24`;
  - ruta privada `/canjes/[redemptionId]` (`noindex`, `<RequireSession>`, `RN-27`) con código grande de 6 dígitos (`"482 913"`, lectura dígito por dígito), cuenta regresiva `MM:SS`, actualización automática por polling y al vencer (`RN-07`), vista de canje entregado con cartón actualizado e historial `"Canjes"` (`RN-40`), cancelación con diálogo de confirmación y anuncios accesibles (`role="status"`).
- Mi QR según el artefacto (#207, Spec #23):
  - `/mi-qr` es un flujo a pantalla completa en el celular, con la barra "✕ Título" (`FlowHeader` y las barras de `AppShell`, que entraron con #208);
  - `/mi-qr` como `05b-mi-qr-mobile` y `05-sello-desktop`: tarjeta solo con el QR (232 px en el celular y 280 px en escritorio), temporizador `role="timer"` debajo y `Banner` info, con los textos de escritorio desde `md`; sin barra de progreso ni "Renovar ahora" (el QR se renueva solo, `RN-03`);
  - espera `05c-esperando-mobile` ("Ya me escanearon") y detección de la visita confirmada: `useVisitConfirmation` consulta `GET /me/visits?limit=1` cada 4 s y una visita creada después de emitido el QR pasa al éxito; el cliente solo lee, el sello lo suma el servidor (`RN-01`);
  - el éxito es el `05d` de #208, ahora en `VisitConfirmedView` y compartido por `/escanear` y `/mi-qr`, con el foco en el título.
- Denunciar reseñas en la ficha pública del comercio (#84): acción para clientes con email verificado, motivo validado de 5 a 500 caracteres, confirmación y mensajes específicos para denuncia repetida y límite diario de 10 denuncias.
- Cancelaciones automáticas de canjes por otras reglas (#59):
  - servicio transaccional `redemptions-cancellation` en el módulo `redemptions` (ADR 0008), eliminando accesos directos a `redemptions` desde `auth-deactivation` y `admin-merchants`;
  - `RN-08`: agregar un empleado (`POST /api/v1/merchants/:merchantId/staff`) o transferir la titularidad (`POST /api/v1/admin/merchants/:merchantId/transfer`) cancela los canjes pendientes del nuevo miembro en ese comercio conservando sus sellos, reseñas y canjes en otros comercios;
  - `RN-23` y `RN-24`: la baja del cliente y la desactivación del comercio delegan en `redemptions-cancellation` (con orden global `redemptions → stamps`);
  - en los tres casos (`RN-08`, `RN-23` y `RN-24`) se marcan primero los pendientes vencidos sin actualizar (`RN-07`) y se registran eventos `redemption.cancelled` post-commit con motivo (`member_added`, `customer_deactivated`, `merchant_deactivated`) sin exponer el código.
- Entrega de canjes en Modo caja en la API (#58):
  - contratos Zod compartidos en `packages/shared/src/redemptions.ts` para consulta de pendientes (sin exponer el código de 6 dígitos), vista previa por código y entrega en caja;
  - `GET /api/v1/merchants/:merchantId/redemptions/pending` y `POST /api/v1/merchants/:merchantId/redemptions/preview` para dueños y empleados verificados, con vencimiento al leer, nombre de pila del cliente y rechazo `"Código inválido o vencido"` (`RN-07`, `RN-08`, `RN-22`, `RN-24`, `RN-27`, `HU-14`);
  - `POST /api/v1/merchants/:merchantId/redemptions/deliver` con transición atómica `pending → delivered`, bloqueo `FOR UPDATE` sobre los `N` sellos vigentes que vencen antes (`RN-09`), vencimiento confirmado en base ante falta de saldo o expiración (`409`), rechazo de autoentrega/miembro (`403`, `RN-08`), soporte de `Idempotency-Key` (`200`/`422`) y auditoría `redemption.delivered` sin exponer el código.
- Pedido, cancelación y vencimiento de canjes en la API (#57):
  - contratos Zod compartidos en `packages/shared/src/redemptions.ts` para pedido, listado, detalle y cancelación de canjes del cliente;
  - `POST /api/v1/me/redemptions` con código criptográfico de 6 dígitos válido 15 min, `stampCost` congelado, vencimiento en la misma transacción de pendientes expirados sin marcar, límite de un pendiente por comercio, cuota de 5 pedidos por hora (`RNF-08`), `Idempotency-Key` (`201`/`422`) y auditoría `redemption.requested` sin exponer el código (`RN-06`, `RN-07`, `RN-08`, `RN-22`, `RN-24`, `RN-25`, `RN-26`, `RN-27`);
  - `GET /api/v1/me/redemptions`, `GET /api/v1/me/redemptions/:redemptionId` y `POST /api/v1/me/redemptions/:redemptionId/cancel` con vencimiento al leer o escribir, aislamiento por usuario (`404` BOLA) y auditoría `redemption.cancelled`.
- Mis sellos en la web (#81):
  - ruta privada `/mis-sellos` (`robots: { index: false }`, envuelta en `RequireSession`) encendida en la navegación del cliente (`destinations.ts`, solo clientes autenticados por `RN-27`) con pestañas segmentadas `"Cartones"` e `"Historial"` (`HU-08`);
  - componente `StampCard` (`GET /api/v1/me/stamp-cards`) con saldo, grilla de sellos (`4/5/6` columnas hasta 12 y barra de progreso accesible hasta 50), próximo vencimiento en zona horaria de Argentina (`RN-06`, `RN-40`), faltante para cada recompensa activa con badge `lime` `"Recompensa lista"` (`RN-26`) y estado visible de comercios desactivados (`RN-24`);
  - componente `VisitHistoryList` (`GET /api/v1/me/visits`) paginado por cursor con `"Cargar más visitas"`, fecha y hora en Argentina (`RN-40`) y visitas anuladas marcadas con tachado, badge `"Anulada"` y aclaración `"Anulada por el comercio"` (`RN-25`).
- Reseñas verificadas con fotos, edición y borrado (#83): formulario guiado en tres pasos, preparación de imágenes hasta 1280 px y 2 MB, reintento de fotos sin duplicar la reseña, lista propia y edición durante 48 h; lecturas de contexto y reseñas propias protegidas por sesión (`RN-10` a `RN-17`).
- Entorno de prueba (#205, Spec 16 #204):
  - `develop` se despliega en `https://cartio-dev.vercel.app` con su propia API (Render `cartio-api-dev`) y su propia base (Supabase `cartio-dev`);
  - las vistas previas de los PR usan ese entorno y se ven sin login de Vercel;
  - `proxy.ts` agrega `X-Robots-Tag: noindex` fuera de producción;
  - el proxy de `/api` quedó verificado con el preset de Next y el ADR 0013 pasa a "Aceptada" (absorbe #146).
- Escanear el QR del comercio en la web (#80):
  - ruta privada `/escanear` (`robots: { index: false }`, envuelta en `RequireSession`) con un paso previo que explica para qué son la cámara y la ubicación antes de pedirlas (`HU-07`, `RNF-09`; el pedido conjunto se ajustó en #208);
  - lector `QrCameraScanner` con `barcode-detector@3.2.3` cargado dinámicamente (`next/dynamic`, `ssr: false`), copia automática de `zxing_reader.wasm` a `public/` en `dev`/`dev:https`/`build` servido desde `'self'` (`'wasm-unsafe-eval'` en CSP, ADR 0013) y liberación garantizada de los tracks de cámara al detectar o salir;
  - pide la ubicación precisa (`enableHighAccuracy: true`) junto con la cámara y toma una lectura nueva al leer un QR válido (ajustado en #208); confirma la visita con `POST /api/v1/merchants/:merchantId/visits/scan` e `Idempotency-Key` en `apiClient` (`RN-01`, `RN-04`);
  - pantallas de éxito ("Sumaste un sello", `role="status"`; antes "Sello sumado") y de cada rechazo (`RN-02`, `RN-03`, `RN-04`, `RN-08`, `RN-22`, `RN-27`, cámara/GPS denegados) con la alternativa `"Mostrar mi QR a la caja"` (`/mi-qr`).
- Mi QR del cliente en la web (#79):
  - ruta privada `/mi-qr` (`robots: { index: false }`, envuelta en `RequireSession`) con `qrcode.react@4.2.0`;
  - emisión y renovación automática cada 30 s (`POST /api/v1/me/qr`, sin caché `gcTime: 0`) con QR SVG de alto contraste, nombre de pila, cuenta regresiva y anuncio `role="status"` al renovarse (`RN-03`, ADR 0007);
  - reutiliza `EmailVerificationNotice` para clientes sin verificar (`RN-22`) y bloquea la emisión para administradores (`RN-27`) sin llamar a la API.
- Navegación de la app e ícono de Cartio (#186):
  - barra inferior en el celular y barra superior en escritorio en todas las pantallas, salvo el ingreso y los pasos de la cuenta, con `aria-current="page"`, íconos de 24 px, la zona segura de la PWA (`viewportFit: 'cover'`) y el alto reservado para que no tape el contenido; el visitante ve "Ingresar" en lugar de la cuenta (RN-27);
  - destinos por rol en `src/lib/navigation/destinations.ts`, ocultos hasta que existe su pantalla; el administrador no ve destinos de cliente (RN-27); panel lateral del dueño y del administrador listo y probado, sin montar;
  - el inicio ya no lleva el acceso provisorio (`UserNav`): la cuenta vive en la barra, y "Cerrar sesión" y "Favoritos" en el perfil; se sacaron los "Volver" que sobraban (perfil y términos y privacidad) y Mi QR se enciende en la navegación del cliente con sesión;
  - el aviso de verificación del email (RN-22) se ve debajo del encabezado en todas las pantallas con sesión, salvo Mi QR y Escanear, que ya lo explican; si `GET /me` falla, la cuenta de la barra superior queda como un enlace "Perfil";
  - ícono definitivo (sombrero de cocinero sobre un pin) en `icon.svg`, el maskable, los PNG de 192, 512 y 180 px y el favicon, con el borde y la sombra dura de los botones.
- API de cercanía (#94): `POST /api/v1/merchants/nearby` ordena los comercios activos por distancia en metros usando KNN `<->` y `ST_DWithin` sobre `location::geography` con el índice `ix_merchants_location_geography`, con radio configurable hasta 20 km (10 km por defecto) y los mismos filtros combinables que el listado público (HU-02, RN-14, RN-24, RN-40, RN-41). Redondea la ubicación a ~100 m en `@cartio/shared` y en la API, responde siempre con `Cache-Control: no-store`, pagina por cursor y no escribe coordenadas en los logs.
- "Cerca tuyo" en la web (#95):
  - contrato Zod compartido en `packages/shared/src/merchants-nearby.ts` (`roundLocationTo100m`, `nearbyMerchantCardSchema`, `nearbyMerchantsRequestSchema`, `nearbyMerchantsResponseSchema`), reutilizable por `#94`;
  - chip `"Cerca tuyo"` en `/` con explicación previa (`LocationPermissionDialog`), solicitud directa cuando el permiso ya está concedido (`navigator.permissions`), y ocultamiento automático al denegar permiso o sin soporte de geolocalización, conservando el listado por Puntaje ajustado (HU-02, RNF-05);
  - ubicación aproximada (~100 m) enviada solo en el cuerpo de `POST /api/v1/merchants/nearby`, nunca en la URL, storage ni logs (RNF-09), combinada con filtros de la URL y paginación por cursor;
  - distancia en metros o kilómetros (`es-AR`) en `MerchantCard`, estados vacío/error con `"Reintentar"` y `"Ver todos los comercios"`, tests con MSW y verificación de accesibilidad con `axe-core`.
- Perfil y baja en la web (#74):
  - `/perfil`, solo con sesión: edita el nombre (el email se muestra y no se cambia, RN-22) y la foto, que el celular recorta al cuadrado de 512 px como máximo y reduce a WebP o JPEG antes de subirla directo a Supabase Storage con la URL firmada (RN-17, RNF-08); quitarla pide confirmación;
  - baja del Usuario con contraseña, elección obligatoria sobre las reseñas con el aviso de seudonimización y una confirmación final; la contraseña incorrecta se marca en su campo y el dueño de un comercio recibe cómo pedir la transferencia (RN-23). El administrador no ve la baja;
  - variable de servidor `STORAGE_ORIGIN`: suma el origen de Storage a `img-src` y `connect-src` de la CSP; sin ella la foto no se sube; se ve igual si está en `*.supabase.co`, que `img-src` ya permite desde #75 (hay que cargarla en Vercel, en Preview y en Production);
  - el saludo de `UserNav` lleva al perfil.
- Favoritos en la web (#78):
  - corazón accesible en las tarjetas del listado y en la ficha, fuera del enlace al comercio, con estado `aria-pressed`, nombre por comercio y respuesta optimista;
  - los favoritos se consultan aparte como dato privado (`GET /me/favorites`), nunca mezclados en las respuestas públicas cacheables; el visitante va al login y vuelve a la página de origen;
  - rollback por comercio ante error, con aviso persistente y reintento; la operación confirmada vuelve a consultar la lista y un cambio de usuario no puede restaurar datos de la sesión anterior;
  - `/favoritos` privada y no indexable, con carga, vacío, error, quita optimista y foco trasladado a la lista o a la salida del estado vacío; enlace en `UserNav` solo para clientes (HU-22, RN-22, RN-24, RN-27).
- Reseñas y Puntuación en la ficha del comercio (#77):
  - sección de reseñas paginadas por cursor (`GET /api/v1/merchants/:slug/reviews`) en `/comercios/[slug]` con `useMerchantReviews` (`useInfiniteQuery`), estado vacío, esqueleto accesible y reintento inline sin perder lo ya cargado;
  - tarjetas de reseña con autor (`RN-23`), fecha en hora de Argentina (`RN-40`), puntaje general y sub-puntajes opcionales, etiquetas y contexto de la visita, productos reseñados, fotos ordenadas con vista ampliada en `Dialog` y respuesta pública del dueño (`RN-18`);
  - Puntuación accesible de cada producto en el menú (`RN-14`) con tests dedicados.
- Ficha del comercio con menú y horarios (#76):
  - ruta `/comercios/[slug]` con validación del `slug` y `generateMetadata` en el servidor (tope de 2 s, caché de 1 h, `X-Proxy-Secret`, Open Graph con portada y respaldo genérico; ADR 0013);
  - carga desde el navegador con TanStack Query (`useMerchantProfile` y `useMerchantMenu`) mostrando imágenes, Puntuación o `"Nuevo"` (`RN-14`), rango de precio, `"Abierto ahora"` / `"Cerrado"`, contactos, servicios, medios de pago y horarios por día (`RN-41`);
  - menú por categorías con precios en ARS, etiquetas, fotos con carga diferida y productos agotados tachados con badge `"Agotado"`;
  - estado `"No encontramos este comercio"` para comercios inexistentes o desactivados (`RN-24`), esqueleto accesible y estado de error con `"Reintentar"`.
- Denuncia automática al anular una visita (#66): al anular una visita con reseña, la denuncia a nombre del dueño se crea solo si la reseña sigue publicada (una oculta ya fue decidida y una borrada no cambia) y guarda el motivo como `Visita anulada por el dueño: <motivo>` para distinguirla de una manual en la cola del admin. La denuncia manual abierta del dueño se sigue reutilizando con su motivo original (RN-16, RN-25).
- Listado de comercios con filtros en la URL (#75):
  - inicio `/` con tarjetas de comercios activos (`MerchantCard`), Puntuación o `"Nuevo"` (RN-14), rango de precio (`$` a `$$$$`), estado `"Abierto ahora"` / `"Cerrado"` y enlace a `/comercios/[slug]`;
  - filtros en la URL validados con Zod (`type`, `openNow`, `minScore`, `priceRange`, `tags`) con `useSearchParams` dentro de `<Suspense>`, chips rápidos y diálogo de filtros avanzados;
  - paginación por cursor con `useInfiniteQuery`, `keepPreviousData`, carga al llegar al final (`IntersectionObserver` + botón `"Cargar más"`), esqueletos, estado vacío con `"Limpiar filtros"` y estado de error con `"Reintentar"`.
- Denuncias y moderación de reseñas (#65): `POST /api/v1/reviews/:reviewId/flags` para usuarios verificados no administradores, con una denuncia por persona y reseña, motivo de 5 a 500 caracteres y un máximo de 10 por día. La cola del administrador (`GET /api/v1/admin/review-flags`) se resuelve con `accept`/`reject`, que cierran todas las denuncias abiertas de la reseña en una transacción: aceptar la oculta y descuenta la Puntuación; rechazar no la cambia. El administrador también puede ocultar y restaurar sin denuncia, restaurar devuelve la Puntuación y exige visita no anulada y reseña no borrada. El autor sigue viendo su reseña oculta con `GET /api/v1/reviews/:reviewId` (RN-16, RN-25).
- Respuestas del dueño a reseñas (#64): `POST`, `PATCH` y `DELETE /api/v1/reviews/:reviewId/reply` con `Cache-Control: no-store`. Permite al dueño verificado de un comercio activo publicar una respuesta por reseña publicada (hasta 1000 caracteres Unicode), editarla sin plazo y borrarla físicamente para poder volver a responder; los empleados reciben `403` y las reseñas ocultas rechazan crear o editar con `409` (RN-18, RN-20, RN-24).
- Registro, verificación del email y términos en la web (#72):
  - `/registrarse` con nombre, email, contraseña y la aceptación de los términos; responde siempre "Revisá tu email", exista o no el Usuario (HU-01);
  - `/verificar-email` lee el token del fragmento, pide la contraseña y verifica el email; un enlace usado o vencido avisa cómo pedir otro (RN-22);
  - aviso en el inicio para el cliente sin verificar, con "Reenviar el enlace" y 60 s de espera entre pedidos;
  - `/terminos-y-privacidad`, estática, con los datos que se tratan, los proveedores, los derechos de la Ley 25.326 y cómo darse de baja (RNF-09); enlazada desde el registro y el pie del inicio;
  - página 404 con el estilo de Cartio: la de Next estaba en inglés y la CSP bloqueaba sus estilos.
- Login, logout, recuperación de contraseña y bienvenida del dueño en la web (#73):
  - `/ingresar` con un solo mensaje para credenciales inválidas, el de demasiados intentos (RNF-08) y vuelta a `next` solo dentro del sitio;
  - `/recuperar-contrasena` pide el enlace (con la misma respuesta exista o no el usuario) y, con el enlace del mail, define la contraseña nueva; un enlace vencido ofrece pedir otro (RN-22);
  - `/definir-contrasena` para el dueño de un comercio recién dado de alta, contra `POST /auth/verify-email`, que además verifica el email (RN-20);
  - el token del enlace se lee del fragmento y se borra de la URL; esas páginas no se indexan;
  - `SessionProvider`, `useSession`, `useCurrentUser` y `RequireSession`: la sesión se recupera al recargar solo si en ese navegador hubo un login, el logout no borra nada si la API no lo confirmó y las otras pestañas se enteran con `BroadcastChannel`, y la caché nunca mezcla datos de dos usuarios;
  - acceso provisorio del usuario en el inicio, `UserNav` ("Ingresar" o el nombre y "Cerrar sesión").
- Edición y borrado de reseñas (#63): `PATCH` y `DELETE /api/v1/reviews/:reviewId` con `Cache-Control: no-store`, solo para el autor. La edición es parcial, no permite cambiar la visita y vale durante las 48 h con la reseña publicada; recalcula la Puntuación del comercio y de los productos solo por las diferencias (RN-13, RN-14). El borrado es lógico y en cualquier momento: la reseña deja de verse y de contar, sus fotos se borran del bucket después del commit y la visita sigue ocupada (RN-11, RN-17).
- Cartones del cliente (#56). La API muestra el saldo vigente, el próximo vencimiento y cuánto falta para cada recompensa, incluso en comercios desactivados (HU-08, RN-06, RN-24, RN-25).
- Fotos de reseñas (#62): el autor agrega hasta 3 fotos JPG, PNG o WebP de 2 MB a su reseña con subida firmada, y puede quitarlas, durante las 48 h de edición. La API elige la ruta, valida el archivo en Storage, ocupa el primer lugar libre con la reseña bloqueada y borra lo subido si el confirm falla. Las subidas comparten el cupo de 20 por día (RN-13, RN-17, RNF-08).
- Recompensas del comercio (#55). El dueño verificado puede crear, editar y desactivar recompensas de 1 a 50 sellos. Los canjes pendientes conservan su estado y su costo original (RN-07, RN-22, RN-26).
- Historial de visitas (#54). El cliente consulta sus propias visitas y el dueño las de su comercio activo. Ambas listas incluyen las anuladas y se paginan por cursor de la más reciente a la más antigua (RN-25).
- Anulación de visitas por el dueño (#53). La API anula la visita y su sello en las primeras 24 h si el sello sigue sin consumir. Si ya existe una reseña, la deriva a moderación (RN-25).
- QR del comercio y geocerca (#52). La caja emite y consulta su QR. El cliente suma un sello al escanear dentro del radio de 150 m con una precisión de 100 m o mejor (RN-03, RN-04, RNF-08).
- QR del cliente y confirmación en caja (#51). Emite un QR de un solo uso, muestra el nombre de pila y confirma la visita y el sello en una transacción (RN-01, RN-02, RN-03, RN-08).
- Reseñas públicas y Puntuación (#61): `GET /api/v1/merchants/:slug/reviews` lista las reseñas publicadas y no borradas de comercios activos, de la más nueva a la más vieja, con paginación por cursor, nombre de pila del autor (o "Usuario dado de baja", RN-23), productos (incluidos los archivados), fotos y respuesta del dueño, y `Cache-Control: public, max-age=60` solo sin sesión (HU-04, RN-13, RN-16, RN-24). La ficha del comercio y los productos del menú pasan a exponer `averageScore`, `reviewCount` e `isNew` desde 3 reseñas (RN-14), con las reglas puras de RN-14 y RN-15 (dos `C` separados) centralizadas en `@cartio/shared`.
- Dependencias de formularios de la web (#163): `react-hook-form` 7.91.0 y `@hookform/resolvers` 5.9.2, en versión exacta, para los formularios de registro, ingreso y perfil (#72, #73, #74).
- Gestión de empleados del comercio por el dueño verificado (#50). Permite agregar por email, listar y quitar empleados. La baja de la membresía revoca el acceso en el siguiente pedido (RN-21, RNF-08).
- Componentes base del sistema de diseño (#70), en `apps/web/src/components/ui/`: botón (con `loading` y `asChild`), badge, tarjeta (con `interactive`), esqueleto, etiqueta, input, campo con ayuda y error conectados por `aria-*`, y diálogo sobre Radix.
  - Tamaños táctiles de 44 px (48 px en la caja del comercio), foco visible y sin movimiento con "reducir movimiento"; verificado en Chromium.
  - `StyleNonce` pasa el nonce de la CSP a las librerías que insertan `<style>`, así que no hace falta `unsafe-inline`.
  - Cada componente se prueba con axe-core (`apps/web/test/axe.ts`) (RNF-05).
  - Dependencias nuevas de la web: `radix-ui`, `lucide-react`, `get-nonce` y `axe-core` (desarrollo).
- Cliente HTTP de la web (#71), solo de cliente y tipado con los esquemas de `packages/shared` (ADR 0011):
  - `apiClient` con `get`, `post`, `put`, `patch` y `delete`; valida el cuerpo antes de enviarlo y la respuesta al recibirla;
  - errores RFC 9457 como `ApiError` y mensajes en español por `code`, sin mostrar nunca el `title` de la API; `problemDetailsSchema` en `packages/shared`;
  - access token solo en memoria y refresh único ante un 401, dentro de la pestaña y entre pestañas (Web Locks), para no reusar una rotación (ADR 0004);
  - reintento con espera exponencial ante `502`, `503`, `504` o un corte de red, y el aviso "Estamos despertando el servidor…" a los 3 s (RNF-10).
- Listado público de comercios con filtros (#47): `GET /api/v1/merchants` ordena los comercios activos por Puntaje ajustado (RN-15) y filtra por tipo, abierto ahora en hora de Argentina (RN-40, RN-41), Puntuación mínima sin los "Nuevo" (RN-14), rango de precio y etiquetas de producto. Paginación por cursor y `Cache-Control: public, max-age=60` solo sin sesión. La Puntuación se redondea a un decimal con la mitad hacia arriba, también en favoritos.
- Vencimiento de los sellos configurable (#49): `GET` y `PUT /api/v1/merchants/:merchantId/stamp-program` con `Cache-Control: no-store`, solo para el dueño verificado de un comercio activo. El plazo va de 30 a 365 días, con 180 por defecto, y vale solo para los sellos nuevos (HU-16, RN-06).
- Creación de reseñas verificadas (#60): `POST /api/v1/reviews` con `Cache-Control: no-store` y `Location` para clientes verificados (RN-22, RN-27). Valida visita propia, comercio activo (RN-24), visita no anulada (RN-10, RN-25), plazo de 7 días (RN-12), ausencia de reseña previa (RN-11) y membresía en el propio comercio (RN-08); actualiza `score_sum` y `review_count` del comercio y de cada producto del menú en la misma transacción (HU-10, RN-14).
- Métricas del dueño (#68): `GET /api/v1/merchants/:merchantId/metrics` con `Cache-Control: no-store`, exclusivo para el dueño verificado (`403` para empleados). Calcula al consultar los últimos 30 días en hora de Argentina (RN-40): visitas por día sin anuladas (RN-25), canjes entregados (RN-07) y promedio de reseñas publicadas del período junto a la Puntuación acumulada (HU-19, RN-14).
- Favoritos del cliente (#67): `GET`, `PUT` y `DELETE` sobre `/api/v1/me/favorites` con `Cache-Control: no-store`, idempotentes, permitidos sin verificar el email (RN-22), exclusivos para clientes (RN-27) y con filtrado de comercios desactivados (RN-24), puntuación (RN-14) y "abierto ahora" en hora de Argentina (RN-40, RN-41).
- Administración de comercios (#48). Listado admin con desactivados y paginación por cursor, detalle, edición, transferencia de dueño (RN-20, RN-27), desactivación y reactivación con cancelación de canjes pendientes (RN-24) y logs de auditoría sin datos personales.
- Edición de horarios y "abierto ahora" (#45). El dueño verificado reemplaza la semana completa con `PUT /api/v1/merchants/:merchantId/hours`; se rechazan las franjas superpuestas, incluida la cola nocturna del día anterior. La ficha devuelve `openNow`, calculado por el servidor en la hora de Argentina: nocturnas, 24 h (`00:00–00:00`) y sin horarios nunca abierto (RN-40, RN-41).
- Menú del comercio (#46): lectura pública y gestión de categorías y productos por su dueño verificado, disponibilidad, archivo con baja de recompensas (RN-26) y fotos con subida firmada (RN-17).
- Logo y portada del comercio (#44). El dueño verificado puede subir y reemplazar ambas imágenes mediante subidas firmadas. La ficha pública devuelve sus URLs (RN-17, RN-22 y RN-24).
- Ficha pública y edición del perfil del comercio (#43). La ficha muestra los datos públicos y horarios de comercios activos. El dueño verificado puede editar los datos de su propio comercio (HU-04, HU-27, RN-22 y RN-24).
- Web base y PWA (#69), con Next.js 16.4.6 (App Router) como frontend puro (ADR 0013):
  - Tailwind CSS 4 con los tokens de `docs/design.md`, fuentes con `next/font/google`, TanStack Query y `components.json` de shadcn/ui;
  - `npm run dev` levanta `shared` (recompila al cambiar), la API y la web en `:5173`, con rewrite de `/api` solo en desarrollo; `npm run dev:https` para el celular;
  - PWA instalable con `app/manifest.ts`, íconos provisorios y un service worker propio que solo guarda `/_next/static/*` y la página "Sin conexión", y nunca intercepta `/api`;
  - CSP con nonce por pedido en `proxy.ts` y `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS y COOP en todo menos `/api`;
  - tests con Vitest, Testing Library, MSW y jsdom, y reglas de Next.js y de hooks de React en ESLint.
- Alta de comercio por el administrador (#42). Publica el comercio con sus horarios, un programa de sellos de 180 días y un dueño. Si la cuenta del dueño es nueva o todavía no está verificada, recibe un enlace de bienvenida (RN-20, RN-27, RN-41).
- Baja de cuenta (#41): confirmación con contraseña, anonimización y revocación de sesiones en una transacción, con opción de conservar las reseñas o borrarlas junto con sus fotos (RN-23).
- Perfil con foto (#40):
  - `GET` y `PATCH /api/v1/me` para ver y editar el nombre, sin cambiar el email;
  - subida firmada a Storage en tres pasos (firmar, subir y confirmar) que reutilizan #44 y #62;
  - la base guarda la ruta firmada en `users.photo_url`, la API valida lo subido y borra la foto anterior;
  - cupo de 20 fotos por día (RNF-08).

  Para todos los roles, también sin el email verificado (RN-17, RN-22). En producción la API exige `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`.
- Recuperación de contraseña y bienvenida del dueño (#38): solicitud neutra con límites por email e IP, enlaces de un solo uso y revocación de sesiones al cambiar la contraseña (RN-20, RN-22, RNF-08).
- Límites y anti-enumeración de la cuenta (#37): cupo de registro por IP y cupos de login y reenvío por IP y email, respuesta `429` con `Retry-After` y reenvío autenticado del enlace de verificación (RNF-08, RN-22).
- Esqueleto desplegado en producción y riesgos de planes gratuitos medidos (#31, Fase 6a):
  - Render (`cartio-api`, Virginia US East, Free) confirmado con Node `26.14.0`, build `npm ci --include=dev && npm run build -w apps/api` y `TRUST_PROXY_HOPS=4`;
  - Vercel (`cartio-web`) con `apps/web/vercel.json` (rewrite `/api/*` con variables por entorno, sin `@vercel/config`), `/api/health/ready` en `200 OK` y SSE verificado en streaming en vivo;
  - Supabase (`cartio-prod`, East US - North Virginia) con Data API desactivada, migraciones aplicadas, RLS activo y versiones confirmadas de PostGIS (`3.3.7`) y pgvector (`0.8.2`);
  - Mailjet probado desde Render (`202 Accepted`) y memoria medida con `@huggingface/transformers` 4.3.2 (`ONNXRUNTIME_NODE_INSTALL=skip` en Render, conservado para #99) y `Xenova/multilingual-e5-small` (`q8`): 436,2 MB pico y 422,6 MB estable dentro de los 512 MB;
  - eliminados los endpoints temporales `/api/_diag` de la API tras completar las mediciones.
- Inicio, renovación y cierre de sesión (#36): JWT de 15 minutos, refresh en cookie segura con rotación y vencimiento absoluto, revocación de la familia ante reutilización y control de origen en refresh y logout (RNF-01).
- Registro y verificación de email (#35): contratos Zod compartidos, respuesta uniforme para emails nuevos o registrados, enlace de un solo uso que vence a las 24 h y revocación de las sesiones previas al verificar y elegir la contraseña (RN-22).
- Autenticación y permisos reutilizables (#39): hashing Argon2id, access tokens JWT de 15 minutos y middlewares para cuenta verificada, rol global y membresía vigente del comercio; las rutas protegidas vuelven a consultar el estado de cuenta y membresía.
- Adaptadores de mails y de Storage (#34), con `nodemailer` 10.6.2 (solo local) y `@supabase/storage-js` 2.119.0:
  - mails por SMTP a Mailpit en local y por la API HTTPS de Mailjet con `fetch` en prueba y producción (`MAIL_TRANSPORT`);
  - envío después de responder, con los errores capturados y logueados sin datos personales, y tope de 150 por día en el que solo pasan las verificaciones;
  - plantillas de verificación, recuperación, bienvenida del dueño y aviso de intento de registro, con el nombre escapado y el token en el fragmento;
  - Storage con rutas que elige el servidor, URLs firmadas de subida, validación de lo subido, borrado y URL pública;
  - `webPaths` en `packages/shared` con las rutas de la web de los enlaces.
- Infraestructura de pruebas de la API (#33): Vitest, Supertest, PostgreSQL efímero con Testcontainers, migraciones automáticas, fixtures y caso de persistencia de RN-02.
- Base transversal de la API (#32): errores RFC 9457 con request id, logs JSON redactados, Helmet, respuestas `no-store`, límite JSON de 100 kB, contrato OpenAPI en `/api/docs` y apagado ordenado ante `SIGTERM`.

### Cambiado
- Producción pasa a `cartio-ar.vercel.app` y a la rama `main`, con el seed de demo y contraseñas propias de ese entorno (#206). La subida de fotos del seed sube de a 2 y reintenta 5 veces con esperas de 1 s, 2 s, 3 s…, porque Supabase Storage se saturaba al cargar `cartio-prod`.
- Escanear y sus resultados según el artefacto de diseño (#208, solo la web):
  - `/escanear` y `/mi-qr` van sin barra superior ni inferior en el celular (`flowRoutes` del `AppShell`): el encabezado "✕ Sumar sello" (`FlowHeader`) las reemplaza; en escritorio queda la barra superior;
  - los permisos de ubicación y cámara se piden juntos al tocar "Activar cámara y ubicación", primero la ubicación: si se niega, no se abre la cámara (RN-04). Al leer el QR se toma una lectura nueva, que es la que viaja a la API (RNF-09);
  - componentes nuevos: `FlowHeader`, `ResultScreen` (círculo de 96 px, foco en el título, acciones al pie), `CameraViewport` (visor de 300 px, cargado sin zxing-wasm), tono `plain` de `Banner` y el hook `useResendVerification`, que comparten el aviso de verificación y la pantalla de "sin verificar" (RN-22);
  - cada resultado (RN-02, RN-03, RN-04, RN-08, RN-22, cámara y comercio no encontrado) es una pantalla de resultado con su antetítulo, título, texto y acciones; el éxito va sin tarjeta ("Sumaste un sello", con la fecha de vencimiento en hora de Argentina, RN-40). Los textos van sin el nombre del comercio, que la web no tiene;
  - las diferencias con el artefacto están en `docs/screens.md` › Diferencias con lo implementado (filas 18 a 35).
- Pantallas de la web según el artefacto de diseño (#198, sin tocar la API):
  - componentes nuevos en `src/components/ui/`: `EmptyState`, `Chip` y `RemovableChip`, `Banner`, barra segmentada (pestañas y enlaces) y `BottomSheet`; `cream` vuelve a `#fff6e9` y el cursor es una mano sobre todo lo que se puede apretar;
  - listado: título "Comercios", tarjeta baja con logo de iniciales, corazón relleno `orange`, "Filtros · N" con chips que se quitan de a uno y la hoja inferior de filtros con borrador (reemplaza al diálogo "Más filtros");
  - ficha: pestañas "Menú | Reseñas (N)" con `?tab=resenas` en la URL, horario de hoy con el día de Argentina (RN-40, RN-41), "Cómo llegar" y "Llamar", categorías del menú, reseñas compactas con "Visita verificada" y, desde `lg`, dos zonas con los datos del comercio fijos a la izquierda;
  - favoritos con estado vacío; perfil con tarjeta de usuario y lista de accesos (Mi QR y Favoritos; en dos zonas desde `lg`); la baja pasa a su propia pantalla, `/perfil/baja` (RN-23), con el caso del dueño;
  - ingreso, registro, verificación y recuperación de contraseña con un marco común, la barra "Iniciar sesión | Crear cuenta" y los avisos como banners; el error de todos los formularios es el banner de error;
  - `packages/shared`: el nombre de más de 80 caracteres dice "Usá 80 caracteres como máximo" en vez de un mensaje genérico (mismo límite, mismo rechazo del carácter nulo).
  - Las diferencias con el artefacto que decidió la web están en `docs/screens.md` › Diferencias con lo implementado.
- La instalación de la web en Vercel queda fijada en `apps/web/vercel.json` con `npm ci --include=dev --ignore-scripts` (#146): con la carpeta raíz en `apps/web`, el `prepare` de la raíz fallaba porque `husky` no se instala.
- Frontend planificado con Next.js (App Router) en vez de Vite + React Router (#141, ADR 0013), solo en documentación: la web es un frontend puro, la sesión sigue en el cliente, el proxy sigue en `apps/web/vercel.json`, la web consume el `dist` de `packages/shared` y solo los metadatos de la ficha se arman en el servidor. `docs/stack.md` con la lista de la web relevada el 2026-12-04 (`next` 16.4.6 por la excepción de seguridad), notas en los ADR 0010 y 0012, y reglas y skills de `.agents/` actualizadas. La API no cambia.
- Tickets del MVP desacoplados (spec #119): un ticket queda bloqueado solo si usa código de otro. El camino crítico baja de 18 a 9 tickets y, después de la base, cuatro carriles avanzan en paralelo.
  - #33 suma los fixtures de prueba, #34 el adaptador de Storage y #39 (núcleo de auth) pasa a la base.
  - La web trabaja con MSW sobre los esquemas de `packages/shared` y no espera a la API.

  Regla en CONTRIBUTING.md; lo aplica `scripts/github/sync-dependencies.mjs`.

### Agregado
- Esqueleto de la API (#30), con `express` 5.3.0 y `express-rate-limit` 8.7.5:
  - `createApp()` sin `listen` (`src/app.ts`) y `src/server.ts`, que escucha con `keepAliveTimeout` de 65 s;
  - variables de entorno validadas al arrancar (`src/config/env.ts`): una faltante o inválida corta el arranque y se nombra sin mostrar su valor;
  - `GET /api/health` y `GET /api/health/ready`, que consulta la base (503 sin base, 30 por minuto por IP);
  - control del header `X-Proxy-Secret` en prueba y producción, salvo `/api/health`, con 403 `proxy_required`;
  - scripts `dev` y `start` de `apps/api`.
- Build de `apps/api` y consumo de `packages/shared` validados y aceptados en el ADR 0012 (#29):
  - `packages/shared` con `zod` 4.6.7, esquema inicial `healthResponseSchema`, `exports` con `"@cartio/source"`, `"types"` y `"default"`, y `tsconfig.build.json` (`composite: true`, `types: []`);
  - `apps/api/tsconfig.build.json` con referencias de proyecto (`tsc -b`), salida plana en `apps/api/dist/` sin imports `.ts` y arranque de producción fijado en `node apps/api/dist/server.js`;
  - desarrollo y tests de la API con `--conditions=@cartio/source` sobre Node 26 sin build previo de `shared`;
  - `npm run build` en la raíz pasado a `scripts/run-workspaces.mjs build`.
- Hooks de Git activos (#28, Fase 2), con husky 9.1.7, lint-staged 17.6.0 y commitlint 21.2.4:
  - el commit formatea lo que está en el stage;
  - commitlint rechaza mensajes que no siguen Conventional Commits, o con un encabezado de más de 72 caracteres;
  - el push directo a `main` o `develop` se rechaza en local.

  Se activan solos con `npm install` (script `prepare`).
- `.git-blame-ignore-revs`: `git blame` saltea el commit que formateó el repo (#28). En local se activa una vez con `git config blame.ignoreRevsFile .git-blame-ignore-revs`.
- Scripts de la raíz que fallan si no corren nada (#28, Fase 5):
  - `npm test` corre los tests de `scripts/` y los de cada workspace;
  - `npm test` y `npm run typecheck` fallan si ningún workspace define el script (`scripts/run-workspaces.mjs`);
  - `concurrently` 10.0.6 para `npm run dev`.
- ESLint 10 con typescript-eslint y reglas con tipos (#28, Fase 4):
  - sin `any` y sin promesas olvidadas;
  - `npm run lint` corre ESLint y Prettier sobre todo el monorepo;
  - el commit corre `eslint --fix` sobre lo que está en el stage.
- `tsconfig.base.json` con las reglas estrictas comunes al monorepo, que extienden la API, la web y `packages/shared` (#28, Fase 3). `apps/web` y `packages/shared` ya tienen su `package.json` y son workspaces.
- Formato con Prettier 3.9.10 (#28, Fase 1):
  - `npm run format` y `npm run format:check`;
  - `.prettierrc.json` explícito (100 columnas, 2 espacios, comillas simples, LF) y `.prettierignore` (lo generado, las skills de terceros, la configuración de los agentes y el Markdown);
  - `.vscode/` compartido, que formatea al guardar, y `.editorconfig` con CRLF para los scripts de Windows.

  El código del repo quedó formateado en un commit aparte.
- Tablero del proyecto en GitHub (#120, spec #119):
  - el proyecto "Cartio", con las columnas Backlog, Listo, En curso, En revisión y Hecho, los campos Prioridad, Tamaño y Semana, y las vistas Tablero, Specs, Por semana y Roadmap por semana;
  - etiquetas de tipo (`tipo:*`), nivel (`spec`, `ticket`), área (`area:*`), triage, `recortable` y `dependencias`;
  - milestones `v0.2.0 · MVP` (vence el 20/12) y `v1.0`.

  Los 109 issues quedaron cargados con etiquetas, milestone, Semana y Prioridad. Lo aplica `scripts/github/sync-board.mjs`, que por defecto solo simula y solo completa lo vacío.
- Dependabot ignora las versiones mayores de `typescript` hasta que typescript-eslint soporte TypeScript 7; los parches y las menores de la 6.x se siguen proponiendo (#117).
- Instalación de dependencias cerrada (#113):
  - npm rechaza dependencias de Git y por URL;
  - exige aprobar los install scripts por versión (`allowScripts`: `argon2` y `esbuild`);
  - espera 3 días antes de usar una versión nueva;
  - Dependabot espera 30 días (90 para una mayor; 7 para las GitHub Actions).
- `docs/stack.md` documenta la instalación, la excepción de drizzle-kit con el aviso de esbuild, la de nodemailer y las librerías terminadas (#113).
- Decisiones sin dependencias nuevas (#113): la cookie del refresh se lee con una función propia del módulo `auth`, con sus reglas, y `/api/docs` publica solo el JSON del OpenAPI.
- Puerto de la base local configurable en un solo lugar: `DB_PORT` en un `.env` opcional de la raíz (`.env.example`). Lo usan Docker Compose, drizzle-kit, el seed y, desde la Fase 3, la API; sin definirlo, se usa el 5432. En local, `DATABASE_URL` pasa a ser opcional (`resolveDatabaseUrl` en `apps/api/src/db/database-url.ts`, con sus tests); en producción sigue siendo obligatoria. drizzle-kit muestra a qué base se conecta.
- Migraciones `0003_mvp_definitions` y `0004_score_sum`, con el esquema de las definiciones del MVP: recompensas como producto, canjes cancelables con costo guardado, anulación de visitas y sellos, reseñas ocultas y borradas, puntuación como suma y cantidad, baja del usuario, horario de 24 h e idempotencia por ruta (#12). Generadas; todavía no se aplicaron.
- Definición completa del MVP, después de la revisión de producto, datos y arquitectura (#10):
  - **Reglas de negocio nuevas:** RN-16 (moderación), RN-17 (fotos de reseñas), RN-18 (respuestas del dueño), RN-23 (baja del usuario), RN-24 (comercio desactivado), RN-25 (anulación de visitas), RN-26 (recompensas), RN-27 (roles excluyentes) y RN-41 (horarios);
  - **PRD:** criterios de aceptación en todas las historias, seis historias nuevas (HU-22 a HU-27) y RNF medibles;
  - **Roles:** columna "Visitante" en la matriz;
  - **Glosario:** términos nuevos (Visitante, Modo caja, Visita anulada, QR del cliente y QR del comercio, Puntuación, Nuevo, entre otros).
- `docs/deployment.md` (entornos, variables y checklist de migraciones manuales) y `docs/demo-script.md` (guion de 5 minutos) (#10).
- ADR 0012 (propuesta): cómo se compila la API y cómo consume `packages/shared`; se prueba y se acepta en la Fase 1 (#10).
- Propuesta de la migración 0003 en `docs/data_model.md`, llevada al esquema en #12 (#10).
- Test del sync que falla si una fuente de `.agents/` tiene restos de `undefined` en la prosa (#10).
- Seguridad del MVP definida (#10):
  - límites para recuperación, reenvío, asistente, búsqueda de empleados, mails por día y tamaño del cuerpo;
  - header secreto del rewrite de Vercel (`PROXY_SECRET`);
  - tabla de códigos HTTP;
  - anti-enumeración por tiempos;
  - fotos con ruta firmada por la API;
  - "cerca tuyo" por `POST`;
  - contraseñas de seed separadas para el admin (`ADMIN_SEED_PASSWORD`).
- `apps/api/.env.example`: variables `MAIL_TRANSPORT`, `MAILJET_API_KEY`, `MAILJET_API_SECRET`, `PROXY_SECRET`, `TRUST_PROXY_HOPS`, `LLM_FALLBACK_MODEL`, `EMBEDDINGS_DTYPE`, `ADMIN_SEED_PASSWORD` y `SEED_ALLOW_REMOTE`; se quitan `SMTP_USER` y `SMTP_PASS` (#10).
- El sync detecta y borra los archivos que sobran dentro de una skill, por ejemplo después de un renombre (#10).

### Cambiado
- Correos de prueba y producción por la API de Mailjet, porque Render gratuito bloquea SMTP (ADR 0005, nota del 2026-11-30) (#10).
- Embeddings con el modelo cuantizado (int8) y asistente acotado a los límites gratuitos de Groq (ADR 0006, nota del 2026-11-30) (#10).
- Nombres "QR del cliente" y "QR del comercio" en lugar de "método A/B" y "QR del local" en la documentación y las skills (ADR 0007, nota del 2026-11-30) (#10).
- Plan base reordenado:
  - esqueleto desplegado en los días 2–3 (Fase 6a);
  - responsables por persona;
  - la Fase 2 figura como hecha;
  - `npm test` y `npm run lint` fallan si no hay nada que correr.

  Roadmap sin fechas y con el orden de recorte actualizado (#10).
- `docs/stack.md`: sección de `packages/shared`, límites de los servicios gratuitos y PostGIS 3.3.7 en Supabase (#10).
- Skills alineadas con las decisiones del MVP (#10):
  - Mailjet en lugar de Gmail;
  - el ADR 0012 como propuesta;
  - la tabla `sessions` y el módulo `assistant` con sus nombres en inglés;
  - la geocerca con su límite de precisión.
- Flujo de versiones documentado igual en `CONTRIBUTING.md`, el ADR 0010, `AGENTS.md` y las skills `git-workflow-engineering` y `release`:
  - el tag va sobre el merge commit de `main`, después del merge;
  - la vuelta a `develop` es un PR de `main` a `develop` con merge commit;
  - squash solo para los tickets (#6).

- Estrategia de entornos para la Fase 6: `develop` se despliega a un entorno de prueba con su propia API en Render y su propia base en Supabase, y las vistas previas de Vercel dejan de llamar a producción (ADR 0010, nota del 2026-11-30; plan base; skill `cicd-github-actions`) (#8).

### Eliminado
- Columnas `rewards.type`, `rewards.discount_percent`, `rewards.daily_limit`, `merchants.average_score_cache` y `menu_items.average_score_cache`, y el enum `reward_type`. Las reemplazan la recompensa como producto y `score_sum` (#12).

### Corregido
- Listado y mapa de comercios (#239):
  - una sola vista a la vez en todos los tamaños, con "Lista | Mapa" junto al título, en vez de la pantalla partida en escritorio y el mapa escondido en el celular; el mapa vuelve a medir su contenedor al montarse y ya no queda cortado ni en gris;
  - la ubicación se reintenta una vez con GPS cuando la aproximada falla, y los avisos (permiso denegado, tiempo agotado, ubicación no disponible o conexión sin HTTPS) se ven en la lista y en el mapa en vez de ocultar "Cerca tuyo" en silencio;
  - con "Cerca tuyo" el mapa se centra en el cliente, dibuja el círculo del radio y ofrece "Ver la zona con comercios" si la zona no tiene comercios;
  - los pines siguen sin verse en `cartio-dev` hasta que se redespliegue `cartio-api-dev`, que corre una versión anterior a `GET /api/v1/merchants/map` (#233): es un paso del panel de Render, no del código.
- En desarrollo, el botón de Next y los overlays de error se ven con sus estilos (#185): la CSP de desarrollo usa `style-src 'self' 'unsafe-inline'`, sin nonce. La de producción no cambia.
- Un error de código en la web muestra la pantalla de Cartio, "Algo salió mal" con "Reintentar", en vez del "Application error" de Next sin estilos (#185): `app/error.tsx` para las páginas y `app/global-error.tsx` para el layout raíz. No muestran el mensaje técnico.
- `.agents/rules/migrations.md` empezaba una línea con `undefined-` (#10).
- Se borraron 65 copias de `.claude/skills/` con nombres viejos que el sync no detectaba (#10).
- README y CONTRIBUTING: funcionalidades, estado de los comandos, congelamiento de versiones desde la semana 2 y ejemplo de commit con "QR del comercio" (#10).

## [0.1.0] - 2026-11-29
### Agregado
- Estructura inicial del repositorio: monorepo con `apps/api`, `apps/web` y `packages/shared`.
- Documentación: PRD, roles, reglas de negocio, arquitectura, modelo de datos, sistema de diseño, ADR 0001 a 0008 y roadmap.
- Configuración para agentes de IA: `AGENTS.md`, Claude Code (`.claude/`) y Antigravity (`.agents/`).
- Base de datos de desarrollo con Docker: PostgreSQL con PostGIS y pgvector, pgAdmin y Mailpit.

- `GLOSSARY.md`: términos del dominio con su nombre canónico en inglés.
- `docs/stack.md`: librerías con versión exacta, motivo y alternativas descartadas.
- ADR 0009 (código en inglés, personas en español rioplatense), 0010 (Gitflow con `develop` por defecto) y 0011 (cliente de la web tipado con los esquemas de `packages/shared`).
- Plantillas de issue "Spec" y "Ticket".
- Guardia de agentes (`scripts/agent-guard/`) para Claude Code, Antigravity, Codex, Cursor y OpenCode, con tests en `node:test`. Bloquea el push a `main` y `develop`, `drizzle-kit push`, `down -v`, los `.env`, las migraciones y el lockfile. Pide confirmación para commit, push, PR, migraciones, dependencias y la configuración de CI, Docker o agentes. Las reglas fijas por herramienta repiten lo crítico.
- Seis agentes de evaluación de solo lectura en `.agents/agents/` y la skill `/evaluate`; el sync los genera para Claude Code, Cursor, Codex y OpenCode.
- Esquema completo de la base en Drizzle (`apps/api/src/db/schema/`, 23 tablas) con migraciones en `apps/api/drizzle/`, cliente de la base y scripts `db:generate`, `db:migrate`, `db:check` y `db:seed` (#1).
- Seed de demo idempotente, que se niega a vaciar una base remota sin `SEED_ALLOW_REMOTE=1` (#1).
- pgAdmin abre con la base local ya registrada (`docker/pgadmin/servers.json`) (#1).
- Hooks de Git en `.husky/` (`pre-commit`, `commit-msg` y `pre-push`), `commitlint.config.mjs` y `.gitattributes`; se activan al instalar husky (Fase 1 del plan base).

### Cambiado
- pgAdmin local pasa a modo escritorio: sin login ni contraseña maestra, publicado solo en `127.0.0.1` (#1).
- Convención de idiomas: identificadores, tablas, rutas y variables de entorno en inglés según el glosario (`docs/data_model.md`, `docs/sad.md`, reglas de `.agents/rules/`, `.env.example`).
- Flujo de trabajo: Gitflow con un ticket = un issue = una rama = un plan = un PR (`AGENTS.md`, `CONTRIBUTING.md`, skill `git-workflow-engineering`, template de PR, Dependabot hacia `develop`).
- Política de versiones: excepción por seguridad, `deprecated` de los ADR y avisos de GitHub además de `npm audit`.
- Archivos de documentación renombrados a inglés (ADR 0004 a 0008, `migrations.md`, el plan base).
- Imagen de la base: `postgis/postgis:17-3.7`; los tags 17-3.5 y 17-3.6 ya no reciben parches.
- Skills propias en inglés según el ADR 0009 y el glosario:
  - identificadores, tablas, rutas, herramientas del asistente y variables de entorno de los ejemplos (la prosa, los comentarios y los textos de la interfaz siguen en español);
  - archivos de `references/` renombrados a inglés, y la skill `nuevo-endpoint` pasa a `new-endpoint`.
- Tokens de diseño en inglés (`cream`, `ink`, `orange`, `line-muted`…) en `docs/design.md`, las skills y `.agents/rules/web.md`; los nombres en español quedan como alias de diseño.
- Las skills de monorepo, API, sesiones y React siguen el ADR 0011: la web tipa su cliente con los esquemas de `packages/shared`, sin `openapi-typescript` ni `openapi-fetch`.

### Eliminado
- Plantillas de issue `bug_report.md` y `feature_request.md`, copiadas de otro proyecto.
- El agente `code-reviewer`, reemplazado por los seis agentes de `/evaluate`.
- Configuración de herramientas que el equipo no usa (Gemini CLI, Grok, Hermes, Copilot y `.agent/`) y las copias duplicadas de impeccable en `.cursor/skills/`, `.opencode/skills/` y `.github/skills/`.

### Corregido
- Los hooks protectores dejaban pasar todo en Windows: dependían de `jq`, que no estaba instalado, y comparaban rutas con `/`. Los reemplaza el guardia en Node, que bloquea si no entiende la entrada.

### Seguridad
- `docker-compose.yml`: la base, pgAdmin y Mailpit se publican solo en `127.0.0.1`, y pgAdmin (9.13) y Mailpit (v1.34) quedan con versión fija.
