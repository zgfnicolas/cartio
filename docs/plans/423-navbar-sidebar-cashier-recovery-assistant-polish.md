# Plan #423: Pulido de navbar sticky, sidebars sin duplicados, Modo caja, recuperación y ubicación del asistente

- **Issue:** [#423](https://github.com/zgfnicolas/cartio/issues/423)
- **Rama:** `feat/423-pulido-navbar-sidebar-caja-recuperacion-asistente`
- **Alcance:** 100 % frontend (`apps/web`) y documentación (`docs/design.md`, `docs/screens.md`, `CHANGELOG.md`). Sin cambios de API ni de base de datos.

## Cambios planificados

1. **Navbar `sticky` + sidebar alineado al scrollear (`top-nav.tsx`, `app-shell.tsx`):**
   - Agregar `className` opcional en `TopNav` (aplicado al `<header>`) y quitar el `<div>` envolvente en `AppShell` para que `TopNav` quede pegado arriba y `WorkspaceSidebar` no se separe al desplazar.
   - Compartir `areaDialogOpen` / `setAreaDialogOpen` / `openAreaSelector` desde `UserLocationProvider`.
2. **Sidebars sin cabeceras duplicadas (`profile-workspace-shell.tsx`, `merchant-profile-screen.tsx`):**
   - Quitar `header` y `collapsedHeader` de `WorkspaceSidebar` en `/perfil/*` y en `/comercios/[slug]`.
   - Mover `MerchantLogo` junto al `<h1>` en el encabezado principal de `/comercios/[slug]`.
3. **Rediseño de Modo caja (`cashier-screen.tsx`, `cashier-checkout.tsx`):**
   - Eliminar la banda negra redundante cuando `TopNav` está visible; mantener una barra compacta `bg-ink` solo durante `deliveryPending` (`RN-07`), sin botón `"Salir"`.
   - Rediseñar `/caja` con `PageHeader` y tarjetas en 2 columnas (`MerchantLogo`, rol, badge `Activo` `RN-24` y botón `"Abrir caja"`).
   - Agregar cabecera operativa integrada en `paper` en `/caja/[merchantId]` (`"Cambiar de comercio"` e `"Ir al panel"` para dueños) y convertir `"¿Qué querés hacer?"` en 3 tarjetas táctiles (`Cobrar con sello` en `orange`; `Escanear QR del cliente` y `Entregar canje con código` en `paper`).
4. **Recuperar contraseña (`app/recuperar-contrasena/page.tsx`, `password-recovery.tsx`):**
   - Activar `<AuthShell liveShowcase>` para mostrar la tarjeta dinámica `CategoryLeadersShowcase` a la izquierda.
   - Quitar el enlace redundante `"Volver a ingresar"` debajo del formulario y en `"Revisá tu correo"`.
5. **Asistente conectado a la ubicación del navbar (`user-location-context.tsx`, `assistant-provider.tsx`, `assistant-conversation.tsx`):**
   - Conectar `AssistantProvider` a `useSharedUserLocation()` para enviar por defecto `activeLocation` (redondeada a 100 m y solo en memoria, `RNF-09`).
   - Quitar el chip `"Usar mi ubicación"`, los banners de GPS y el diálogo duplicado del compositor.
   - En `location_required` y clarificaciones de `place` sin zona activa, ofrecer `"Elegir zona"` para abrir `AreaSelectorDialog` del navbar.
6. **Tests y documentación:**
   - Actualizar `app-shell.test.tsx`, `profile-workspace-shell.test.tsx`, `merchant-profile-screen.test.tsx`, `cashier-screen.test.tsx`, `password-recovery.test.tsx`, `assistant-panel.test.tsx`, `docs/design.md`, `docs/screens.md` y `CHANGELOG.md`.

## Verificación acotada

- Prettier y ESLint sobre los archivos TS/TSX tocados.
- `npm run typecheck -w apps/web`.
- `npm run test:web:changed`.
- `npm run build -w apps/web`.
- Revisión `/evaluate` (6 agentes) antes de commit, push y PR a `develop`.
