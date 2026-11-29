import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.ts";

// Un pool por proceso: se crea en el arranque y se cierra en el apagado con db.$client.end().
export function createDb(databaseUrl: string) {
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 5, // instancia chica de Render + límite del pooler de Supabase
    connectionTimeoutMillis: 5_000, // sin esto, pg espera para siempre por una conexión
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000, // por conexión: el pooler no guarda SET de sesión
    idle_in_transaction_session_timeout: 15_000,
  });
  return drizzle({ client: pool, schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;
