# Plan #404 — Alineación del panel del dueño, unificación de cuenta/perfil y navegación global

## Objetivo
Corregir inconsistencias visuales y de navegación en `apps/web` sin tocar la API ni la base de datos:
1. Quitar el rectángulo contenedor extra alrededor de "Usar mi ubicación aproximada" en `AreaSelectorDialog`.
2. Quitar el subrayado de `RoleBadge`, moverla de la barra horizontal de `TopNav` al encabezado interno de `AccountMenu` debajo del nombre y unificar nombres, orden e íconos entre `AccountMenu` y `/perfil` (`accountAccessItemsFor`).
3. Mostrar `TopNav` y `AppFooter` en todas las vistas (manteniendo `FlowHeader` en `< md` solo en `/escanear` y `/mi-qr`, y omitiendo `AppFooter` únicamente en `/caja`, `/escanear` y `/mi-qr`), quitando logos duplicados en `AuthShell` y `SideNav` y agregando `.no-print` a `TopNav`, `SideNav` y `AppFooter`.
4. Rediseñar `SideNav` del panel del dueño mostrando `MerchantLogo` + nombre del comercio sin "Panel del dueño" debajo, y estilizar "Cambiar de comercio" y "Volver a mi perfil" con bordes e íconos del sistema.
5. Alinear los formularios del panel del dueño y de administración (`PageHeader`, `Banner`, `Badge`, inputs estilizados, rango de precio legible con `formatPriceRangeText`, y botones custom de carga de imágenes sin `<input type="file">` nativo visible).
6. Reemplazar los textos `"Cargando …"` visibles por `<Skeleton>` con `aria-busy="true"` y `sr-only`.

## Reglas involucradas
- `RN-21` y `docs/roles.md` (el empleado opera únicamente en Modo caja y no accede al panel del dueño)
- `RN-22` (`Mis reseñas` y membresías solo con email verificado)
- `RN-24` (comercio desactivado no monta el panel)
- `RN-26` (recompensas y productos archivados)
- `RN-27` (el admin nunca ve accesos de cliente; fallo cerrado sin rol)
- `RN-40`, `RN-41` (días y horarios de Argentina sin superposición)
- `RNF-05`, `RNF-09` (accesibilidad WCAG 2.2 AA y privacidad de ubicación en memoria)

## Fases
1. **Fase 1:** `AreaSelectorDialog`, `RoleBadge`, `accountAccessItemsFor` en `destinations.ts`, `TopNav`, `AccountMenu` y `ProfileScreen`.
2. **Fase 2:** `AppFooter`, `AppShell`, `AuthShell`, `OwnerMerchantPicker` y `CashierScreen`.
3. **Fase 3:** `SideNav`, `OwnerPanelShell` (con `OwnerMerchantWorkspace` y `MerchantLogo`), `OwnerBottomNav` y `AdminShell`.
4. **Fase 4:** `OwnerProfileScreen`, `OwnerMenuScreen`, `OwnerMenuItemForm`, `OwnerProgramScreen`, `OwnerReviews` y `AdminMerchantForm` (incluyendo `formatPriceRangeText` en `<select>` de rango de precio).
5. **Fase 5:** Reemplazo de estados `"Cargando …"` por `<Skeleton>` con `role="status"` / `aria-busy="true"` y `sr-only` en vistas de dueño, admin y caja.
6. **Fase 6:** Tests actualizados y nuevos, actualización de `CHANGELOG.md`, `docs/screens.md` y `docs/design.md`, y verificación acotada (`typecheck -w apps/web`, `test:web:changed`, `build -w apps/web`, `lint:changed`).
