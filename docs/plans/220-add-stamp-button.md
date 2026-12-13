# Plan: 10.9 · Un solo botón "Sumar sello" con selector Escanear | Mi QR (#220)

Fecha: 2026-12-13 · Issue: #220 (spec #23) · Rama: `feat/220-boton-sumar-sello` (desde `develop`) · PR hacia `develop` con `Closes #220` · Estado: aprobado; fases 1 y 2 hechas

## Contexto

`/escanear` (`scan-merchant-qr-screen.tsx`, con `ScanLayout`) y `/mi-qr` (`my-qr-screen.tsx` y `customer-qr-flow.tsx`, con `MyQrLayout`) ya usan `FlowHeader`. "Mis sellos" (`my-stamps-screen.tsx` y `visit-history-list.tsx`) solo ofrece "Escanear QR del comercio" + "O mostrá tu QR en la caja" en los estados vacíos. Sin cambios en la API ni en las reglas.

## Decisiones

1. **Selector:** componente nuevo `AddStampMethodNav` (`src/components/stamps/add-stamp-method-nav.tsx`) con `SegmentedNav` y dos `Link` ("Escanear" → `/escanear`, "Mi QR" → `/mi-qr`) y `aria-current="page"` en el actual. Va debajo del `FlowHeader` dentro de `ScanLayout` y `MyQrLayout`, en celular y escritorio, en todos los estados salvo los de la decisión 8. Las rutas siguen separadas: al cambiar, la pantalla anterior se desmonta (cámara apagada, QR sin renovar).
2. **Foco:** al tocar una pestaña se marca que hubo cambio; al montarse la pantalla nueva, el selector lleva el foco a su `h1` (con `tabIndex={-1}`). Si se entra directo por URL no se mueve el foco.
3. **Título:** "✕ Sumar sello" en las dos pantallas: `MyQrLayout` deja de recibir `title`.
4. **Botón "Sumar sello" en "Mis sellos":** un solo botón, debajo del título, visible con y sin cartones. Sin JavaScript: dos enlaces con el mismo texto, uno `md:hidden` a `/escanear` y otro `hidden md:inline-flex` a `/mi-qr` (en escritorio no se escanea cómodo, como `05-sello-desktop`); el oculto no está en el árbol de accesibilidad. Los estados vacíos de cartones e historial pierden sus botones y su enlace: el botón de arriba ya está a la vista.
5. **Un Primario a la vista (design.md):** "Sumar sello" es Primario, salvo cuando hay un "Canjear" Primario en un cartón: ahí pasa a Secundario.
6. Los enlaces de recuperación de los resultados de escanear se quedan.
7. **Barra inferior (cambio de alcance, pedido y aprobado después de la evaluación):** se sacan los destinos "Escanear" y "Mi QR", que el issue dejaba fuera de alcance. "Mi QR" queda en la barra superior.
8. **Después de `/evaluate`:** el administrador no ve el selector, se oculta mientras se confirma la visita, y "Sumar sello" solo pasa a Secundario con el email verificado.

## Fases

### Fase 1 · Código y tests

- `add-stamp-method-nav.tsx` y su test (pestaña actual marcada, foco al `h1` después de un cambio, no al entrar directo, axe).
- `ScanLayout` y `MyQrLayout` montan el selector; `MyQrLayout` sin `title`.
- `AddStampButton` en `my-stamps-screen.tsx`; estados vacíos sin acción en `my-stamps-screen.tsx` y `visit-history-list.tsx`.
- Ajustar los tests existentes (títulos "Mi QR" del encabezado, enlaces de los estados vacíos) y agregar: botón visible con y sin cartones, destino en celular y escritorio, Secundario si hay canje Primario. Los tests de ciclo de vida de cámara y QR no cambian.
- `npm test`, `npm run lint`, `npm run typecheck` en verde.

### Fase 2 · Documentación

- `docs/screens.md`: filas 48 a 51 en la tabla de diferencias (título del encabezado, selector, botón único), resueltas; fila 46 actualizada.
- `docs/design.md` › Navegación: el selector del flujo "Sumar sello".
- `CHANGELOG.md`: línea en "Sin publicar".
