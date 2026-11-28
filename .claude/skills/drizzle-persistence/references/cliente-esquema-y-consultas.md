# Cliente, esquema y consultas

Antes de copiar estos ejemplos, mirá lo que ya existe en `apps/api/src/db/` (lo arma la Fase 2 del plan base). Reutilizá los nombres y helpers que haya; los de acá son de referencia.

## Cliente y pool
```ts
// apps/api/src/db/client.ts
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema/index.js";

export function crearDb(databaseUrl: string) {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 5,                                   // instancia chica + límite del pooler de Supabase
    connectionTimeoutMillis: 5_000,           // sin esto, pg espera para siempre por una conexión
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,                // por conexión; el pooler no guarda SET de sesión
    idle_in_transaction_session_timeout: 15_000,
  });
  pool.on("error", (err) => { /* log con el logger del arranque; un cliente ocioso murió */ });
  return drizzle({ client: pool, schema, casing: "snake_case" });
}
export type Db = ReturnType<typeof crearDb>;
```
- Se crea una vez en el composition root (`layered-architecture`) y se cierra en el apagado con `db.$client.end()`.
- `max` se calcula a nivel sistema: instancias × `max` + migraciones + pgAdmin ≤ el límite de conexiones del pooler. Con una instancia de Render, 5 alcanza.
- `pg` no usa prepared statements con nombre salvo que se los pidas. Por eso no se usa `.prepare("nombre")` de Drizzle detrás del pooler en modo transacción.
- TLS hacia Supabase con verificación del certificado (`postgresql-engineering` › operación).

## drizzle.config.ts
```ts
// apps/api/drizzle.config.ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  casing: "snake_case",
  extensionsFilters: ["postgis"],            // que no intente gestionar las tablas de PostGIS
  dbCredentials: { url: process.env.DATABASE_URL_MIGRACIONES ?? process.env.DATABASE_URL! },
  strict: true,
  verbose: true,
});
```
Los nombres de las variables son de ejemplo: usá los de `.env.example`. La conexión de las migraciones es la directa (o el pooler en modo sesión), no la del pooler en modo transacción.

## Esquema por módulo
```ts
// apps/api/src/db/schema/visitas.ts — un archivo por módulo; index.ts reexporta
import { pgTable, uuid, date, timestamp, text, unique, index } from "drizzle-orm/pg-core";
import { usuarios } from "./usuarios.js";
import { comercios } from "./comercios.js";

export const visitas = pgTable("visitas", {
  id: uuid().primaryKey().defaultRandom(),
  clienteId: uuid().notNull().references(() => usuarios.id, { onDelete: "restrict" }),
  comercioId: uuid().notNull().references(() => comercios.id, { onDelete: "restrict" }),
  fechaLocal: date({ mode: "string" }).notNull(),          // la llena el servicio con TZ_NEGOCIO (RN-40, db.md)
  metodo: text({ enum: ["qr_cliente", "qr_local"] }).notNull(),
  creadaEn: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("uq_visitas_cliente_comercio_dia").on(t.clienteId, t.comercioId, t.fechaLocal),  // RN-02
  index("ix_visitas_comercio_creada").on(t.comercioId, t.creadaEn),
]);
```
- Con `casing: "snake_case"`, `clienteId` queda `cliente_id` en la base sin repetir el nombre.
- Las constraints llevan nombre explícito: el repositorio traduce errores por ese nombre.
- Tipos de Cartio (`db.md`): UUID, precios en centavos con `integer()`, `timestamp({ withTimezone: true })`, `geometry('ubicacion', { type: 'point', mode: 'xy', srid: 4326 })` y `vector('embedding', { dimensions: 384 })`.
- Un enum de dominio con `text({ enum: [...] })` o `pgEnum`. `pgEnum` es más difícil de cambiar después (puerta de una vía): elegilo a propósito.
- `numeric` llega como `string` en TypeScript. Cartio no lo usa para dinero (centavos enteros); si aparece, nunca se convierte con `Number()` para hacer cuentas.
- Un módulo no importa las tablas de otro en su repositorio. Las FK entre archivos de esquema sí son normales.

