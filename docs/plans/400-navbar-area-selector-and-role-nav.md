# Plan #400 — Rediseño del navbar con selector de zona aproximada, accesos por rol y menú de cuenta

## Objetivo
Rediseñar `TopNav` para acompañar la evolución editorial de la portada, sumar un selector de zona aproximada en memoria (`RNF-09`, Ley 25.326), adaptar los accesos por rol (`visitante`, `cliente`, `dueño`, `empleado`, `admin`), incorporar un menú desplegable de cuenta (`AccountMenu`) y eliminar los accesos duplicados en `AuthenticatedWelcomeStrip`.

Alcance 100 % frontend (`apps/web`): **sin migraciones de base de datos ni cambios en la API**.

## Fases
1. **Fase 1 — Zonas de Corrientes y contexto compartido en memoria**
   - `apps/web/src/lib/merchants/corrientes-zones.ts`: 12 zonas reales de Corrientes capital, opciones de radio (`1 km`, `2 km`, `5 km`, `10 km`), `formatRadiusKm` y `describeApproximateArea` (nunca dirección exacta).
   - `apps/web/src/lib/merchants/user-location-context.tsx`: `UserLocationProvider`, `EnsureUserLocationProvider` y `useSharedUserLocation()` reutilizando `useUserLocation()`, siempre redondeado a ~100 m, solo en memoria, conservando la zona manual si el GPS falla y limpiando zona y GPS al cerrar sesión o cambiar de cuenta (`RNF-09`).
   - Conectar `merchant-keys.ts`, `use-nearby-merchants-list.ts`, `merchant-map.tsx`, `merchant-map-canvas.tsx` y `merchants-directory.tsx`.
2. **Fase 2 — Píldora de Zona y Modal `AreaSelectorDialog`**
   - `apps/web/src/components/navigation/area-picker-canvas.tsx`: mapa Leaflet (`ssr: false`, `ResizeObserver`, `Circle` con `.cartio-map-radius`, marcador naranja arrastrable sin `style` inline).
   - `apps/web/src/components/navigation/area-selector-dialog.tsx`: 12 zonas y puntos de referencia de Corrientes, selector de radio, mapa de área, GPS aproximado (mantiene el modal abierto ante error sin perder la zona manual) y `"Ver toda la ciudad"`. Borrador sincronizado al montar el cuerpo solo mientras `open === true`.
3. **Fase 3 — Navegación contextual (`TopNav`), `AccountMenu` y limpieza de portada**
   - Anclas `#mejor-puntuados` y `#roles` en portada (`scroll-mt-20`, `tabIndex={-1}`).
   - `topNavigationFor` y `VISITOR_LANDING_SECTIONS` en `apps/web/src/lib/navigation/destinations.ts` (conservando `navigationFor` intacto para `BottomNav`, e incluyendo `Escanear` en `TopNav` para `customer`, `owner` y `staff`).
   - `useOptionalSession()` en `apps/web/src/lib/auth/session-provider.tsx` (sin exponer `client`).
   - `apps/web/src/components/navigation/account-menu.tsx` (disclosure accesible con `aria-expanded` / `aria-controls`, sin `role="menu"`, lista blanca fail-closed por rol `RN-27`, `Mis reseñas` solo con `emailVerified === true` según `RN-22`, teclado `ArrowDown`/`ArrowUp`/`Escape` y logout).
   - Rediseño editorial sólido (`bg-cream`, `min-h-11`, `Crear cuenta` en `blue`, salto a una fila en `xl:`, scroll-spy que limpia al volver al hero y `<Link>` fuera de `/`) de `apps/web/src/components/navigation/top-nav.tsx`, integración en `app-shell.tsx` y limpieza de `AuthenticatedWelcomeStrip` en `home-hero-stage.tsx`.
4. **Fase 4 — Tests, documentación, verificación acotada y `/evaluate`**
   - Tests nuevos y actualizados con `axe` (`corrientes-zones`, `user-location-context`, `area-picker-canvas`, `area-selector-dialog`, `account-menu`, `destinations`, `top-nav`, `navigation-bars`, `app-shell`, `home-landing`, `use-nearby-merchants-list`, `merchants-directory`, `merchant-map`, `session-provider`).
   - Sincronización de `GLOSSARY.md`, `docs/screens.md`, `docs/design.md`, `docs/sad.md` y `CHANGELOG.md`.
   - `lint:changed`, `typecheck -w apps/web`, tests afectados y `build -w apps/web`.

## Reglas referenciadas
`RNF-09`, `RN-22`, `RN-27`, ADR 0009, ADR 0010, ADR 0013.
