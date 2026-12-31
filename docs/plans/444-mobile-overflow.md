# 444 — Corregir el desborde horizontal en celular

- **Issue:** `#444` (Spec 21, `#443`) · Plan general: `docs/plans/2026-12-31_responsive-seo-landing.md`
- **Rama:** `fix/444-desborde-celular`
- **Alcance:** solo `apps/web` y documentación. Sin cambios en la API, la base ni `@cartio/shared`.
- **Reglas:** RNF-05 y RNF-06.

## Problema
Medido en producción el 2026-12-31 con Chrome:
- La portada mide unos 473 px de ancho en pantallas de 320, 360 y 390 px. Con nombres de comercios largos llega a 834 px y también falla a 768.
- La causa son dos grillas sin columna base (`home-hero-stage.tsx` y `stamp-and-podium-band.tsx`): la columna implícita `auto` crece hasta el contenido que no se parte.
- Las demás pantallas públicas y 14 pantallas con sesión (cliente, dueño y caja, con la pestaña inicial de cada una) no se desbordan con los datos de demo.

## Cambios
1. `grid-cols-1` en las 28 grillas que definían columnas solo desde un breakpoint, y en la de "Menú" del panel. Fuera de la portada es preventivo. También en las grillas simples de reseñas.
2. Hero y banda "¿Tenés un comercio gastronómico?": mismo margen que `SectionBand`, con `100cqw` en lugar de `100vw`.
3. "Mejor puntuados" en celular: sin el desborde, los nombres quedaban cortados ("Lomiter…"). Se oculta el logo por debajo de `sm` y el nombre usa hasta dos líneas.
4. `@playwright/test` 1.65.1, `playwright.config.ts` y `e2e/responsive.spec.ts`, con la API simulada y textos largos.
5. `test/responsive-grids.test.ts`: falla si una grilla nueva no define columnas para celular.
6. `docs/design.md`, `docs/stack.md` y `CHANGELOG.md`.

## Fuera de alcance
- El ancho de la barra superior (`max-w-7xl`), que necesita ese lugar para sus accesos.
- Los botones de 36 px (`#447`), la portada corta (`#446`) y el CI (`#105`).

## Verificación acotada
- `npm run lint:changed` y `npm run typecheck -w apps/web`
- `npm run test:web:changed`
- `npm run test:e2e -w apps/web`. Contra la versión anterior, los tests de la portada tienen que fallar.
