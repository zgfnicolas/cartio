# Modelado y consultas espaciales

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

## Esquema e índices
```ts
// apps/api/src/db/schema/merchants.ts (extracto; seguí lo que ya exista)
export const merchants = pgTable("merchants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  location: geometry("location", { type: "point", mode: "xy", srid: 4326 }).notNull(),
}, (t) => [
  index("ix_merchants_location").using("gist", t.location),                                 // viewport del mapa (&&)
  index("ix_merchants_location_geog").using("gist", sql`(${t.location}::geography)`),       // metros: RN-04, cerca tuyo
  check("ck_merchants_lonlat", sql`ST_X(${t.location}) BETWEEN -180 AND 180 AND ST_Y(${t.location}) BETWEEN -90 AND 90`),
]);
```
- Si drizzle-kit no genera bien el índice de expresión, va en una migración `--custom`. Revisá el SQL generado antes de aplicar.
- Con decenas de comercios, PostgreSQL puede preferir un `Seq Scan` y está bien. Los índices importan cuando crece la tabla y para que el plan no se degrade sin que nadie lo note.
- Si alguna vez una tabla guarda polígonos (zonas de delivery, barrios), el tipo va en el typmod (`geometry(MultiPolygon, 4326)`) y la geometría se valida antes de guardarla (ver rendimiento-seguridad-tests.md).

## Construir el punto del cliente
```ts
// Siempre (lon, lat) y siempre como parámetros
const point = sql`ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)`;
const pointGeog = sql`${point}::geography`;
```
`ST_Point(lon, lat, 4326)` es equivalente en PostGIS 3.2 o más.

## RN-04: geocerca de 150 m
```ts
// stamps.repository.ts — ¿el cliente está a menos de 150 m del comercio?
export async function isWithinGeofence(tx: Tx, merchantId: string, lon: number, lat: number): Promise<boolean> {
  const [row] = await tx.select({ dentro: sql<boolean>`true` }).from(merchants)
    .where(and(
      eq(merchants.id, merchantId),
      eq(merchants.active, true),
      sql`ST_DWithin((${merchants.location}::geography), ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography, ${RADIO_GEOFENCE_M})`,
    ))
    .limit(1);
  return row !== undefined;
}
export const RADIO_GEOFENCE_M = 150;   // RN-04
```
- El servicio decide qué hacer: si está afuera, `ForbiddenError` o `ConflictError` con un mensaje que ofrece el QR del cliente (mostrar el QR del cliente en la caja).
- Sin ubicación, no se intenta: se ofrece el QR del cliente (RN-04).
- La geocerca es una defensa contra el abuso, no una prueba fuerte: la ubicación del navegador se puede falsear. Las otras barreras son el token QR de 60 s y un solo uso (RN-03) y la visita única por día (RN-02).

## Cerca tuyo: los N más cercanos
```ts
// merchants.repository.ts
export async function nearby(tx: Tx, p: { lon: number; lat: number; radioM: number; limit: number; type?: MerchantType }) {
  const yo = sql`ST_SetSRID(ST_MakePoint(${p.lon}, ${p.lat}), 4326)::geography`;
  return tx.select({
      id: merchants.id,
      name: merchants.name,
      distanceM: sql<number>`round(ST_Distance((${merchants.location}::geography), ${yo}))`.mapWith(Number),
    })
    .from(merchants)
    .where(and(
      eq(merchants.active, true),
      p.type ? eq(merchants.typeId, p.type) : undefined,
      sql`ST_DWithin((${merchants.location}::geography), ${yo}, ${p.radioM})`,   // tope: no recorre toda la tabla
    ))
    .orderBy(sql`(${merchants.location}::geography) <-> ${yo}`)                  // KNN con el índice de expresión
    .limit(p.limit);
}
```
- `<->` en el `ORDER BY` con `LIMIT` hace que el índice devuelva los más cercanos sin calcular todas las distancias.
- El radio tiene un máximo del servidor (por ejemplo, 20 km) y el `LIMIT` también (`api-engineering`).
- La distancia se devuelve redondeada en metros, y el front la formatea ("350 m", "1,2 km").

## Viewport del mapa
```ts
// Comercios dentro del rectángulo visible de Leaflet (bounds → oeste, sur, este, norte)
.where(and(
  eq(merchants.active, true),
  sql`${merchants.location} && ST_MakeEnvelope(${west}, ${south}, ${este}, ${north}, 4326)`,   // usa el índice de geometry
))
.limit(500)
```
- El front manda `map.getBounds()` convertido a (lon, lat). Un viewport gigante (zoom muy bajo) se limita con el `LIMIT` y, si hace falta, con el agrupamiento del cliente (markercluster).
- Para el mapa se devuelven solo los datos del marcador (id, nombre, coordenadas, tipo), no la ficha completa.

## Validación de entrada
```ts
// packages/shared — el mismo esquema en la web y en la API
const Lon = z.number().min(-180).max(180);
const Lat = z.number().min(-90).max(90);

export const NearQuery = z.object({
  lon: z.coerce.number().pipe(Lon),
  lat: z.coerce.number().pipe(Lat),
  radio: z.coerce.number().int().positive().max(20_000).default(3_000),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const ViewportQuery = z.object({
  west: z.coerce.number().pipe(Lon), south: z.coerce.number().pipe(Lat),
  este: z.coerce.number().pipe(Lon),  north: z.coerce.number().pipe(Lat),
}).refine((v) => v.west < v.este && v.south < v.north, "Viewport inválido");
```

## Salida
- En la API, `{ lon, lat }` explícitos (el modo `xy` de Drizzle ya da `{ x, y }`: mapealo en el DTO para que nadie tenga que acordarse de qué es cada uno).
- Si se usa GeoJSON (`ST_AsGeoJSON(location, 6)`), son 6 decimales, unos 10 cm: más precisión no sirve.
