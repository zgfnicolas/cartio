# Plan maestro de rediseño UI/UX de Cartio

Rediseño evolutivo del sistema visual de Cartio sobre su identidad neobrutalista con buenos modales (`docs/design.md`), incorporando bandas a sangre (`orange`, `ink`, `cream`), tipografía display gigante, motion con `gsap` + ScrollTrigger respetando `prefers-reduced-motion`, assets editoriales propios y un catálogo público real de platos (`GET /api/v1/menu-items`).

## Dirección aprobada
- **Estilo:** Evolución de la identidad actual (neobrutalismo editorial de alto impacto, no reemplazo).
- **Composición del Index (`/`):** **Opción A — "Mesa Abierta en Dos Velocidades"** (`seed:4447ef1b7c27e663`).
- **Alcance:** 3 fases ordenadas; este documento se ejecuta fase por fase y se detiene al cierre de cada una para revisión.

## Fase 1 — Fundaciones visuales, Shell, Endpoints públicos, Index y Ficha (completada)
1. **Assets propios:** fotografía gastronómica del hero (`hero-feast.jpg`), ilustración de estampado (`stamp-craft.jpg`) y barra de bistró/cafetería (`merchant-kitchen.jpg`) en `apps/web/public/images/editorial/` con provenance embebido.
2. **Backend + Shared (`GET /api/v1/menu-items` y `GET /api/v1/merchants/category-leaders`):** esquemas Zod en `@cartio/shared` (`menu-catalog.ts` y `merchants-listing.ts`) y módulos de 4 capas en `apps/api/src/modules/menu/` y `apps/api/src/modules/merchants/` (`RN-06`, `RN-07`, `RN-14`, `RN-15`, `RN-24`, `RN-26`, `RN-40`, `RN-41`), sin migraciones nuevas.
3. **Sistema visual, Motion y Shell:** `gsap` + ScrollTrigger con `gsap.matchMedia()`, `ScrollReveal`, `ParallaxFrame`, `KineticMarquee` (con pausa WCAG 2.2.2), `TicketDivider`, `SectionBand`, `PageHeader`, `TopNav` sticky (sin `"Sumá tu comercio"` duplicado) y `AppFooter` oscuro de 4 columnas indexadas (`Explorar`, `Para comercios`, `Quiénes somos`, `Legal`) sin logo, wordmark gigante ni barra inferior.
4. **Index (`/`) y `/quienes-somos`:** `HomeHeroStage` dual `orange` (con SVG line-art animados) + `ink` (`CategoryLeadersShowcase` con portada real o banner tipográfico), cinta de categorías de la BD, `DiscoveryHubSection` unificando `Comercios` (`Lista | Mapa`) y `Platos` (`?mode=platos`) con filtros estandarizados, riel continuo de sellos + podio real top 3 (`StampAndPodiumBand`), roles (`RolesBand`), `MerchantCtaBand` a sangre y página estática `/quienes-somos`.
5. **Ficha (`/comercios/[slug]`):** portada con paralaje suave, bloque de identidad y puntaje elevado, ticket `lime` de recompensa, anclas `#plato-<id>` y jerarquía destacada para platos mejor puntuados.
6. **Calidad y verificación:** tests unitarios, de integración (`Testcontainers`) y de componentes, `lint:changed`, `typecheck`, `build` acotado y actualización de `docs/business_rules.md`, `docs/sad.md`, `docs/design.md`, `docs/screens.md`, `docs/stack.md` y `CHANGELOG.md`.

## Fase 2 — App Cliente y Flujos de Conversión (completada)
- `AuthShell` dividido editorial en escritorio (`ink` + assets propios o `liveShowcase` con `CategoryLeadersShowcase` + `TicketDivider`) para `/ingresar`, `/registrarse`, `/demo` (grilla equilibrada de 3 columnas con acentos por rol), `/sumar-comercio` y pasos de cuenta.
- `/mis-sellos`: resumen real de cartones, sellos vigentes y recompensas listas; `StampCard` con sombra celebratoria `lime`, `TicketDivider` y transición suave de barra.
- `/mi-qr`: ticket troquelado con anillo radial SVG sincronizado con la renovación de 30 s (RN-03).
- `/canjes/[redemptionId]`: ticket de canje con encabezado `lime`, código gigante mono, divisor troquelado y barra de tiempo restante.
- `/favoritos`, `/perfil` (íconos en accesos y sesiones + hover suave) y panel del asistente con encabezado oscuro `ink` + `lime`.

## Fase 3 — Operación: Modo Caja, Panel Dueño y Admin (completada)
- `SideNav` sticky de alto completo (`h-dvh`) con bloque de contexto en `sunken`, hover consistente y separador de pie.
- `OwnerPanelShell`, `OwnerMerchantPicker` (tarjetas interactivas con `Store` + `ChevronRight` y `EmptyState`) y `AdminShell` (navegación móvil en chips activos, `bg-cream` y `Banner` para estados de sesión/acceso).
- `CashierScreen` (`/caja` y `/caja/[merchantId]`): encabezado `ink` con borde `orange`, enlace `"Salir"` destacado y botones de selección de comercio con ícono `Store`.
- `AdminMerchantList` y `AdminModerationScreen`: `PageHeader`, filtros en `Card`, tablas en contenedor `border-2 border-ink shadow-md` con `thead` `bg-sunken`, `Banner` para avisos/errores, `EmptyState` y paginación con `Button`.