## Relaciones
```ts
// apps/api/src/db/schema/relaciones.ts — API de relaciones de la 0.45 (la 1.0 la cambia)
import { relations } from "drizzle-orm";
export const comerciosRelaciones = relations(comercios, ({ many }) => ({
  productos: many(productos),
  horarios: many(horarios),
}));
```
Sirven para el `with` de las relational queries. No crean FK: las FK se declaran en las columnas.

## Proyección
```ts
// Solo lo que la respuesta necesita
const fila = await tx
  .select({ id: comercios.id, nombre: comercios.nombre, slug: comercios.slug })
  .from(comercios)
  .where(and(eq(comercios.id, id), eq(comercios.activo, true)))
  .limit(1);

// Relational queries con columns y with acotados
const ficha = await tx.query.comercios.findFirst({
  where: (c, { eq, and }) => and(eq(c.slug, slug), eq(c.activo, true)),
  columns: { id: true, nombre: true, descripcion: true },
  with: { productos: { columns: { id: true, nombre: true, precioCentavos: true }, where: (p, { eq }) => eq(p.disponible, true) } },
});
```
`tx.query.*` solo existe si el cliente se creó con `schema`. Para listados que crecen, `select` con paginación es más predecible que un `with` sin límite.

## N+1
```ts
// ✗ una consulta por comercio
for (const c of lista) c.productos = await tx.select().from(productos).where(eq(productos.comercioId, c.id));

// ✓ una sola consulta en lote
if (lista.length > 0) {
  const ids = lista.map((c) => c.id);
  const filas = await tx.select({ id: productos.id, comercioId: productos.comercioId, nombre: productos.nombre })
    .from(productos).where(inArray(productos.comercioId, ids));
  // agrupar en memoria por comercioId
}
```
Cortá antes con una lista vacía: el SQL de `IN ()` vacío no es válido y su manejo cambió entre versiones.

## Keyset
```ts
// Orden total y estable: (creadaEn, id). El cursor es opaco para el cliente (api-engineering).
const pagina = await tx
  .select({ id: resenas.id, texto: resenas.texto, creadaEn: resenas.creadaEn })
  .from(resenas)
  .where(and(
    eq(resenas.comercioId, comercioId),
    cursor ? sql`(${resenas.creadaEn}, ${resenas.id}) < (${cursor.creadaEn}, ${cursor.id})` : undefined,
  ))
  .orderBy(desc(resenas.creadaEn), desc(resenas.id))
  .limit(limite + 1);                               // uno de más para saber si hay otra página
```
`and()` ignora los `undefined`. El índice que lo sostiene está en `postgresql-engineering` › consultas.

## Update condicional y upsert
```ts
// El patrón de RN-03 (consumo atómico) está completo en postgresql-engineering. La forma general:
const [fila] = await tx.update(tabla)
  .set({ campo: nuevoValor, version: sql`${tabla.version} + 1` })
  .where(and(eq(tabla.id, id), eq(tabla.version, versionEsperada)))   // concurrencia optimista
  .returning({ id: tabla.id, version: tabla.version });
if (!fila) throw new ConflictError("El recurso cambió; recargá y volvé a intentar");

// Upsert por clave natural (seed idempotente, datos de referencia)
await tx.insert(tiposComercio)
  .values(tipos)
  .onConflictDoUpdate({ target: tiposComercio.slug, set: { nombre: sql`excluded.nombre` } });

// Ignorar duplicados a propósito
await tx.insert(favoritos).values({ usuarioId, comercioId }).onConflictDoNothing();
```

## SQL crudo seguro
```ts
// ✓ la plantilla parametriza los valores
const filas = await tx.execute(sql`
  SELECT id FROM comercios
  WHERE ST_DWithin(ubicacion::geography, ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography, ${metros})
`);

// ✗ nunca: el input del usuario dentro de sql.raw
tx.execute(sql.raw(`SELECT * FROM comercios WHERE nombre = '${nombre}'`));
```
`sql.identifier()` existe para nombres de tablas o columnas, pero en Cartio no hace falta: los nombres dinámicos salen de un mapa.

## Orden dinámico desde un mapa cerrado
```ts
const ORDENES = {
  puntaje: [desc(comercios.puntajeAjustado), asc(comercios.id)],
  nombre: [asc(comercios.nombre), asc(comercios.id)],
} as const;
type Orden = keyof typeof ORDENES;            // el esquema Zod de la ruta usa z.enum(["puntaje", "nombre"])
query.orderBy(...ORDENES[orden]);
```
