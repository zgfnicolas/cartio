# Plan #239 — Mejorar UX/UI de listado y mapa y corregir geolocalización

- **Issue:** [#239](https://github.com/zgfnicolas/cartio/issues/239)
- **Rama:** `fix/239-experiencia-listado-y-mapa` desde `develop`

## Diagnóstico

1. **Despliegue de la API en Render (`cartio-api-dev`):** `GET /api/v1/merchants/map` ya está en `develop` (#233), pero `cartio-api-dev` todavía corre una versión anterior (devuelve 404). Requiere redeploy manual desde el panel de Render.
2. **Layout partido en escritorio y mapa comprimido:** desde `lg` (`1024px`), `MerchantsDirectory` forzaba dos columnas permanentes (`58% / 42%`) ocultando el selector `"Lista | Mapa"`, y `MerchantMapCanvas` no ejecutaba `invalidateSize()` tras el montaje dinámico con `next/dynamic`.
3. **Geolocalización y feedback del mapa:**
   - `useUserLocation` solo intentaba `enableHighAccuracy: false`, fallando sin reintento GPS en dispositivos que lo requieren.
   - Al denegarse el permiso o abrir por HTTP sin contexto seguro, se ocultaban `"Cerca tuyo"` y `"Centrar en mi ubicación"` en silencio sin mostrar un banner claro en la vista mapa.
   - Activar `"Cerca tuyo"` no recentraba automáticamente el mapa, no dibujaba el círculo del radio detectado alrededor del usuario ni ofrecía un atajo a Corrientes cuando la zona detectada estaba vacía.

## Fases de ejecución

### Fase 1 — Layout unificado `Lista | Mapa` y `ResizeObserver` en Leaflet

- **`apps/web/app/page.tsx`:** unificar el contenedor en `max-w-6xl` y conservar el encabezado (`Comercios` + bajada) en el fallback de `<Suspense>` para evitar saltos en SSR y tests.
- **`apps/web/src/components/merchants/merchants-directory.tsx`:** eliminar el modo partido `58% / 42%` y mostrar en **todos los tamaños** un encabezado integrado con el título `"Comercios"` a la izquierda y el selector `"Lista | Mapa"` (con íconos `List` y `Map`) a la derecha. En **Lista**, grilla de 1 / 2 / 3 columnas (`sm:grid-cols-2 lg:grid-cols-3`); en **Mapa**, mapa a ancho completo (`?view=map`) sin descargar Leaflet mientras está en Lista.
- **`apps/web/src/components/merchants/merchant-map-canvas.tsx`:** agregar `ResizeObserver` y `map.invalidateSize()` en `MapViewportController` para asegurar el render completo de Leaflet al montar dinámicamente.
- **Verificación:** `npm run format:changed`, `npm run lint:changed`, `npm run typecheck -w apps/web`, `npm test -w apps/web -- app/page.test.tsx src/components/merchants/merchants-directory.test.tsx src/components/merchants/merchant-map.test.tsx`.

### Fase 2 — Geolocalización resiliente, radio visual en el mapa y cierre

- **`apps/web/src/lib/merchants/use-user-location.ts`:** fallback automático a `enableHighAccuracy: true` cuando `enableHighAccuracy: false` falla por `unavailable` o `timeout`, más detección de contexto no seguro (`!window.isSecureContext`).
- **`apps/web/src/components/merchants/merchants-directory.tsx` y `merchant-map.tsx`:** mostrar un `Banner` claro en lista y mapa ante permiso denegado, error o contexto HTTP no seguro; recentrar automáticamente el mapa al activarse `userLocation`; mostrar botón `"Ver la zona con comercios"` cuando no haya resultados en la zona actual.
- **`apps/web/src/components/merchants/merchant-map-canvas.tsx`:** dibujar el círculo del radio cercano (`Circle` de `react-leaflet`) alrededor de `userLocation` junto con los marcadores de cada comercio.
- **Cierre:** actualizar tests (`use-user-location.test.ts`, `merchants-directory.test.tsx`, `merchant-map.test.tsx`), `CHANGELOG.md` y `docs/screens.md`; correr `lint:changed`, `typecheck`, `build -w apps/web` y `/evaluate`.

## Estado

- [x] **Fase 1:** layout `Lista | Mapa` unificado y `ResizeObserver` en Leaflet.
- [x] **Fase 2:** reintento con GPS, avisos de ubicación visibles, recentrado, círculo del radio y atajo a Corrientes.
  - El test `muestra error transitorio de ubicación…` quedó desactualizado por el reintento con GPS: ahora falla los dos primeros intentos y verifica las dos llamadas.
  - `docs/screens.md` › "Listado y mapa (HU-02 y HU-03)" (filas 52 a 55) registra las diferencias con el artefacto, que hay que pasarle.
  - `CHANGELOG.md` en "Sin publicar › Corregido".
- [x] `format:changed`, `lint:changed` y `typecheck -w apps/web` en verde; 105 tests de listado, mapa y ubicación en verde.
- [x] `build -w apps/web` en verde.
- [x] `/evaluate` (2026-12-13): sin hallazgos altos y 6 medios, resueltos en este PR:
  - tests nuevos del `ResizeObserver` y `invalidateSize`, del círculo y el atajo, del aviso sin HTTPS en lista y mapa, y del reintento con GPS (timeout con éxito, permiso denegado y resultado obsoleto descartado): 112 tests en verde;
  - el botón dice "Ver la zona con comercios" y vuelve al centro configurado (`NEXT_PUBLIC_MAP_CENTER`), en vez de nombrar la ciudad;
  - `docs/screens.md` remite a las diferencias 52, 54 y 55 en HU-02 y HU-03.
  - Quedan como opcionales los chequeos `typeof` defensivos del `ResizeObserver` y la serialización del valor en `assertNever`.
- [ ] PR #240 hacia `develop` con `Closes #239`: falta la aprobación y el CI en verde.
- [ ] **Render `cartio-api-dev`:** *Manual Deploy → Deploy latest commit*. Sin eso `GET /api/v1/merchants/map` da 404 y el mapa no muestra pines.
- [ ] Verificación visual a 375 px y 1280 px con la API ya redesplegada.
