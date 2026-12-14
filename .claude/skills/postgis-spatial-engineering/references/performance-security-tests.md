# Rendimiento, privacidad, tests y casos futuros

## Verificar que el índice se usa
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id FROM merchants
WHERE active AND ST_DWithin((location::geography), ST_SetSRID(ST_MakePoint(-58.83, -27.47), 4326)::geography, 150);
```
- Con pocas filas, `Seq Scan` es lo esperable. Para comprobar que el índice **sirve**, probalo con `SET LOCAL enable_seqscan = off` dentro de una transacción de diagnóstico: tiene que aparecer `Index Scan using ix_comercios_ubicacion_geog`.
- Si no aparece, revisá:
  - que la expresión sea exactamente `(location::geography)`;
  - que el SRID sea el mismo;
  - que no haya funciones extra sobre la columna;
  - que se haya corrido `ANALYZE` después del seed.

## Precisión del GPS
- `navigator.geolocation` devuelve un `accuracy` en metros. Con un error de 200 m, una geocerca de 150 m no se puede evaluar con justicia. Qué hacer en ese caso (rechazar, pedir otra lectura, ofrecer el QR del cliente) es una decisión de producto: preguntala antes de implementarla y documentala como regla.
- Pedí la ubicación con `enableHighAccuracy: true` solo para el escaneo del QR del comercio; para el listado alcanza con una ubicación aproximada.

## Privacidad
- La ubicación precisa del cliente es un dato personal (`web-compliance-readiness`):
  - viaja en el request y se descarta;
  - no va a la base, a los logs, a los reportes de error ni a Groq.
- Si alguna vez se quiere analítica por zona, se agrega (por barrio o por celda) y nunca con coordenadas individuales. Es un dato nuevo en el inventario.
- La ubicación de los comercios es pública.

## Upgrades
- La versión de PostGIS de la imagen local tiene que coincidir con la de Supabase.
- Después de actualizar la imagen o los binarios: `SELECT postgis_extensions_upgrade();` y `SELECT postgis_full_version();`, que no debe decir "procs need upgrade".
- Las funciones nuevas (por ejemplo, las de coverages) dependen de la versión de GEOS: verificalo antes de usarlas.

## Tests
- Contra PostgreSQL + PostGIS real (Testcontainers con la imagen de `docker/db/`).
- Ejes: un comercio guardado con `{ x: lon, y: lat }` aparece en el viewport correcto; con los ejes invertidos, no aparece.
- RN-04 en el borde: un punto a ~140 m queda adentro y uno a ~160 m queda afuera, con una tolerancia razonable. Calculá los puntos de prueba con un desplazamiento conocido, no con valores al azar.
- Cerca tuyo: con tres comercios a distancias conocidas, el orden es el esperado y el radio corta los lejanos.
- Validación: `lat = 200` o un viewport invertido responden 400 antes de tocar la base.

## Si un día hacen falta polígonos (zonas, barrios, áreas de delivery)
- Datos externos (GeoJSON o un shapefile oficial) a una tabla de staging. Después:
  - `ST_MakeValid`;
  - `ST_CollectionExtract(…, 3)`, para quedarse solo con los polígonos;
  - `ST_Multi`;
  - verificar el SRID de origen.
- Punto dentro de un polígono con `ST_Covers` (incluye el borde), no `ST_Contains`.
- Polígonos con miles de vértices: subdividirlos (`ST_Subdivide`) en una tabla aparte, con su propio índice.
- Para medir áreas o distancias locales con precisión de catastro, una proyección métrica (POSGAR 2007, la faja que corresponda). Hoy Cartio no lo necesita.
- Geometrías que manda un usuario: límite de vértices y de bytes, y `statement_timeout` para la consulta.

## Antipatrones
(lat, lon) en lugar de (lon, lat) · medir en grados o en 3857 · `ST_Distance(...) < x` en el WHERE · cast a geography sin índice de expresión · un índice de expresión que la consulta no repite igual · ordenar por `ST_Distance` sin `<->` para el top N · sin radio máximo ni `LIMIT` · guardar o loguear la ubicación del cliente · mandar coordenadas a Groq · confiar en la geocerca como única prueba de la visita · `ST_Contains` para puntos sobre el borde · versiones de PostGIS distintas entre local y Supabase · tests contra una base sin PostGIS.

## Definition of Done
- **Datos:** columnas con typmod `(Point, 4326)`; ejes (lon, lat) verificados con un test; conversión a `[lat, lng]` de Leaflet en un solo lugar del front.
- **Consultas:** metros con geography e índice de expresión (migración confirmada); `ST_DWithin` y `<->` con radio y `LIMIT`; viewport con `&&`.
- **Entrada:** coordenadas validadas con Zod.
- **Privacidad:** la ubicación del cliente no se persiste ni se loguea.
- **Tests:** RN-04 en el borde, orden de cercanía y ejes.
