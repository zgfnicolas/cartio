# Plan #417: Sidebar modular colapsable y rediseño de `/demo`, `/perfil/*` y `/admin/*`

- **Issue:** [#417](https://github.com/zgfnicolas/cartio/issues/417)
- **Rama:** `feat/417-sidebar-modular-demo-perfil-admin`
- **Alcance:** Ticket 1 de 2 — 100 % frontend (`apps/web`) y documentación (`docs/design.md`, `docs/screens.md`, `CHANGELOG.md`). Sin cambios de API ni base de datos.

## Objetivo

Crear un sidebar modular estándar y colapsable (`WorkspaceSidebar`, delimitado verticalmente entre `TopNav` y `AppFooter`, con botón para contraer a solo íconos y expandir con persistencia visual) y aplicarlo en el rediseño de `/perfil/*` y `/admin/*`, dejando listo el primitivo para el Ticket 2 (`/comercios/[slug]` y `/panel/*`). En paralelo, rediseñar `/demo` con la vitrina dinámica `CategoryLeadersShowcase`, tarjetas horizontales y los textos ajustados.

## Cambios planificados

1. **`WorkspaceSidebar` (`apps/web/src/components/navigation/workspace-sidebar.tsx`) y `SideNav` (`side-nav.tsx`):**
   - `sticky top-(--top-nav-height) h-[calc(100dvh-var(--top-nav-height))]` con scroll interno independiente y clase `.no-print`.
   - Botón `PanelLeftClose` / `PanelLeftOpen` (`aria-expanded`, `aria-label`, `title`, área táctil de 44 px, persistencia en `localStorage` vía `useSyncExternalStore`).
   - Modo expandido (`w-64` o `w-72`) con cabecera, grupos de navegación, `body` opcional y pie; modo contraído (`w-18`) con solo íconos centrados (`title` + `sr-only`), `collapsedHeader` y `collapsedFooter`.
   - `SideNav` delega en `WorkspaceSidebar` con `collapsible={false}` por defecto para no exponer un colapso incompleto en `OwnerPanelShell` antes del Ticket 2 (`AdminShell` pasa `collapsible`).
2. **`/demo` (`apps/web/app/demo/page.tsx`, `demo-login-screen.tsx`):**
   - `AuthShell` con `liveShowcase` (`CategoryLeadersShowcase`) y sin `<AuthFooter>`.
   - Tarjetas de roles horizontales apiladas (`sm:flex-row`).
   - Textos actualizados: sin `"del seed"` y enlace `"ingresá acá"` hacia `/ingresar`.
3. **`/perfil/*` (`profile-workspace-shell.tsx`, `profile-screen.tsx`, `profile-photo.tsx`, `profile-name-form.tsx`, `sessions-screen.tsx`, `deactivation-screen.tsx`, `my-reviews-screen.tsx`):**
   - `ProfileWorkspaceShell` con `WorkspaceSidebar` en escritorio (`md+`) y diálogo accesible en celular (`md:hidden`), compartiendo `accountAccessItemsFor` (`RN-22`, `RN-27`).
   - Área derecha de `/perfil`: `PageHeader`, franja de resumen de cuenta diferenciada por rol (solo datos en memoria, sin endpoints nuevos), grilla equilibrada de 2 columnas para `Foto` y `Tus datos`, y `Memoria del asistente` (`RN-43`).
4. **`/admin/*` (`admin-shell.tsx`, `admin-merchant-list.tsx`, `admin-moderation-screen.tsx`):**
   - `AdminShell` usa `WorkspaceSidebar` colapsable con cabecera de identidad `Admin` y pie `Volver a mi perfil`.
   - `/admin/comercios`: franja superior de 3 KPIs reales (`Total`, `Activos`, `Desactivados`) y `Badge` en estado de la tabla.
   - `/admin/denuncias`: franja superior de 2 KPIs reales (`Denuncias abiertas`, `Reseñas ocultas`) y `OpenReview` alineado con `Badge`.
5. **Tests y documentación:**
   - Nuevo `workspace-sidebar.test.tsx`; actualización de tests de demo, perfil, sesiones, baja, reseñas y admin.
   - Actualización de `docs/design.md`, `docs/screens.md` y `CHANGELOG.md`.

## Verificación acotada

- Prettier y ESLint sobre los archivos TS/TSX tocados.
- `npm run typecheck -w apps/web`.
- Tests puntuales de los componentes tocados y `npm run test:web:changed`.
- `npm run build -w apps/web`.
- Revisión `/evaluate` (6 agentes) antes de commit, push y PR a `develop`.
