# Plan #97 — Mapa y "Cómo llegar" (12.4)

- **Issue:** [#97](https://github.com/zgfnicolas/cartio/issues/97) (Spec [#25](https://github.com/zgfnicolas/cartio/issues/25), HU-03 y HU-05)
- **Rama prevista:** `feat/97-mapa-y-como-llegar` desde `develop`

## Contexto

- La API del viewport `GET /api/v1/merchants/map` ([#96](https://github.com/zgfnicolas/cartio/issues/96)) ya está mergeada en `develop` con su contrato compartido en `@cartio/shared`: `merchantMapQuerySchema`, `merchantMapPinSchema`, `merchantMapResponseSchema`, `MAP_MAX_SPAN_DEGREES = 1`, `MAP_DEFAULT_LIMIT = 100` y `MAP_MAX_LIMIT = 200`.
- El listado con filtros en URL (`parseMerchantFilters`, `serializeMerchantFilters` en `apps/web/src/lib/merchants/filters.ts`) y la geolocalización solo en memoria (`useUserLocation`, `LocationPermissionDialog`) ya existen en `apps/web` (#75 y #95).
- El botón **"Cómo llegar"** de la ficha (HU-05) ya está implementado en `apps/web/src/components/merchant-profile/merchant-profile-screen.tsx` usando `buildDirectionsHref` (`apps/web/src/lib/merchant-profile/format.ts`). En este ticket se valida su cobertura de test en pantalla y también se ofrece el enlace en la tarjeta flotante del mapa.

## Decisiones aplicadas

1. **Dependencias (`docs/stack.md`):** usar `leaflet@1.9.4`, `react-leaflet@5.0.0`, `react-leaflet-cluster@4.1.3` y `@types/leaflet@1.9.22` (`devDependencies`) en `apps/web`. Al arrancar la Fase 1 se verifican en el registro de npm y se pide confirmación antes de instalar (límite de `AGENTS.md`).
2. **CSP para teselas de OpenStreetMap (`apps/web/src/lib/security-headers.ts` y `apps/web/proxy.ts`):** sumar el origen de las teselas a `img-src` mediante `parseTileOrigin(process.env.NEXT_PUBLIC_MAP_TILES_URL, isDev)` con respaldo `https://tile.openstreetmap.org` (sin comodines y solo `https:` en producción; en desarrollo también `http:` si apunta a un servidor local). Los `L.divIcon` propios no usan atributos HTML `style="..."` para respetar `style-src 'self' 'nonce-...'` en producción (Leaflet posiciona los marcadores por CSSOM).
3. **CSS de terceros en cascade layers (`apps/web/src/styles/globals.css`):** declarar `@layer theme, base, vendor, components, utilities;` arriba de todo e importar `leaflet/dist/leaflet.css` y `leaflet.markercluster/dist/MarkerCluster.css` con `layer(vendor)` desde `globals.css` (nunca desde el componente). Los ajustes de controles, foco visible y popup van en `@layer components`.
4. **Carga diferida y sin SSR:** `MerchantMap` carga `MerchantMapCanvas` con `next/dynamic(..., { ssr: false, loading: () => <MerchantMapSkeleton /> })`. En móvil en la vista `"Lista"` no se monta, evitando descargar Leaflet hasta que el usuario pasa a `"Mapa"`.
5. **Ejes, viewport y debounce (`apps/web/src/lib/merchants/map.ts` y `use-merchant-map.ts`):**
   - Conversión `{ longitude, latitude } ↔ [latitude, longitude]` centralizada en `toLeafletLatLng` y `boundsToMapViewport` (redondeado a 4 decimales para mejorar el acierto de caché).
   - Centro inicial: ubicación del usuario si `useUserLocation` está `ready`; si no, `NEXT_PUBLIC_MAP_CENTER` con respaldo en Corrientes (`-27.4692, -58.8306`) y zoom `14`.
   - Debounce de `250 ms` sobre `moveend`/`zoomend` con `AbortSignal` de TanStack Query y `keepPreviousData`.
   - Si el span del viewport supera `MAP_MAX_SPAN_DEGREES` (`1°`), pausar la consulta y mostrar el aviso `"Acercá el mapa para ver comercios en esta zona"`. Si `response.truncated` es `true`, mostrar un aviso discreto invitando a acercar para ver más resultados.
6. **UI alineada a `docs/design.md` y `docs/screens.md` (`09c-mapa-mobile` y `09-descubrir-desktop`):**
   - Marcadores con `L.divIcon`: normal de 40 px con logo en `paper` o iniciales en `orange-soft`/`blue-soft` por id; seleccionado de 52 px en `orange` con `stroke-thick`; cluster en `blue` con la cantidad en `mono`; ubicación del cliente como punto `blue` con aro `paper`.
   - Botón `"Centrar en mi ubicación"` (cuadrado de 44 px con ícono de mira en móvil y con etiqueta visible en escritorio; reutiliza `LocationPermissionDialog` y se oculta si el permiso está denegado o el navegador no soporta geolocalización).
   - Tarjeta flotante propia (`MerchantMapCard`) sobre el borde inferior del mapa (cerrable con botón y `Escape`) con nombre (`h3`), tipo · distancia aproximada (calculada por Haversine en `map.ts` si hay ubicación) · puntuación o `"Nuevo"` (RN-14), estado abierto/cerrado, enlace `"Ver ficha"` (`/comercios/[slug]`) y enlace externo `"Cómo llegar"` (`variant="blue"`).
   - En móvil y tablet (`< lg`): barra segmentada `"Lista | Mapa"` (`SegmentedTabs`) sincronizada en la URL con `?view=map` (conservando filtros). En escritorio (`>= lg`): vista dividida de dos columnas con lista y mapa visibles a la vez (conservando la barra horizontal y hoja de filtros); la tarjeta seleccionada en el mapa se resalta con `border-blue` en la lista.

## Archivos a crear o modificar

### Fase 1 — Dependencias, CSP, CSS en capas y utilidades del mapa

- `apps/web/package.json` y `package-lock.json` (instalación de `leaflet`, `react-leaflet`, `react-leaflet-cluster` y `@types/leaflet`)
- `apps/web/src/lib/security-headers.ts` (`parseTileOrigin` y actualización de `buildContentSecurityPolicy`)
- `apps/web/proxy.ts` (leer `NEXT_PUBLIC_MAP_TILES_URL` y pasarlo a `buildContentSecurityPolicy`)
- `apps/web/src/lib/security-headers.test.ts`
- `apps/web/src/styles/globals.css` (`@layer` orden, `@import` de Leaflet/MarkerCluster en `layer(vendor)` y ajustes en `@layer components`)
- `apps/web/src/lib/merchants/map.ts` (parseo de `NEXT_PUBLIC_MAP_CENTER`, `toLeafletLatLng`, `boundsToMapViewport`, `isViewportTooWide`, distancia Haversine y armado de query `/merchants/map`)
- `apps/web/src/lib/merchants/map.test.ts`
- `apps/web/src/lib/merchants/use-merchants-list.ts` (`merchantKeys.map`)
- `apps/web/src/lib/merchants/use-merchant-map.ts`

### Fase 2 — Componentes del mapa e integración en `MerchantsDirectory`

- `apps/web/src/components/merchants/merchant-map-skeleton.tsx`
- `apps/web/src/components/merchants/merchant-map-card.tsx`
- `apps/web/src/components/merchants/merchant-map-canvas.tsx`
- `apps/web/src/components/merchants/merchant-map.tsx` (`next/dynamic` con `ssr: false`)
- `apps/web/src/components/merchants/merchant-card.tsx` (prop `selected` para resaltar con `border-blue`)
- `apps/web/src/components/merchants/merchants-directory.tsx` (barra segmentada `"Lista | Mapa"` en `< lg`, `?view=map`, vista dividida en `lg+` y selección sincronizada)
- `apps/web/app/page.tsx` (ajuste de ancho máximo para la vista dividida en escritorio)

### Fase 3 — Tests, accesibilidad y cierre

- `apps/web/src/components/merchants/merchant-map.test.tsx` (MSW + mock ligero de `react-leaflet` / `react-leaflet-cluster` + `axe-core`)
- `apps/web/src/components/merchants/merchants-directory.test.tsx` (cambio `"Lista | Mapa"`, persistencia de filtros y selección)
- `apps/web/src/components/merchant-profile/merchant-profile-screen.test.tsx` (reforzar aserciones de `target` y `rel` en el enlace `"Cómo llegar"` de HU-05, ya presente en `develop`)
- `CHANGELOG.md` (y `docs/stack.md` si cambia alguna nota de versión al verificar en npm)

## Fases de ejecución

1. **Fase 1 — Dependencias, CSP, CSS en capas y utilidades del mapa**
   - Con confirmación del usuario, verificar e instalar las dependencias de Leaflet en `apps/web`.
   - Configurar CSP para teselas OSM, agregar los `@import ... layer(vendor)` en `globals.css` e implementar `map.ts` y `use-merchant-map.ts`.
   - **Verificación:** `npm run lint:changed`, `npm run typecheck -w apps/web`, `npx vitest run -w apps/web src/lib/merchants/map.test.ts src/lib/security-headers.test.ts`.
2. **Fase 2 — Componentes del mapa e integración en `MerchantsDirectory`**
   - Implementar `MerchantMapSkeleton`, `MerchantMapCard`, `MerchantMapCanvas`, `MerchantMap` e integrarlos en `MerchantsDirectory`, `MerchantCard` y `app/page.tsx`.
   - **Verificación:** `npm run lint:changed`, `npm run typecheck -w apps/web`, `npm run test:web:changed`.
3. **Fase 3 — Tests de mapa, directorio, HU-05, accesibilidad y cierre**
   - Cubrir recarga por viewport, marcadores/grupos, tarjeta flotante, `"Cómo llegar"` (HU-05) y accesibilidad con `axe-core`; actualizar `CHANGELOG.md`.
   - **Verificación de cierre:** `npm run lint:changed`, `npm run typecheck`, `npm run build`, `npm test -w apps/web` y `/evaluate`.

## Fuera de alcance

- Selector de ubicación en el mapa para alta y edición de comercios ([#98](https://github.com/zgfnicolas/cartio/issues/98)).
