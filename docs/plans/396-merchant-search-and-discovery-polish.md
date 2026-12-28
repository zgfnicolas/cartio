# Plan #396 — Buscador de comercios, desplegable Lista/Mapa en Explorá tu zona y ajustes de portada/login

## Objetivo
Aplicar los 6 ajustes de UX y búsqueda pedidos sobre la versión `0.2.0-beta.12`, reutilizando los índices ya existentes de PostgreSQL (sin migraciones de base de datos).

## Cambios planificados
1. **Shared (`@cartio/shared`):**
   - Exportar `CATALOG_SEARCH_MAX_LENGTH = 80` y `merchantSearchQuerySchema` (`trim`, `min(1)`, `max(CATALOG_SEARCH_MAX_LENGTH)`, sin `\0`, opcional), reutilizándolo en `menu-catalog.ts` y sumándolo como `q` en `merchantCatalogQueryFields` (listado, mapa y OpenAPI 3.1) y `nearbyMerchantsRequestSchema`.
2. **API (`apps/api`):**
   - Redactar `'q'`, `'req.body.q'`, `'req.query.q'`, `'req.headers.referer'` y `'req.headers.referrer'` en `FREE_TEXT_LOG_PATHS` (`src/log-redaction.ts`, `RN-42`).
   - Filtrar `q` en `buildActiveMerchantFilterConditions` (`merchants-listing-filters.repository.ts`) usando `searchTsv`, trigramas sobre `name` y `unaccentLower(...) LIKE unaccentLower(pattern)` sobre `name` y `address`.
   - Agregar `rateLimit` de 60 pedidos/min por IP (`RateLimitError(60)`) a `merchants-listing.routes.ts`, `merchants-map.routes.ts` y `merchants-nearby.routes.ts`, y documentar `q` y `429` en `openapi.ts`.
   - Propagar `q` desde `merchants-listing.service.ts`, `merchants-nearby.service.ts` y `merchants-map.service.ts`.
3. **Web (`apps/web`):**
   - Cambiar `"Explorá tu barrio"` → `"Explorá tu zona"` (y `"de tu barrio"` → `"de tu zona"` en `MerchantsDirectory` y `app/page.tsx`).
   - Sincronizar `?q=...` en URL, `useNearbyMerchantsList` y `MerchantFiltersBar` con `<input type="search">` homologado con `Platos` (`maxLength={CATALOG_SEARCH_MAX_LENGTH}`, debounce de 200 ms, envío inmediato con `Enter` sin composición IME o al limpiar, y `lastCommittedQueryRef` para preservar espacios finales y cancelar debounce ante cambios externos).
   - Transformar el botón `"Comercios"` en `DiscoveryHubSection` en un botón con desplegable (`Ver en lista` / `Ver en mapa`, mostrando `· Lista`/`· Mapa` solo cuando `Comercios` está activo, sin `aria-haspopup`/`role="menu"`, sin estilos inline por CSP, teclado y cierre al hacer clic/foco afuera) y quitar la barra duplicada embebida de `MerchantsDirectory`.
   - Activar `liveShowcase` en `/ingresar`.
   - Quitar ambos botones finales de `RolesComparisonSection` y `"Ver todos →"` de `"Mejor puntuados"`.
4. **Tests y documentación:**
   - Actualizar tests en `@cartio/shared`, `apps/api` (logger, unitarios e integración de listado, mapa y cercanía) y `apps/web` (`login-form`, `discovery-hub-section`, `merchant-filters`, `filters`, `map`), más `docs/sad.md`, `docs/design.md`, `docs/business_rules.md`, `docs/data_model.md`, `docs/screens.md` y `CHANGELOG.md`.

## Reglas referenciadas
`RN-14`, `RN-15`, `RN-24`, `RN-41`, `RN-42`.
