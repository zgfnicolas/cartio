# #446 (21.3): portada con los 10 mejores y catálogos

Sub-issue del spec #443. Depende de #444 y #445. Solo web y documentación, sin cambios en la API ni migración.

## Portada (`/`)
- "Explorá tu zona": buscador que lleva a `/comercios?q=…`, 10 comercios y 10 platos destacados (`GET /api/v1/home/highlights`, RN-47) y los botones a cada catálogo. Sin filtros, mapa ni paginación.
- Igual con y sin sesión; con sesión, debajo del saludo.
- Precarga en el servidor con 2 s de tope y respaldo en el navegador (ADR 0014).
- Se saca el podio de 3, que repetía los destacados. La API lo sigue devolviendo.

## Catálogos
- `/comercios` reusa `MerchantsDirectory`; `/platos` reusa `MenuItemShowcaseSection` con los filtros en la URL (`lib/menu/filters.ts`).
- Selector "Comercios | Platos" en los dos, porque la barra solo tiene "Comercios".
- Paginación con "Cargar más", sin carga automática al bajar.

## Enlaces
- `lib/navigation/legacy-catalog-url.ts` redirige desde el servidor las URL viejas de la portada.
- "Comercios" y "Platos" de la barra, el pie, el hero, Favoritos, el asistente y la ficha van a las rutas nuevas. "Volver al inicio" sigue en `/`.
- Elegir una zona desde la portada lleva a `/comercios`.
- En la barra del visitante, "Mejor puntuados" va antes de "Sellos y canjes", como las secciones.

## Verificación
- `npm run lint:changed`, `npm run typecheck -w apps/web`, tests de `apps/web` y `npm run test:e2e -w apps/web`.
