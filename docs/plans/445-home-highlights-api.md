# 445 — API de destacados de la portada

- **Issue:** `#445` (Spec 21, `#443`) · Plan general: `docs/plans/2026-12-31_responsive-seo-landing.md`
- **Rama:** `feat/445-api-destacados`
- **Alcance:** `apps/api`, `packages/shared` y documentación. La web usa el endpoint recién en `#446`. Sin migración.
- **Reglas:** RN-47 (nueva), RN-14, RN-15, RN-24, RN-26 y RN-41.

## Cambios
1. `homeHighlightsResponseSchema` en `packages/shared`.
2. `merchants-highlights` y `menu-highlights` (repositorio y servicio), y el módulo `home` con `GET /api/v1/home/highlights`.
3. La tarjeta del listado y la del catálogo se arman en una sola función cada una (`toMerchantCard`, `toCatalogCard`).
4. `category-leaders`: el orden editorial pasa a la consulta, sin cambiar la respuesta. Los tests unitarios del orden se reemplazan por casos de integración.
5. RN-47, HU-32, "Destacados" en el glosario, `sad.md`, `AGENTS.md` y CHANGELOG.
6. `docs/roles.md` suma los destacados a la fila del visitante, aunque el spec `#443` no lo pedía, para que la matriz nombre lo nuevo.

## Medición
2026-12-31, PostgreSQL temporal de Testcontainers en la máquina de desarrollo: 5.000 comercios abiertos las 24 h, 50.000 platos, 15.000 reseñas y 5.000 sellos canjeados. Mediana de 5 llamadas al repositorio.

| Consulta | Antes | Después |
|---|---|---|
| Destacados: comercios | — | 11 ms |
| Destacados: platos | — | 136 ms |
| `category-leaders` | 467 ms | 91 ms |

Todas quedan debajo de 200 ms: **no se agrega ningún índice**. La de platos es la más cara (recorre `menu_items` y ordena 50.000 filas); Supabase gratuito es más lento que esta máquina, y la caché de 60 s amortigua las repeticiones. Si el catálogo crece otro orden de magnitud, conviene revisarla.

## Verificación acotada
- `npm run build -w @cartio/shared`, `npm run lint:changed`, `npm run typecheck` en `@cartio/shared` y `apps/api`.
- `node --test packages/shared/src/home-highlights.test.ts`
- En `apps/api`: unitarios de `merchants`, `menu` y `home`; integración de `home-highlights`, `merchant-category-leaders`, `menu-catalog` y `merchant-listing`.
