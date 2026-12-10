# Plan: 12.2 · "Cerca tuyo" en la web

Fecha: 2026-12-10 · Issue: #95 (spec #25) · Rama: `feat/95-cerca-tuyo-en-la-web` (desde `develop`) · PR hacia `develop` con `Closes #95` · Estado: Hecho (commit, push y PR hacia develop)

## Contexto

Un visitante, sin iniciar sesión, toca `"Cerca tuyo"`, otorga permiso de ubicación y ve el listado de comercios ordenado por cercanía con la distancia en metros o kilómetros en cada tarjeta, combinando los mismos filtros que el listado público (HU-02, RNF-05, RNF-09, RN-14, RN-24).

Si no da permiso (o su navegador no soporta geolocalización), el orden por cercanía no aparece y el listado sigue funcionando ordenado por **Puntaje ajustado**.

- **Estado del bloqueante y de la rama base:** `#75` (`9.1 · Listado con filtros en la URL`, PR #178) y `#78` (`Favoritos en la web`, PR #183) ya están mergeados en `origin/develop` (`0abd893c`), pero el `develop` local está en `91cc76d` (PR #165): en la Fase 0 hay que actualizar `develop` desde `origin/develop` antes de crear la rama del ticket.
- **Desacople con `#94` (`12.1 · API de cercanía`, spec #119):** `#94` todavía no está mergeado. Siguiendo `scripts/github/dependency-data.mjs`, el contrato Zod compartido se define en `packages/shared/src/merchants-nearby.ts` (alineado con Spec #25 y `#94`) y la web se desarrolla y testea con MSW sobre ese esquema, sin bloquearse por la API.
- **Lo que ya existe en `origin/develop` y se reutiliza (sin dependencias nuevas):**
  - `apps/web/src/components/merchants/`: `merchants-directory.tsx`, `merchant-filters-bar.tsx`, `merchant-filters-dialog.tsx`, `merchant-card.tsx` (con `FavoriteButton`), `merchant-list-skeleton.tsx`.
  - `apps/web/src/lib/merchants/`: `filters.ts` (`MerchantFilters`, `parseMerchantFilters`, `serializeMerchantFilters`, `toMerchantListApiQuery`), `use-merchants-list.ts` (`merchantKeys`, `useMerchantsList`).
  - `apps/web/src/components/ui/`: `dialog.tsx`, `button.tsx`, `card.tsx`, `badge.tsx`.
  - `apps/web/src/lib/api/client.ts` (`apiClient.post` con validación Zod de request y response, `ApiError`, aviso de servidor dormido RNF-10).
  - `apps/web/src/lib/security-headers.ts` ya incluye `Permissions-Policy: geolocation=(self)`.

## Criterios de aceptación (#95 / #25)

- [x] Permiso de ubicación pedido al tocar `"Cerca tuyo"` (nunca al cargar la página), con explicación previa.
- [x] Distancia en metros o kilómetros en cada tarjeta; sin permiso, el orden por cercanía no aparece y el listado sigue funcionando por Puntaje ajustado.
- [x] La ubicación viaja en el cuerpo de un `POST`, redondeada a unos 100 m, nunca en la URL ni en logs ni en storage.
- [x] Tests unitarios, de integración con MSW y verificación de accesibilidad con `axe-core`.

## Decisiones a confirmar

1. **Contrato compartido en `packages/shared/src/merchants-nearby.ts` (alineado con Spec #25 y `#94`):**
   - `roundLocationTo100m({ longitude, latitude })`: redondea a 3 decimales (`Math.round(v * 1000) / 1000`, ≈ 111 m en latitud y ≈ 99 m en longitud en Corrientes).
   - `nearbyMerchantCardSchema`: extiende `merchantCardFields` con `distanceMeters: z.int().min(0)`, manteniendo `scoreMatchesReviewCount` (RN-14).
   - `nearbyMerchantsRequestSchema` (`z.strictObject`): `location` (`merchantLocationSchema`), `radiusMeters` (`100..20_000`, por defecto `10_000`, opcional al enviar), mismos filtros opcionales que el listado (`type`, `openNow`, `minScore`, `priceRange` array `1..4`, `tags` array `1..5`), `cursor` (`1..512`) y `limit` (`1..50`, por defecto `20`).
   - `nearbyMerchantsResponseSchema`: `{ items: nearbyMerchantCardSchema[], nextCursor: z.string().nullable() }`.
   - Endpoint consumido: `POST /api/v1/merchants/nearby` vía `apiClient.post` (si `#94` se mergea antes, se reutiliza el mismo esquema sin duplicarlo).

2. **Estado de ubicación y orden solo en memoria (RNF-09):**
   - Las coordenadas **nunca** van a la URL (`useSearchParams`), ni a `localStorage`/`sessionStorage`, ni a `console.*`.
   - Al abrir `/`, el listado arranca siempre ordenado por **Puntaje ajustado** (`GET /api/v1/merchants`) y sin pedir permiso de ubicación.
   - El orden `"Cerca tuyo"` se activa solo cuando la persona toca el chip y se obtiene una ubicación válida (ya redondeada con `roundLocationTo100m`). Volver a tocarlo desactiva el orden y vuelve a Puntaje ajustado, conservando todos los filtros de la URL.
   - Los filtros de la URL (`type`, `openNow`, `minScore`, `priceRange`, `tags`) se siguen leyendo y escribiendo en `searchParams` con `router.push` y se envían también en el cuerpo del `POST /api/v1/merchants/nearby`.

3. **Flujo de permiso de ubicación sin dark patterns:**
   - Antes de llamar a `navigator.geolocation.getCurrentPosition`, al tocar `"Cerca tuyo"` se muestra `LocationPermissionDialog` (sobre `Dialog` de `src/components/ui/dialog.tsx`) explicando que la ubicación aproximada (~100 m) se usa solo para ordenar por cercanía y no se guarda ni va en la URL, con botones `"Ahora no"` (secundario) y `"Activar ubicación"` (primario).
   - Si el navegador ya informó permiso concedido (`navigator.permissions?.query({ name: 'geolocation' })` → `granted`), se solicita la posición directo al tocar `"Cerca tuyo"`, sin repetir el diálogo.
   - **Sin permiso o sin soporte (criterio clave de HU-02 y #95):**
     - Si el usuario elige `"Ahora no"` en el diálogo previo: se cierra el diálogo, el orden no se activa y el listado sigue por Puntaje ajustado (el chip queda disponible por si cambia de opinión).
     - Si el permiso queda **denegado** (`PERMISSION_DENIED` o `permissions.state === 'denied'`) o `navigator.geolocation` no existe: el orden `"Cerca tuyo"` **deja de aparecer** en la barra de filtros (se oculta el chip), el listado sigue funcionando por Puntaje ajustado y una región `role="status"` anuncia de forma breve cómo habilitarlo desde el navegador si quisiera usarlo más adelante, sin insistir.
     - Si ocurre un error transitorio (`POSITION_UNAVAILABLE` o `TIMEOUT`): el orden no se activa, el listado por Puntaje ajustado sigue visible y se muestra un aviso `role="alert"` con botón `"Reintentar"`.
   - Opciones de `getCurrentPosition`: `enableHighAccuracy: false`, `timeout: 10_000`, `maximumAge: 60_000` (más rápido y suficiente para un redondeo de ~100 m).

4. **Formato de distancia y visualización en `MerchantCard` (`docs/design.md`):**
   - Helper puro `formatDistance(distanceMeters)` en `apps/web/src/lib/merchants/distance.ts`:
     - `< 1000 m` → `"350 m"` (`${Math.round(distanceMeters)} m`);
     - `>= 1000 m` → formato `es-AR` con hasta 1 decimal (`"1,2 km"`, `"2 km"`).
   - `formatDistanceAriaLabel(distanceMeters)` para lectores de pantalla (`"A 350 metros"`, `"A 1,2 kilómetros"`).
   - `MerchantCard` suma una prop opcional `distanceMeters?: number`: cuando está presente, muestra la distancia en texto secundario `text-ink-muted` junto a la dirección (con `font-mono` / `tabular-nums`, sin agregar más badges para respetar el máximo de `docs/design.md`). Cuando no está presente (listado por puntaje o favoritos), la tarjeta no cambia.

5. **Queries de TanStack Query y estados de carga y vacío:**
   - `useMerchantsList(filters, { enabled })` acepta `enabled` opcional (default `true`) para pausarse mientras `"Cerca tuyo"` está activo.
   - `useNearbyMerchantsList(filters, location, { enabled })` usa `useInfiniteQuery<NearbyMerchantsResponse>` con `merchantKeys.nearby(filters, location)`, `keepPreviousData` y `apiClient.post('/merchants/nearby', ...)`.
   - Mientras busca la posición del navegador (`locating`), el chip muestra acuse inmediato (`"Ubicando…"`, `aria-busy="true"`) sin borrar el listado actual.
   - Estado vacío en modo cercanía: `"No encontramos comercios cerca tuyo con esos filtros"` (con `"Limpiar filtros"` si hay filtros activos) o `"No encontramos comercios cerca tuyo todavía"` (con botón `"Ver todos los comercios"` que vuelve al orden por Puntaje ajustado).
   - Región `role="status" aria-live="polite"` montada desde el primer render para anunciar los cambios de orden y avisos de permiso.

## Diseño

### `packages/shared`
- `packages/shared/src/merchants-nearby.ts` (+ `merchants-nearby.test.ts`): `roundLocationTo100m`, `nearbyMerchantCardSchema`, `nearbyMerchantsRequestSchema`, `nearbyMerchantsResponseSchema` y sus tipos inferidos.
- `packages/shared/src/index.ts`: exportar los esquemas, tipos y `roundLocationTo100m`.

### `apps/web`
- `apps/web/src/lib/merchants/distance.ts` (+ `distance.test.ts`): `formatDistance` y `formatDistanceAriaLabel`.
- `apps/web/src/lib/merchants/use-user-location.ts` (+ `use-user-location.test.tsx`): estado de geolocalización con unión discriminada, integración con `Permissions` API, redondeo a ~100 m y cancelación al desmontar.
- `apps/web/src/lib/merchants/use-merchants-list.ts`: parámetro opcional `{ enabled?: boolean }`.
- `apps/web/src/lib/merchants/use-nearby-merchants-list.ts` (+ `use-nearby-merchants-list.test.tsx`): `useInfiniteQuery` sobre `POST /api/v1/merchants/nearby` validado con `nearbyMerchantsRequestSchema` y `nearbyMerchantsResponseSchema`.
- `apps/web/src/components/merchants/location-permission-dialog.tsx` (+ `location-permission-dialog.test.tsx`): diálogo explicativo previo al permiso del navegador.
- `apps/web/src/components/merchants/merchant-card.tsx` (+ `merchant-card.test.tsx`): prop opcional `distanceMeters`.
- `apps/web/src/components/merchants/merchant-filters-bar.tsx` (+ `merchant-filters.test.tsx`): chip `"Cerca tuyo"` con estados `active`, `locating` y ocultamiento cuando no hay permiso ni soporte.
- `apps/web/src/components/merchants/merchants-directory.tsx` (+ `merchants-directory.test.tsx`): coordinación de ubicación en memoria, diálogo de permiso, conmutación de queries, estados vacío/error, paginación infinita, MSW y `axe-core`.

### Documentación
- `apps/web/README.md` y `CHANGELOG.md`.

## Fases

### Fase 0 — Sincronizar `develop`, rama y aprobación del plan · Estado: Hecha
- [x] Confirmar decisiones de este plan con el usuario.
- [x] Actualizar `develop` local desde `origin/develop` (para contar con `#75` y `#78`).
- [x] Crear la rama `feat/95-cerca-tuyo-en-la-web` desde `develop` y actualizar el estado del plan a aprobado.

### Fase 1 — Contrato compartido, formateo de distancia y hooks de ubicación y cercanía · Estado: Hecha
- [x] Crear `packages/shared/src/merchants-nearby.ts`, `merchants-nearby.test.ts` y exportar en `packages/shared/src/index.ts` (si `#94` aún no lo aportó).
- [x] Crear `apps/web/src/lib/merchants/distance.ts` y `distance.test.ts`.
- [x] Crear `apps/web/src/lib/merchants/use-user-location.ts` y `use-user-location.test.tsx`.
- [x] Actualizar `apps/web/src/lib/merchants/use-merchants-list.ts` y crear `use-nearby-merchants-list.ts` + `use-nearby-merchants-list.test.tsx` con MSW.
- [x] Verificación: `npm run build -w @cartio/shared`, `npm test -w @cartio/shared`, `npm test -w @cartio/web`, `npm run typecheck` y `npm run lint`.

### Fase 2 — Diálogo de permiso, distancia en tarjeta, chip `"Cerca tuyo"` e integración en el directorio · Estado: Hecha
- [x] Crear `apps/web/src/components/merchants/location-permission-dialog.tsx` y `location-permission-dialog.test.tsx`.
- [x] Actualizar `merchant-card.tsx`, `merchant-filters-bar.tsx` y `merchants-directory.tsx`.
- [x] Ampliar `merchant-card.test.tsx`, `merchant-filters.test.tsx` y `merchants-directory.test.tsx` (Testing Library + MSW + `axe-core`) cubriendo:
  - permiso pedido solo al tocar `"Cerca tuyo"` tras el diálogo explicativo (y directo si ya era `granted`);
  - envío por `POST /api/v1/merchants/nearby` con ubicación redondeada a ~100 m y sin coordenadas en la URL;
  - distancia formateada en m y km en cada tarjeta;
  - combinación con filtros de la URL y paginación `"Cargar más"`;
  - al denegar permiso o sin soporte de geolocalización, el orden `"Cerca tuyo"` desaparece y el listado sigue por Puntaje ajustado sin distancias;
  - `"Ahora no"` cierra el diálogo sin activar cercanía ni romper el listado;
  - error transitorio de ubicación y error de API con `"Reintentar"`;
  - `axe-core` sin violaciones en diálogo abierto, listado por cercanía con distancias y estado sin permiso.
- [x] Verificación completa: `npm test`, `npm run lint`, `npm run typecheck` y `npm run build -w apps/web`.

### Fase 3 — Documentación, `/evaluate` y cierre · Estado: Hecha
- [x] Actualizar `apps/web/README.md` y `CHANGELOG.md` (sección `[Sin publicar]`).
- [x] Correr `/evaluate` (los 6 agentes de solo lectura) y resolver o justificar los hallazgos.
- [x] Commit, push y PR hacia `develop` con `Closes #95` (cada paso con confirmación explícita del usuario).

## Fuera de alcance

- Implementación backend de `POST /api/v1/merchants/nearby` (`#94`, 12.1).
- API del viewport (`#96`, 12.3), vista mapa con Leaflet / `"Cómo llegar"` (`#97`, 12.4) y selector de ubicación para admin y dueño (`#98`, 12.5).
- Guardar la ubicación del usuario o compartirla en la URL.
