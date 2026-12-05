# Cascada, especificidad y CSS de terceros

## Orden de capas
Tailwind v4 ya declara `theme, base, components, utilities`. El CSS de Cartio se integra en ese orden, no en paralelo:

```css
/* apps/web/src/styles/globals.css — el orden se declara una sola vez, arriba de todo */
@layer theme, base, vendor, components, utilities;

@import "tailwindcss";
@import "leaflet/dist/leaflet.css" layer(vendor);
@import "leaflet.markercluster/dist/MarkerCluster.css" layer(vendor);
/* fuentes, @theme y :root según docs/design.md */
```
- `vendor` va antes de `components` y `utilities`: así las clases de Cartio pueden pisar a Leaflet sin `!important`.
- `@import` va arriba, con `layer()`. Nunca un `@import` dentro de un bloque `@layer { }`.
- Si Next reordena el CSS entre chunks, importá el CSS de Leaflet desde `globals.css` y no desde el componente del mapa, para que quede dentro de la capa.

## Por qué "mi clase no aplica"
1. **CSS sin capa:** un `.title { color: red }` suelto, o un CSS de terceros importado sin `layer()`, le gana a toda utility. Metelo en una capa.
2. **Capa equivocada:** dentro de las capas, `utilities` > `components` > `base`.
3. **`!important` invertido:** entre capas, un `!important` en una capa anterior le gana a uno en una posterior. Por eso `!important` solo en utilities y con motivo.
4. **Estilos inline o de librerías por JS:** Leaflet escribe posiciones inline; no se pisan con capas. Para eso hay que cambiar la configuración de la librería, no el CSS.

## Especificidad
- Objetivo: una clase (0,1,0) por regla; máximo 0,3,0.
- `:where()` para defaults que tienen que poder pisarse con una clase: `:where(.content-review) :where(p) { margin-block: 0 0.75rem; }`.
- `:is()` para agrupar (toma la especificidad del argumento más fuerte).
- `@scope` para estilar un subárbol que no controlás, con límite inferior:

```css
@layer components {
  @scope (.leaflet-popup-content) to (.no-scope) {
    a { color: var(--color-blue); text-decoration: underline; }   /* enlaces en azul, nunca naranja */
    :focus-visible { outline: 2px solid var(--color-blue); outline-offset: 2px; }
  }
}
```
- `:has()` acotado al propio componente (`.field:has(> input:user-invalid)`), nunca `body:has(...)` para estados que deberían ser atributos.

## Marcadores y popups de Leaflet
Los marcadores son `L.divIcon` con HTML propio (docs/design.md › Marcador del mapa): usan las mismas clases de Tailwind que el resto, así que no necesitan CSS aparte. Lo que sí va en `@layer components`:
- Ajustes al contenedor del popup para que sea una pieza de cartón (borde `ink` de 2 px, `shadow-md`, radio `radius-md`), con `@apply` porque el HTML lo genera Leaflet.
- El foco visible en los controles de zoom.
- Nada que tape la atribución de OpenStreetMap: el mapa base no se recolorea.
