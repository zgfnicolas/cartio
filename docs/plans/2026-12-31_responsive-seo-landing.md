# Plan: web responsive, accesible, rápida y encontrable

Fecha: 2026-12-31 · Estado: Aprobado

Plan general del **Spec 21** (`#443`). Cada ticket se trabaja aparte: un issue, una rama, un plan y un PR hacia `develop`.

## Problema
Medido en producción con Chrome, entre 320 y 1440 px:
1. **Desborde:** la portada mide unos 473 px de ancho en celulares de 320 a 390 px.
2. **Portada larga:** lista 20 comercios con scroll infinito (unos 12.000 px de alto en celular). Con miles, nadie llegaría al resto de la página.
3. **Peso:** dos fotos que están más abajo suman 1,45 MB y se bajan al entrar.
4. **Accesibilidad:** no hay "Saltar al contenido" y los filtros miden 36 px, no 44.
5. **SEO y AEO:** `robots.txt`, `sitemap.xml` y `llms.txt` dan 404; faltan canonical, Open Graph general y JSON-LD.

## Decisiones
- **D1. La portada muestra 10 comercios y 10 platos**, con y sin sesión iniciada, sin scroll infinito y con acceso a los catálogos completos.
- **D2. El orden es el Puntaje ajustado (RN-15).** Ya combina el promedio con la cantidad de reseñas: un 5,0 con 2 reseñas no le gana a un 4,8 con 200. Descartado: sumar otra fórmula de popularidad.
- **D3. RN-47 (nueva):** entran primero los que tienen Puntuación visible (RN-14), los "Nuevo" solo completan y cada comercio aporta 2 platos como máximo.
- **D4. Catálogos en `/comercios` y `/platos`**, con filtros, mapa y paginación. Las URLs viejas con filtros redirigen.
- **D5. Un solo pedido para los destacados:** `GET /api/v1/home/highlights`. `category-leaders` pasa a elegir en SQL.
- **D6. Playwright** para lo que jsdom no ve, con el Chrome instalado y la API simulada.
- **D7. `llms.txt` no lista comercios:** describe Cartio y enlaza a los catálogos y al sitemap.
- **D8. Sin caché de CDN para las páginas:** choca con la CSP con nonce (ADR 0013).

## Tickets
| Ticket | Issue | Bloqueado por |
|---|---|---|
| 21.1 Corregir el desborde horizontal en celular | `#444` | |
| 21.2 API de destacados de la portada | `#445` | |
| 21.3 Portada con los 10 mejores y catálogos | `#446` | `#444`, `#445` |
| 21.4 Semántica y accesibilidad de la web | `#447` | `#444`, `#446` |
| 21.5 Carga diferida e imágenes livianas | `#448` | `#446` |
| 21.6 SEO y AEO | `#449` | `#446` |
