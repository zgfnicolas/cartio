# Layout, overlays, motion y contenido

## Ownership
| El componente controla | El padre (layout) controla |
|---|---|
| Padding, `gap` interno, grilla interna, tipografía, fondo, borde, estados | Posición, márgenes y espacio entre hermanos, columnas, ancho disponible |

Por eso la tarjeta de comercio no tiene margen: la lista le da `gap-6` (`space-6` entre tarjetas, docs/design.md).

## Layout intrínseco
- Flexbox para una dimensión (barras, chips, stacks); Grid cuando importan filas y columnas; `subgrid` para alinear el pie de tarjetas vecinas.
- `minmax(0, 1fr)` y `min-w-0` en columnas o hijos flex con texto largo.
- Grilla automática: `grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr))`.
- `position: absolute` solo para decoración o anclaje explícito, nunca para layout.
- Alturas completas en mobile con unidades dinámicas (`dvh`/`dvb`): la hoja inferior y la caja no quedan tapadas por la barra del navegador.

## Container queries
```css
@layer components {
  .stamp-card-host { container: stampCard / inline-size; }
  .stamp-card-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 0.75rem; }
  @container stampCard (inline-size < 18rem) {
    .stamp-card-grid { grid-template-columns: repeat(4, 1fr); }
  }
}
```
Media queries solo para condiciones globales: el shell del panel desde 1024 px, `prefers-*`, `pointer`/`hover`, `forced-colors`. Breakpoints en `rem` (escalan con el zoom), donde el contenido se rompe.

## Overlays y apilamiento
- Diálogos, hojas, menús y tooltips van al **top layer** (`<dialog>`, `popover`): no necesitan `z-index` ni portales. Preferí las primitivas de shadcn, que ya resuelven foco y teclado.
- Anclar un menú a su disparador con anchor positioning, con fallback:
```css
@layer components {
  .menu-disparador { anchor-name: --menu; }
  .menu {
    position: absolute;
    position-anchor: --menu;
    position-area: block-end span-inline-end;
    position-try-fallbacks: flip-block, flip-inline;
  }
  @supports not (anchor-name: --x) {
    .menu { /* posición calculada por la primitiva headless */ }
  }
}
```
- El mapa de Leaflet tiene su propio apilamiento interno: el contenedor del mapa lleva `isolation: isolate` para que sus `z-index` no compitan con el header sticky ni con la hoja inferior.

## Motion
El movimiento es opt-in. La mecánica de cartón (subir y bajar con `transform`) va en 120 ms y con `prefers-reduced-motion` solo cambia la sombra:
```css
@layer components {
  .hoja { opacity: 0; translate: 0 1rem; }
  .hoja:popover-open { opacity: 1; translate: 0 0; }
  @media (prefers-reduced-motion: no-preference) {
    .hoja { transition: opacity 150ms ease, translate 150ms ease, display 150ms allow-discrete, overlay 150ms allow-discrete; }
    @starting-style { .hoja:popover-open { opacity: 0; translate: 0 1rem; } }
  }
}
```
- Animá solo `transform`/`translate`/`opacity`.
- El rebote de 200 ms del sello nuevo (docs/design.md) va dentro de `prefers-reduced-motion: no-preference`.
- `will-change` solo en un elemento concreto y medido.

## Tipografía y contenido extremo
- Tamaños en `rem`; si hay `clamp()`, con un término en `rem`, para que el zoom de texto funcione.
- `text-wrap: balance` en títulos y `text-wrap: pretty` en párrafos de reseñas.
- Nombres de comercio largos: `line-clamp-2` (máximo dos líneas, docs/design.md) más el nombre completo accesible.
- URLs e IDs largos: `overflow-wrap: anywhere`.
- `lang="es-AR"` en el `<html>` para que `hyphens: auto` funcione.
- Fuentes de Fontsource con `font-display: swap`; si hay salto de layout al cargar, ajustá la fuente de respaldo (`size-adjust`).
