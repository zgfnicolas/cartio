# Cliente, esquema y consultas

> Los errores de los ejemplos (`ConflictError`, `NotFoundError`, `ForbiddenError`, `DependencyError`, `AppError`) son nombres de referencia, no clases del repo: en Cartio cada módulo lanza su error (`ReviewError`, `RedemptionError`, `CheckoutError`…) y el controlador lo traduce a `ApiError(status, code, title)` (`apps/api/src/middlewares/problem.ts`).

Antes de copiar estos ejemplos, mirá lo que ya existe en `apps/api/src/db/` (lo arma la Fase 2 del plan base). Reutilizá los nombres y helpers que haya; los de acá son de referencia.

## Cliente y pool
```ts
// apps/api/src/db/client.ts
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema/index.js";

export function createDb(databaseUrl: string) {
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
export type Db = ReturnType<typeof createDb>;
```
- Se crea una vez en el composition root (`layered-architecture`) y se cierra en el apagado con `db.$client.end()`.
- `max` se calcula a nivel sistema: instancias × `max` + migraciones + pgAdmin ≤ el límite de conexiones del pooler. Con una instancia de Render, 5 alcanza.
- `pg` no usa prepared statements con nombre salvo que se los pidas. Por eso no se usa `.prepare("name")` de Drizzle detrás del pooler en modo transacción.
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
  dbCredentials: { url: process.env.DATABASE_URL! },
  strict: true,
  verbose: true,
});
```
Los nombres de las variables son de ejemplo: usá los de `.env.example`. La conexión de las migraciones es la directa (o el pooler en modo sesión), no la del pooler en modo transacción.

## Esquema por módulo
```ts
// apps/api/src/db/schema/loyalty.ts — un archivo por módulo; index.ts reexporta
import { pgTable, uuid, date, timestamp, text, unique, index } from "drizzle-orm/pg-core";
import { users } from "./usuarios.js";
import { merchants } from "./comercios.js";

export const visits = pgTable("visits", {
  id: uuid().primaryKey().defaultRandom(),
  customerId: uuid().notNull().references(() => users.id, { onDelete: "restrict" }),
  merchantId: uuid().notNull().references(() => merchants.id, { onDelete: "restrict" }),
  businessDate: date({ mode: "string" }).notNull(),          // la llena el servicio con BUSINESS_TZ (RN-40, db.md)
  method: text({ enum: ["qr_customer", "qr_local"] }).notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  unique("uq_visits_customer_merchant_business_date").on(t.customerId, t.merchantId, t.businessDate),  // RN-02
  index("ix_visits_merchant_created").on(t.merchantId, t.createdAt),
]);
```
- Con `casing: "snake_case"`, `customerId` queda `customer_id` en la base sin repetir el nombre.
- Las constraints llevan nombre explícito: el repositorio traduce errores por ese nombre.
- Tipos de Cartio (`db.md`): UUID, precios en centavos con `integer()`, `timestamp({ withTimezone: true })`, `geometry('location', { type: 'point', mode: 'xy', srid: 4326 })` y `vector('embedding', { dimensions: 384 })`.
- Un enum de dominio con `text({ enum: [...] })` o `pgEnum`. `pgEnum` es más difícil de cambiar después (puerta de una vía): elegilo a propósito.
- `numeric` llega como `string` en TypeScript. Cartio no lo usa para dinero (centavos enteros); si aparece, nunca se convierte con `Number()` para hacer cuentas.
- Un módulo no importa las tablas de otro en su repositorio. Las FK entre archivos de esquema sí son normales.

## Relaciones
```ts
// apps/api/src/db/schema/relations.ts — API de relaciones de la 0.45 (la 1.0 la cambia)
import { relations } from "drizzle-orm";
export const merchantsRelations = relations(merchants, ({ many }) => ({
  menuItems: many(menuItems),
  openingHours: many(openingHours),
}));
```
Sirven para el `with` de las relational queries. No crean FK: las FK se declaran en las columnas.

## Proyección
```ts
// Solo lo que la respuesta necesita
const row = await tx
  .select({ id: merchants.id, name: merchants.name, slug: merchants.slug })
  .from(merchants)
  .where(and(eq(merchants.id, id), eq(merchants.active, true)))
  .limit(1);

