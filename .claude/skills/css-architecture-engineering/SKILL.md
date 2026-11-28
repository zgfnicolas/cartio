---
name: css-architecture-engineering
description: Arquitectura del CSS de Cartio que no se resuelve con utilities de Tailwind — orden de cascade layers en globals.css, CSS de terceros (Leaflet, markercluster) dentro de una capa, especificidad baja con :where y @scope, política de features por Baseline con @supports, layout intrínseco y ownership padre/componente, container queries, overlays en el top layer (dialog, popover, anchor positioning), motion opt-in con @starting-style, logical properties, accesibilidad WCAG 2.2 aplicada al CSS (foco, reflow a 320 px, text spacing, forced colors) y pruebas visuales. Usala cuando escribas CSS propio, estilices HTML que no controlás (popups y marcadores de Leaflet, el lector de QR), aparezca un "mi clase no aplica", haya que decidir si una feature de CSS se puede usar, o se arme un overlay, una animación o un layout complejo.
---

# Arquitectura CSS

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/web.md`, `docs/design.md` o `docs/adr/`, mandan esos.

Cartio estiliza con Tailwind v4 (`tailwind-shadcn-design-system` es la skill del día a día). Esta skill cubre lo que queda afuera de las utilities: la cascada, el CSS de terceros, las features nuevas y las reglas de CSS que hacen cumplir la accesibilidad.

**Principio:** cada estilo tiene un dueño, la cascada es deliberada y cada cambio tiene un impacto local y predecible. La pregunta no es "cómo lo piso", sino "qué capa, token, variante o layout debería ser el dueño de este estilo".

## 0. Reglas duras
- Todo el CSS, propio y de terceros, dentro de una capa. El CSS sin capa le gana a cualquier capa.
- Sin IDs ni selectores de más de 3 niveles; `!important` solo con un comentario que diga el motivo.
- Componentes sin margen externo ni posición: el padre controla el layout.
- Solo tokens de docs/design.md; nunca hex, radios ni sombras sueltos.
- Componentes reutilizables que responden a su contenedor (container queries), no al viewport.
- Foco visible, motion opt-in, color nunca como única señal, reflow a 320 px sin scroll horizontal.
- Logical properties por defecto (`margin-inline`, `padding-block`, `inset-inline-start`).
- Features según su estado Baseline (§1), con `@supports` y fallback cuando no son de uso general.

## 1. Política Baseline
| Estado | Uso |
|---|---|
| Widely available | Libre |
| Newly available | Con un fallback útil, porque los celulares de gama media actualizan tarde |
| Limited | Solo mejora progresiva: la experiencia base funciona sin la feature |

Estado aproximado a noviembre de 2026. Verificalo en MDN o web.dev/baseline antes de usar (la skill `modern-web-guidance` ayuda):
- **Widely:** Grid, subgrid, `gap`, cascade layers, `:is()`/`:where()`, `:has()`, container size queries y unidades `cq*`, nesting, `:focus-visible`, logical properties, `aspect-ratio`, `clamp()`, `oklch()`, `color-mix()`, `prefers-*`.
- **Newly:** `@scope`, anchor positioning, `popover`, `@starting-style`, `@property`, `text-wrap: balance/pretty`, view transitions en el mismo documento, `content-visibility`, `:user-invalid`.
- **Limited:** container style queries, scroll-driven animations, view transitions entre documentos, `contrast-color()`, `field-sizing`.

No agregues fallbacks para lo Widely: es código muerto.

## 2. Referencias
| Archivo | Cuándo |
|---|---|
| [references/cascade-and-third-parties.md](references/cascade-and-third-parties.md) | Orden de capas en `globals.css`, Leaflet, especificidad, `@scope`, "mi clase no aplica" |
| [references/layout-overlays-motion.md](references/layout-overlays-motion.md) | Ownership, layout intrínseco, container queries, top layer y anchor positioning, motion, tipografía y contenido largo |
| [references/accessibility-and-testing.md](references/accessibility-and-testing.md) | WCAG 2.2 aplicada al CSS, forced colors, performance, matriz visual, antipatrones, Definition of Done |

Skills relacionadas: `tailwind-shadcn-design-system`, `semantic-html-seo-a11y`, `web-rendering-performance`, `modern-web-guidance`.
