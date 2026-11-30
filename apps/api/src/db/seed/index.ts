// Seed de la demo: vacía todas las tablas y recarga con ids fijos (idempotente).
// Uso: DEMO_SEED_PASSWORD en apps/api/.env y npm run db:seed.
import argon2 from "argon2";
import { getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { createDb } from "../client.ts";
import { describeDatabaseTarget, resolveDatabaseUrl } from "../database-url.ts";
import * as schema from "../schema/index.ts";

// DATABASE_URL, o en local la base de Docker en localhost:DB_PORT (src/db/database-url.ts).
const databaseUrl = resolveDatabaseUrl(process.env);
const seedPassword = process.env.DEMO_SEED_PASSWORD;
if (!seedPassword || seedPassword.length < 12) {
  // La contraseña de las cuentas de demo nunca se escribe en el repo.
  throw new Error("Falta DEMO_SEED_PASSWORD (mínimo 12 caracteres) para las cuentas de demo");
}

// El seed vacía todas las tablas: solo corre contra una base local, salvo permiso explícito
// (por ejemplo, la base de la demo en Supabase, docs/sad.md). Así una DATABASE_URL de producción
// cargada por error en el entorno no borra datos.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "db"]);
const target = new URL(databaseUrl);
const targetLabel = describeDatabaseTarget(databaseUrl);
if (!LOCAL_HOSTS.has(target.hostname) && process.env.SEED_ALLOW_REMOTE !== "1") {
  throw new Error(
    `El seed vacía la base y DATABASE_URL apunta a ${targetLabel}, que no es local. ` +
      "Si de verdad querés recargar esa base, corrélo con SEED_ALLOW_REMOTE=1.",
  );
}
console.log(`Seed sobre ${targetLabel}: se vacían todas las tablas.`);

const ids = {
  admin: "00000000-0000-4000-8000-000000000001",
  owner: "00000000-0000-4000-8000-000000000002",
  staff: "00000000-0000-4000-8000-000000000003",
  customer: "00000000-0000-4000-8000-000000000004",
  merchant: "00000000-0000-4000-8000-000000000101",
} as const;

const merchantTypes = [
  { slug: "restaurant", name: "Restaurante", sortOrder: 1 },
  { slug: "cafe", name: "Cafetería", sortOrder: 2 },
  { slug: "ice_cream_shop", name: "Heladería", sortOrder: 3 },
  { slug: "fast_food", name: "Comida rápida", sortOrder: 4 },
  { slug: "bakery", name: "Panadería", sortOrder: 5 },
];

const db = createDb(databaseUrl);
try {
  const passwordHash = await argon2.hash(seedPassword, { type: argon2.argon2id });
  const now = new Date();

  await db.transaction(async (tx) => {
    // Todas las tablas del esquema, sacadas del propio esquema: sin nombres a mano.
    const schemaExports: unknown[] = Object.values(schema);
    const tables = schemaExports.filter((value): value is PgTable => is(value, PgTable));
    const names = sql.join(
      tables.map((table) => sql.identifier(getTableName(table))),
      sql`, `,
    );
    await tx.execute(sql`TRUNCATE TABLE ${names} RESTART IDENTITY CASCADE`);

    await tx.insert(schema.merchantTypes).values(merchantTypes);

    const userRow = (id: string, email: string, name: string, role: "customer" | "admin") => ({
      id,
      email,
      name,
      role,
      passwordHash,
      emailVerifiedAt: now,
    });
    await tx
      .insert(schema.users)
      .values([
        userRow(ids.admin, "admin@cartio.test", "Admin Demo", "admin"),
        userRow(ids.owner, "owner@cartio.test", "Dueña Demo", "customer"),
        userRow(ids.staff, "staff@cartio.test", "Empleado Demo", "customer"),
        userRow(ids.customer, "customer@cartio.test", "Cliente Demo", "customer"),
      ]);

    await tx.insert(schema.merchants).values({
      id: ids.merchant,
      name: "Café de la Demo",
      slug: "cafe-de-la-demo",
      typeSlug: "cafe",
      description: "Comercio de demostración.",
      address: "Av. Santa Fe 3200, CABA",
      location: { x: -58.4106, y: -34.5875 }, // longitud, latitud
      priceRange: 2,
    });
    await tx.insert(schema.stampPrograms).values({ merchantId: ids.merchant });
    await tx.insert(schema.merchantMembers).values([
      { userId: ids.owner, merchantId: ids.merchant, role: "owner" },
      { userId: ids.staff, merchantId: ids.merchant, role: "staff" },
    ]);
  });

  console.log("Seed listo: 5 tipos de comercio, 4 cuentas de demo y 1 comercio.");
} finally {
  await db.$client.end();
}
