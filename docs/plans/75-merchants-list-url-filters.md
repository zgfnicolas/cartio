# Plan: listado de comercios con filtros en la URL

Fecha: 2026-12-09 · Issue: #75 (spec #22, ticket 9.1) · Rama: `feat/75-listado-con-filtros-url` · Estado: Implementado; pendiente de revisión y commit

## Contexto
Los bloqueos ya están resueltos: #70 dejó los componentes del sistema de diseño (`Card`, `Badge`, `Button`, `Dialog`, `Skeleton`) y #71 dejó el cliente HTTP tipado (`apiClient`, `ApiError`, mensajes por `code`). #73 sumó `SessionProvider` y `UserNav` en el inicio provisorio (`app/page.tsx`).

Lo que ya existe y este ticket usa:
- **API de listado (`GET /api/v1/merchants`):** contrato en `packages/shared/src/merchants-listing.ts`:
  - Query (`merchantListQuerySchema`): `type` (`restaurant | cafe | ice_cream_shop | fast_food | bakery`), `openNow` (`true | false`), `minScore` (`1..5` en pasos de `0.5`, deja afuera a los `"Nuevo"` según RN-14), `priceRange` (lista separada por coma de `1..4` sin repetir), `tags` (lista separada por coma de `gluten_free | vegan | vegetarian | spicy | lactose_free` sin repetir), `cursor` y `limit` (1..50, default 20).
  - Respuesta (`merchantListResponseSchema`): `{ items: MerchantCard[], nextCursor: string | null }`.
  - Cada `MerchantCard`: `id`, `slug`, `name`, `typeSlug`, `address`, `priceRange`, `logoUrl`, `coverUrl`, `averageScore` (`number | null`), `reviewCount`, `isNew` (`boolean`), `openNow`.
- **Rutas:** `apps/web/src/lib/routes.ts` tiene `routes.home` (`/`), `routes.login`, `routes.register`, `routes.terms` y `webPaths`.

