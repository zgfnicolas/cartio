# Plan #419: Rediseño de `/comercios/[slug]` y `/panel` + `/panel/[merchantId]/*` con `WorkspaceSidebar`

- **Issue:** [#419](https://github.com/zgfnicolas/cartio/issues/419)
- **Rama:** `feat/419-rediseno-comercio-panel-dueno-sidebar`
- **Alcance:** Ticket 2 de 2 — 100 % frontend (`apps/web`) y documentación (`docs/design.md`, `docs/screens.md`, `CHANGELOG.md`). Sin cambios de API ni base de datos.

## Objetivo

Reutilizar `WorkspaceSidebar` en el detalle público del comercio (`/comercios/[slug]`) y en el panel del dueño (`/panel` y `/panel/[merchantId]/*`), eliminar la barra sticky de categorías que tapaba los platos, agregar búsqueda y filtros rápidos por etiqueta en el menú, y sumar un pulso operativo de 30 días en `/panel/[merchantId]`.

## Cambios planificados

1. **`WorkspaceSidebar` (`apps/web/src/components/navigation/workspace-sidebar.tsx`):**
   - Agregar `mobileFlow?: 'desktop-only' | 'stacked'` (por defecto `'desktop-only'`) para que `/comercios/[slug]` mantenga un único `<aside>` en el DOM apilado en `< lg` y fijo colapsable (`w-72` ↔ `w-18`) desde `lg:`.
2. **`/comercios/[slug]` (`page.tsx`, `merchant-profile-skeleton.tsx`, `merchant-profile-screen.tsx`, `merchant-menu-section.tsx`, `merchant-reviews-section.tsx`):**
   - Layout de ancho completo delimitado entre `TopNav` y `AppFooter`.
   - `WorkspaceSidebar` colapsable con secciones (`Menú` / `Reseñas`), categorías del menú, descripción, horarios (`RN-41`), servicios, pagos y acciones (`Cómo llegar`, `Llamar`, `WhatsApp`, redes).
   - Menú sin barra sticky superpuesta, con buscador textual en el cliente, chips de filtro por etiqueta y `Destacados`, y salto a categorías en `< lg`.
   - Resumen visual superior en `MerchantReviewsSection` (`RN-10`, `RN-14`).
3. **`/panel` y `/panel/[merchantId]/*` (`owner-panel-shell.tsx`, `owner-bottom-nav.tsx`, `owner-profile-screen.tsx`, `owner-merchant-picker.tsx`):**
   - `OwnerPanelShell`: activa `SideNav collapsible` con estado `Abierto ahora`/`Cerrado` (`RN-41`), `collapsedHeader`, `"Ver ficha pública"` (`/comercios/[slug]`) y `collapsedFooter` de solo íconos (y `"Ver ficha pública"` en la hoja `"Más"` móvil cuando hay `slug`).
   - `OwnerProfileScreen`: franja superior `"Pulso rápido de los últimos 30 días"` usando `useMerchantMetrics` + `owner-profile` con degradación segura ante error o carga.
   - `OwnerMerchantPicker`: tarjetas con `MerchantLogo`, badge `Activo` (`RN-24`) y botón directo `"Modo caja"`.
4. **Tests y documentación:**
   - Actualizar `merchant-profile-screen.test.tsx`, `merchant-menu-section.test.tsx`, `merchant-reviews-section.test.tsx`, `owner-panel-shell.test.tsx`, `owner-profile-screen.test.tsx`, `workspace-sidebar.test.tsx`, `docs/design.md`, `docs/screens.md` y `CHANGELOG.md`.

## Verificación acotada

- Prettier y ESLint sobre los archivos TS/TSX tocados.
- `npm run typecheck -w apps/web`.
- Tests puntuales y `npm run test:web:changed`.
- `npm run build -w apps/web`.
- Revisión `/evaluate` (6 agentes) antes de commit, push y PR a `develop`.
