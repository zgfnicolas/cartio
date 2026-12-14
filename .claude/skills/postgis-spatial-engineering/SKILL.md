---
name: postgis-spatial-engineering
description: Datos espaciales de Cartio con PostGIS y Drizzle — ubicación de comercios en geometry(Point, 4326), orden de ejes (lon, lat), distancias en metros con cast a geography, RN-04 (geocerca de 150 m para sumar un sello con el QR del comercio) con ST_DWithin, "cerca tuyo" con KNN <->, comercios dentro del viewport del mapa de Leaflet con &&, el índice de expresión que hace falta para que el cast a geography use el índice, validación de coordenadas con Zod, la ubicación del cliente como dato personal que no se guarda, y tests de distancia y de plan. Usala siempre que toques la ubicación de un comercio, la búsqueda por cercanía, el mapa, la validación de la geocerca o cualquier consulta con PostGIS, aunque el pedido solo diga "cerca", "distancia", "mapa", "metros" o "ubicación".
---

# PostGIS en Cartio

Adaptada a Cartio. Mandan `.agents/rules/db.md`, `docs/data_model.md`, `docs/business_rules.md` (RN-04) y los ADR 0002 y 0003. PostgreSQL en general: `postgresql-engineering`.

**Prioridades:** correctitud de las unidades y de los ejes → integridad (SRID, tipo) → privacidad → rendimiento.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Columna | `merchants.location geometry(Point, 4326)`: lon/lat en grados (WGS 84), lo que manda el GPS y lo que usa Leaflet |
| Drizzle | `geometry('location', { type: 'point', mode: 'xy', srid: 4326 })` (db.md). En modo `xy`, `x` = longitud y `y` = latitud |
| Metros | Drizzle no tiene `geography`: para medir se castea dentro de `sql` (`location::geography`), según ADR 0003 |
| Usos | RN-04 (geocerca de 150 m), "cerca tuyo" ordenado por distancia, mapa con los comercios del viewport, distancia en la tarjeta |
| Ubicación del cliente | Viaja en la búsqueda y en el escaneo; **no se guarda** (docs/data_model.md) |
| Versión | La imagen local `postgis/postgis:17-3.7` y la de Supabase tienen que coincidir en lo que se use (`ST_Point` con SRID pide 3.2 o más) |

## 1. Reglas duras
- Orden de ejes siempre (x, y) = (**lon, lat**), en PostGIS, en Drizzle (`{ x: lon, y: lat }`) y en GeoJSON. Leaflet usa `[lat, lng]`: la conversión se hace en un solo lugar del front.
- Distancias en metros solo con `geography` (el cast). Nunca comparar grados de 4326 ni usar 3857 para medir.
- Filtros espaciales con funciones que usan índice: `ST_DWithin`, `&&`, `ST_Intersects`, `<->`. Nunca `ST_Distance(...) < x` en el WHERE.
- El cast `location::geography` sobre la columna **no usa** el índice GiST de `geometry`. Para la geocerca y el "cerca tuyo" hace falta un índice de expresión sobre `(location::geography)`, y la consulta tiene que usar exactamente esa expresión. Crearlo es una migración: requiere confirmación.
- Las coordenadas que llegan del cliente se validan con Zod (rango y tipo) antes de llegar a SQL, siempre como parámetros.
- La ubicación del cliente no se guarda, no se loguea y no se manda a Groq.
- Toda consulta espacial con `LIMIT` y un radio máximo.

## 2. Referencias
| Archivo | Cuándo |
|---|---|
| [references/modeling-and-queries.md](references/modeling-and-queries.md) | Esquema e índices en Drizzle, RN-04, cerca tuyo con KNN, viewport del mapa, distancias, validación con Zod, formato de salida |
| [references/performance-security-tests.md](references/performance-security-tests.md) | Verificar el plan, precisión del GPS, privacidad, upgrades de PostGIS, tests, antipatrones, Definition of Done, y qué hacer si un día hacen falta polígonos (zonas, barrios) |
