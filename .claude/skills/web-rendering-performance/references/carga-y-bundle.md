# Carga, bundle e interacción

## Splitting por ruta y lazy
```tsx
// app/router.tsx — cada ruta pesada en su propio chunk
const router = createBrowserRouter([
  { path: "/", element: <Layout />, children: [
    { index: true, lazy: () => import("../features/comercios/pantallas/Listado") },
    { path: "comercios/:slug", lazy: () => import("../features/comercios/pantallas/Ficha") },
    { path: "mapa", lazy: () => import("../features/mapa/pantallas/Mapa") },          // Leaflet solo acá
    { path: "escanear", lazy: () => import("../features/sellos/pantallas/Escanear") }, // lector de QR solo acá
    { path: "caja/*", lazy: () => import("../features/caja/rutas") },                 // panel del comercio
    { path: "admin/*", lazy: () => import("../features/admin/rutas") },
  ]},
]);
```
- `lazy` de React Router (o `React.lazy` + `<Suspense>`) por ruta; el fallback reserva la geometría final.
- Dentro de una pantalla, lazy de lo que se abre por interacción: el chat del asistente, el diálogo de denuncia.
- Lo que se ve al entrar no va lazy: el listado y la tarjeta de comercio.
- Imports directos de íconos (`lucide-react` exporta cada uno); sin barrels que arrastren módulos enteros.
- El CSS de Leaflet viaja con la ruta del mapa si el mapa está en su propio chunk (ver `css-architecture-engineering`).

## Prefetch por intención
- Al tocar o pasar el dedo por una tarjeta, precargá la ficha: `queryClient.prefetchQuery(comerciosKeys.ficha(id))` y el chunk de la ruta. No precargues todo el listado en el celular: gasta datos.
- Mientras el usuario completa el paso 1 de la reseña, se puede precargar el chunk del paso de fotos.

## Imágenes y fuentes
- Logos y fotos desde Supabase Storage: pedí el tamaño que se muestra, no el original (las transformaciones de imagen de Supabase o miniaturas generadas al subir; si no están disponibles en el plan gratuito, redimensioná en el cliente antes de subir).
- `width`/`height` o `aspect-ratio` siempre; `loading="lazy"` en todo lo que no se ve al entrar; `fetchpriority="high"` en la imagen principal de la ficha.
- Fuentes de Fontsource (empaquetadas, sin CDN externo), con `font-display: swap`. Solo los pesos que se usan: Bricolage 700–800, Inter variable y Space Mono 400 y 700 (docs/design.md).
- Los tiles de OpenStreetMap los pide Leaflet: no los precargues.

## Presupuestos de JS
Se fijan por pantalla, medidos comprimidos, y se ajustan con datos reales:
- **Entrada** (listado y ficha): lo mínimo, sin Leaflet ni el lector de QR.
- **Mapa, escanear y caja:** cada uno con su propio chunk.
- Un PR que suma una dependencia al front dice cuánto pesa y en qué chunk cae.

## INP y trabajo pesado
- La búsqueda filtra con `useDeferredValue`, así el input no se traba.
- Las listas largas se paginan desde la API; virtualizá solo si se midió el problema.
- El trabajo pesado del cliente (redimensionar la foto de la reseña, decodificar el QR) va fuera del hilo principal cuando se puede: `createImageBitmap` y `OffscreenCanvas`, o un Web Worker.
- El lector de QR procesa unos cuadros por segundo, no todos: decodificar a 60 fps quema batería y traba la UI.
- El mapa con muchos marcadores usa markercluster (docs/design.md).
- Con React Compiler, sin memoización manual salvo necesidad medida.
