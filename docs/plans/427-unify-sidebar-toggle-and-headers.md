# 427 — Unifica el toggle ghost y quita cabeceras repetidas en los sidebars

- **Issue:** `#427`
- **Rama:** `feat/427-unifica-toggle-y-cabecera-sidebars`
- **Alcance:** solo `apps/web` y documentación (`docs/screens.md`, `docs/design.md`, `CHANGELOG.md`). Sin cambios en API, base de datos ni `@cartio/shared`.
- **Reglas referenciadas:** `RN-24`, `RN-27`, `RN-41` (`RN-21` es contexto heredado de `OwnerPanelShell`, sin cambios en este ticket).

## Objetivo
Eliminar el espacio vacío superior y el recuadro innecesario del botón de contraer/expandir en `WorkspaceSidebar`, unificando los 4 espacios de trabajo (`ficha de comercio`, `perfil`, `panel del dueño` y `admin`):

1. **`WorkspaceSidebar`:** botón ghost (`border-transparent bg-transparent text-ink-muted hover:bg-sunken hover:text-ink`, 44×44 px, foco `outline-blue`) integrado en la misma fila que el primer título de sección cuando no hay `header`, evitando renderizar ese título por duplicado.
2. **`SideNav`:** agrega `sectionTitle` opcional y no fabrica una cabecera enmarcada de respaldo cuando faltan `header` y `subtitle`.
3. **`OwnerPanelShell`:** quita `header` y `collapsedHeader` del sidebar (`sectionTitle="Gestión"`) y muestra una franja compacta de `"Comercio activo"` (logo `size-8`, nombre y badge `Abierto ahora` / `Cerrado` de `RN-41`) al inicio de `<main>` en todos los viewports.
4. **`AdminShell`:** quita `header` y `collapsedHeader` del sidebar (`sectionTitle="Administración"`), eliminando la identidad repetida con `TopNav`, y diferencia el `aria-label` del `<nav>` móvil (`"Administración, navegación móvil"`) para evitar colisión de landmarks (`landmark-unique`) en `axe`.

## Archivos afectados
- `apps/web/src/components/navigation/workspace-sidebar.tsx`
- `apps/web/src/components/navigation/side-nav.tsx`
- `apps/web/src/components/owner/owner-panel-shell.tsx`
- `apps/web/src/components/admin/admin-shell.tsx`
- Tests: `workspace-sidebar.test.tsx`, `navigation-bars.test.tsx`, `owner-panel-shell.test.tsx`, `admin-shell.test.tsx`
- Docs: `docs/screens.md`, `docs/design.md`, `CHANGELOG.md`

## Verificación acotada
- `npm run format:changed`
- `npm run lint:changed`
- `npm run typecheck -w apps/web`
- Vitest sobre los 6 archivos de test afectados (`workspace-sidebar`, `navigation-bars`, `owner-panel-shell`, `admin-shell`, `profile-workspace-shell`, `merchant-profile-screen`)
- `npm run build -w apps/web`