Queda **fuera** de este ticket:
- Ficha del comercio `/comercios/[slug]` (#76) — la tarjeta ya enlaza a `/comercios/${merchant.slug}` para que el enlace exista desde ahora.
- Reseñas en la ficha (#77) y favoritos en tarjeta/ficha (#78).
- Mapa, "Cerca tuyo" y orden por cercanía (spec de mapa, #95).
- Barra de navegación definitiva (se mantiene `UserNav` en el encabezado y el pie con `Términos y privacidad`).

## Decisiones (para objetar al revisar)
1. **El listado vive en `/` (`app/page.tsx`).** Reemplaza el inicio provisorio "Muy pronto" conservando `UserNav` en el header y el enlace a `Términos y privacidad` en el footer.
2. **Filtros en la URL validados con Zod, tolerantes a basura.** La URL es una entrada externa: un parser dedicado (`parseMerchantFilters(searchParams)`) valida cada parámetro por separado contra los esquemas de `@cartio/shared` (`merchantTypeSchema`, `merchantPriceRangeSchema`, `menuItemTagSchema`, `minScore` en pasos de `0.5` entre `1` y `5`, `openNow === 'true'`). Si un parámetro viene inválido (ej. `?type=inventado&openNow=true`), se descarta solo el inválido y se conservan los válidos, sin romper la pantalla ni mandar basura a la API.
3. **Serialización canónica y navegación con `router.push`.**
   - `serializeMerchantFilters(filters)` arma `URLSearchParams` en orden estable y omite valores vacíos (`openNow: false` no se escribe en la URL).
   - Al cambiar un filtro se actualiza la URL con `router.push(url, { scroll: false })` para que el botón Atrás deshaga el último filtro (US 4 del spec #22).
   - El `cursor` de paginación **no** va en la URL: lo maneja `useInfiniteQuery` en memoria; al cambiar cualquier filtro cambia la `queryKey` y la paginación vuelve a la primera página.
4. **`useSearchParams` dentro de `<Suspense>`.** `app/page.tsx` (Server Component) envuelve el listado cliente en `<Suspense fallback={<MerchantListSkeleton />}>` para cumplir con Next.js App Router y evitar errores de prerender.
5. **TanStack Query con `useInfiniteQuery` + `placeholderData: keepPreviousData`.**
   - Clave por feature: `merchantKeys.list(filters)` (`['merchants', 'list', filters]`).
   - Al cambiar filtros, `keepPreviousData` evita el parpadeo a esqueleto completo y muestra un indicador sutil de actualización (`aria-busy` en la lista).
   - Carga al llegar al final: `IntersectionObserver` sobre un centinela al pie de la lista + botón explícito `"Cargar más"` como respaldo accesible (teclado, lectores de pantalla o navegadores donde el observer no dispara).
6. **Etiquetas en español para listas cerradas.** Un módulo `src/lib/merchant-labels.ts` mapea los enums de `@cartio/shared` a textos en español rioplatense:
   - `typeSlug`: `restaurant` → "Restaurante", `cafe` → "Cafetería", `ice_cream_shop` → "Heladería", `fast_food` → "Comida rápida", `bakery` → "Panadería".
   - `tags`: `gluten_free` → "Sin TACC", `vegan` → "Vegano", `vegetarian` → "Vegetariano", `spicy` → "Picante", `lactose_free` → "Sin lactosa".
   - `priceRange`: `1..4` → `"$"` a `"$$$$"` con `aria-label` descriptivo (ej. `"Rango de precio: 2 de 4"`).
7. **Filtros mobile-first sin saturar la pantalla.**
   - Fila superior horizontal scrolleable con accesos rápidos: chip `"Abierto ahora"`, chips de tipo de comercio y botón `"Filtros"` con contador de filtros activos (ej. `Filtros (2)`).
   - El botón `"Filtros"` abre un `Dialog` con el resto de filtros: rango de precio (`$` a `$$$$`, multi-selección), puntuación mínima (`3.5+`, `4+`, `4.5+` — pasos de media estrella) y etiquetas de producto (multi-selección), más botones `"Limpiar"` y `"Aplicar"`.
   - Si hay filtros activos, un chip/botón `"Limpiar filtros"` visible permite resetear todo en un toque.
8. **Imágenes con tamaño reservado y sin CLS.** En `MerchantCard`, la portada (o fallback con `logoUrl` / inicial del comercio sobre `bg-sunken`) ocupa un contenedor `aspect-16/9` con `loading="lazy"` debajo del pliegue (las primeras 2 tarjetas con `loading="eager"`). Se usa `<img>` estándar con `width`/`height` o `aspect-16/9` para no depender de dominios remotos dinámicos en `next.config` hasta que se fije el host de Storage.
9. **Sin dependencias nuevas ni cambios en la API ni en `packages/shared`.**

## Diseño
```
apps/web/
├── app/
│   └── page.tsx                                # Server Component: header con UserNav, <Suspense><MerchantsDirectory /></Suspense>, footer
└── src/
    ├── lib/
    │   ├── routes.ts                           # + merchantPath(slug) -> `/comercios/${slug}`
    │   ├── merchant-labels.ts                  # textos en español de tipos, etiquetas y rango de precio
    │   └── merchants/
    │       ├── filters.ts                      # MerchantFilters, parseMerchantFilters(), serializeMerchantFilters(), toMerchantListApiQuery()
    │       ├── filters.test.ts
    │       ├── use-merchants-list.ts           # merchantKeys + useInfiniteQuery contra GET /merchants
    │       └── use-merchants-list.test.tsx
    └── components/merchants/
        ├── merchant-card.tsx                   # tarjeta interactiva con enlace a /comercios/[slug], Puntuación o "Nuevo", precio y "Abierto ahora"
        ├── merchant-card.test.tsx
        ├── merchant-filters-bar.tsx            # chips rápidos (Abierto ahora, tipos) + botón Filtros + Limpiar
        ├── merchant-filters-dialog.tsx         # Dialog con precio, puntuación mínima y etiquetas
        ├── merchant-filters.test.tsx
        ├── merchant-list-skeleton.tsx          # esqueleto con la forma final de las tarjetas
        ├── merchants-directory.tsx             # coordina URL (useSearchParams/useRouter), query infinita, estados vacío/error y paginación
        └── merchants-directory.test.tsx        # integración con MSW + axe
```

## Fases (cada una termina con `npm test`, `npm run lint` y `npm run typecheck` en verde, y se detiene para revisión)

### Fase 1 — Filtros en la URL, etiquetas y hook de listado
- `routes.ts`: agrega `merchantPath(slug)`.
- `merchant-labels.ts`: mapas tipados (`satisfies Record<..., string>`) para tipos, etiquetas y rango de precio.
- `src/lib/merchants/filters.ts`: parseo tolerante con Zod, serialización canónica y conteo de filtros activos.
- `src/lib/merchants/use-merchants-list.ts`: `merchantKeys` y `useMerchantsList(filters)` con `useInfiniteQuery`, `keepPreviousData` y `apiClient.get('/merchants?...', { response: merchantListResponseSchema })`.
- **Tests:**
  - `filters.test.ts`: parseo de todos los filtros válidos, descarte selectivo de valores inválidos, duplicados en `priceRange`/`tags`, `minScore` fuera de rango o que no es múltiplo de `0.5`, round-trip `parse(serialize(f))`.
  - `use-merchants-list.test.tsx`: carga inicial, envío de query params correctos a MSW, carga de página siguiente con `nextCursor`, manejo de `ApiError`.

### Fase 2 — Tarjeta de comercio y esqueletos
- `merchant-card.tsx`: usa `Card` (`interactive`, `asChild` con `next/link` a `merchantPath(slug)`), imagen `aspect-16/9` con fallback, nombre (`CardTitle`), tipo (`Badge`), dirección, Puntuación (`4,5 (12)`) o `"Nuevo"` cuando `isNew` es `true` (RN-14), rango de precio (`$`–`$$$$` con `aria-label`) y `Badge` `"Abierto ahora"` (`variant="open"`) o `"Cerrado"` (`variant="closed"`).
- `merchant-list-skeleton.tsx`: grilla responsive (1 columna móvil, 2 en `sm`, 3 en `lg`) con esqueletos que replican las proporciones de la tarjeta.
- **Tests:**
  - `merchant-card.test.tsx`: comercio con puntuación vs `"Nuevo"`, abierto vs cerrado, rango de precio, enlace a `/comercios/[slug]`, sin portada (fallback) y chequeo de axe.

### Fase 3 — Controles de filtro, directorio completo y página `/`
- `merchant-filters-bar.tsx` y `merchant-filters-dialog.tsx`: toggles accesibles (`aria-pressed`), targets táctiles ≥ 44 px, diálogo de filtros avanzados con aplicar/limpiar.
- `merchants-directory.tsx`: lee `useSearchParams()`, actualiza la URL con `router.push`, renderiza grilla de tarjetas, estado vacío claro con botón `"Limpiar filtros"`, estado de error con botón `"Reintentar"`, indicador de actualización con `keepPreviousData`, centinela con `IntersectionObserver` y botón `"Cargar más"`.
- `app/page.tsx`: reemplaza el placeholder por `<Suspense fallback={<MerchantListSkeleton />}><MerchantsDirectory /></Suspense>`, conservando `UserNav` y el footer con `Términos y privacidad`.
- **Tests:**
  - `merchant-filters.test.tsx`: activar/desactivar chips, abrir diálogo, aplicar y limpiar filtros.
  - `merchants-directory.test.tsx` (Testing Library + MSW + axe):
    - carga inicial y restauración de filtros desde la URL;
    - cambiar un filtro actualiza la URL y vuelve a consultar la API;
    - estado vacío con filtros activos y acción `"Limpiar filtros"`;
    - error de API y acción `"Reintentar"`;
    - paginación con `"Cargar más"` acumulando resultados sin perder los anteriores;
    - axe sin violaciones en listado con datos, estado vacío y diálogo de filtros abierto.
  - Actualizar `app/page.test.tsx`.

### Fase 4 — Documentación y cierre
- Actualizar `apps/web/README.md` con la pantalla de listado y la estructura de `src/lib/merchants/` y `src/components/merchants/`.
- Actualizar `CHANGELOG.md` (`[Sin publicar]`).
- Correr `/evaluate` antes del PR y resolver o justificar lo que reporte.
- Commit, push y PR hacia `develop` (con permiso) con `Closes #75` y `Refs: RN-14`.

## Verificación
- `npm test`, `npm run lint`, `npm run typecheck` y `npm run build -w apps/web` en verde.
- Revisión manual con `npm run dev` y API levantada:
  - filtrar por tipo, "abierto ahora", precio, puntuación y etiquetas; copiar la URL en otra pestaña y verificar que restaura los mismos resultados;
  - usar el botón Atrás del navegador y comprobar que deshace el último filtro;
  - scrollear hasta el final y verificar la carga de la página siguiente;
  - probar una combinación sin resultados y limpiar filtros desde el estado vacío.
