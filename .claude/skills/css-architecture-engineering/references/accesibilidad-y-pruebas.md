# Accesibilidad aplicada al CSS, performance y pruebas

## WCAG 2.2 AA en CSS
| Criterio | Regla |
|---|---|
| 1.4.3 / 1.4.11 Contraste | Solo los pares de la tabla de docs/design.md (texto 4,5:1; bordes y foco 3:1) |
| 1.4.4 / 1.4.10 Zoom y reflow | `rem`, sin alturas fijas en contenedores de texto, sin scroll horizontal a 320 px (salvo el mapa) |
| 1.4.12 Espaciado de texto | Sin `height` fija ni `overflow: hidden` que corten texto con interlineado 1,5 |
| 2.4.7 / 2.4.11 Foco | `:focus-visible` con `outline` `azul` de 2 px (sobrevive a forced colors; `box-shadow` no); `scroll-padding-block-start` igual al alto del header sticky |
| 2.5.8 Targets | 44 px como mínimo en Cartio (48 en la caja), por encima del mínimo AA de 24 px |
| 1.4.1 Uso del color | Estado con ícono, texto o borde además del color |
| 2.3.3 Animación | Motion opt-in |

**Forced colors:** no rediseñar. Verificá que bordes, foco e íconos sigan visibles; las sombras duras desaparecen, y por eso el borde de 2 px es lo que separa las piezas. `forced-color-adjust: none` solo donde el color es contenido (el sello `lima` del cartón, si se pierde el significado).

## Performance
- Un solo punto de entrada CSS (`globals.css`); el bundler concatena.
- El CSS de Leaflet se carga con la ruta del mapa si el mapa está en un chunk aparte (ver `web-rendering-performance`).
- `content-visibility: auto` + `contain-intrinsic-size` en listas largas fuera de pantalla, solo si se midió el beneficio.
- `aspect-ratio` o `width`/`height` en logos y fotos de reseñas, para que no haya CLS.
- Optimizar selectores solo si DevTools muestra el problema; los `:has()` amplios son los sospechosos habituales.

## Pruebas
Matriz manual o automatizada por componente crítico (cartón de sellos, tarjeta de comercio, campo de formulario, popup del mapa):
- Anchos de contenedor: 280, 375 y 480 px.
- Contenido extremo: nombre de comercio largo, reseña muy larga, precio grande, sin logo, vacío, cargando, error.
- Zoom al 200 %, `prefers-reduced-motion: reduce`, `forced-colors: active`, solo teclado.

Si se suman herramientas (Playwright con `toHaveScreenshot` y `emulateMedia`, Stylelint con `selector-max-specificity`, `selector-max-id: 0` y `declaration-no-important`), son dependencias nuevas: proponelas y esperá confirmación.

## Antipatrones
CSS sin capa conviviendo con capas · CSS de Leaflet importado sin `layer()` · `@import` dentro de `@layer { }` · selectores de 4+ niveles o con IDs · `!important` para "arreglar" · componentes con margen externo · `.pantalla .componente` como variante encubierta · hex, px y sombras sueltos · breakpoints por modelo de teléfono · componentes reutilizables con media queries · `position: absolute` como layout · JS para posicionar tooltips · `z-index: 9999` · overlays fuera del top layer · `outline: none` sin reemplazo · foco solo con `box-shadow` · `:invalid` que marca errores antes de escribir · animaciones sin opt-in · alturas fijas en texto · `overflow: hidden` para tapar desbordes · propiedades físicas por defecto · features Limited sin fallback · fallbacks para lo Widely.

## Definition of Done
- Todo el CSS en capas, con el orden declarado una sola vez en `globals.css`; Leaflet en `vendor`.
- Especificidad baja; `!important` solo con motivo.
- Ownership respetado; container queries en componentes reutilizables; overlays en el top layer.
- Criterios de la tabla verificados, incluido forced colors.
- Features Newly y Limited con su fallback; matriz de prueba recorrida en los componentes críticos.