// Relational queries con columns y with acotados
const detail = await tx.query.merchants.findFirst({
  where: (c, { eq, and }) => and(eq(c.slug, slug), eq(c.active, true)),
  columns: { id: true, name: true, description: true },
  with: { menuItems: { columns: { id: true, name: true, priceCents: true }, where: (p, { eq }) => eq(p.available, true) } },
});
```
`tx.query.*` solo existe si el cliente se creó con `schema`. Para listados que crecen, `select` con paginación es más predecible que un `with` sin límite.

## N+1
```ts
// ✗ una consulta por comercio
for (const c of list) c.menuItems = await tx.select().from(menuItems).where(eq(menuItems.merchantId, c.id));

// ✓ una sola consulta en lote
if (list.length > 0) {
  const ids = list.map((c) => c.id);
  const rows = await tx.select({ id: menuItems.id, merchantId: menuItems.merchantId, name: menuItems.name })
    .from(menuItems).where(inArray(menuItems.merchantId, ids));
  // agrupar en memoria por merchantId
}
```
Cortá antes con una lista vacía: el SQL de `IN ()` vacío no es válido y su manejo cambió entre versiones.

## Keyset
```ts
// Orden total y estable: (creadaEn, id). El cursor es opaco para el cliente (api-engineering).
const page = await tx
  .select({ id: reviews.id, text: reviews.text, createdAt: reviews.createdAt })
  .from(reviews)
  .where(and(
    eq(reviews.merchantId, merchantId),
    cursor ? sql`(${reviews.createdAt}, ${reviews.id}) < (${cursor.createdAt}, ${cursor.id})` : undefined,
  ))
  .orderBy(desc(reviews.createdAt), desc(reviews.id))
  .limit(limit + 1);                               // uno de más para saber si hay otra página
```
`and()` ignora los `undefined`. El índice que lo sostiene está en `postgresql-engineering` › consultas.

## Update condicional y upsert
```ts
// El patrón de RN-03 (consumo atómico) está completo en postgresql-engineering. La forma general:
const [row] = await tx.update(table)
  .set({ field: newValue, version: sql`${table.version} + 1` })
  .where(and(eq(table.id, id), eq(table.version, expectedVersion)))   // concurrencia optimista
  .returning({ id: table.id, version: table.version });
if (!row) throw new ConflictError("El recurso cambió; recargá y volvé a intentar");

// Upsert por clave natural (seed idempotente, datos de referencia)
await tx.insert(merchantTypes)
  .values(types)
  .onConflictDoUpdate({ target: merchantTypes.slug, set: { name: sql`excluded.name` } });

// Ignorar duplicados a propósito
await tx.insert(favorites).values({ userId, merchantId }).onConflictDoNothing();
```

## SQL crudo seguro
```ts
// ✓ la plantilla parametriza los valores
const rows = await tx.execute(sql`
  SELECT id FROM merchants
  WHERE ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography, ${meters})
`);

// ✗ nunca: el input del usuario dentro de sql.raw
tx.execute(sql.raw(`SELECT * FROM merchants WHERE name = '${name}'`));
```
`sql.identifier()` existe para nombres de tablas o columnas, pero en Cartio no hace falta: los nombres dinámicos salen de un mapa.

## Orden dinámico desde un mapa cerrado
```ts
const SORTS = {
  score: [desc(merchants.adjustedScore), asc(merchants.id)],
  name: [asc(merchants.name), asc(merchants.id)],
} as const;
type Sort = keyof typeof SORTS;            // el esquema Zod de la ruta usa z.enum(["puntaje", "nombre"])
query.orderBy(...SORTS[order]);
```
