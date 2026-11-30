import { defineConfig } from 'drizzle-kit';
import { describeDatabaseTarget, resolveDatabaseUrl } from './src/db/database-url.ts';

// drizzle-kit no carga el .env por su cuenta: process.loadEnvFile lo lee si existe. Primero el de
// apps/api y después el de la raíz (DB_PORT); loadEnvFile no pisa lo que ya está definido, así que
// gana el de apps/api y, por encima de los dos, lo que venga de la terminal.
for (const file of ['.env', '../../.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Sin ese archivo: se usan las variables del entorno (CI, Render, la terminal de quien migra).
  }
}

// En prueba y producción, DATABASE_URL apunta a Supabase y la carga quien migra en su terminal.
// En local es opcional: sin ella, la base de Docker en localhost:DB_PORT (5432 por defecto).
const url = resolveDatabaseUrl(process.env);
// A qué base apunta, sin la contraseña: así quien migra a Supabase ve si se olvidó la cadena.
console.log(`drizzle-kit → ${describeDatabaseTarget(url)}`);

// Export por defecto que lee el CLI de drizzle-kit (generate, migrate, check). defineConfig no transforma nada: devuelve el mismo objeto y solo sirve para que TypeScript valide y autocomplete las opciones.
export default defineConfig({
  dialect: 'postgresql', // "postgresql" | "mysql" | "sqlite" | "turso" | "singlestore" | "gel" (mysql2 o better-sqlite3 son drivers, no dialectos)
  schema: './src/db/schema/index.ts', // Dónde están las tablas. drizzle-kit importa este archivo y recorre lo que exporta (tablas, enums, índices)
  out: './drizzle', // Dónde escribe las migraciones .sql y la carpeta meta/: los snapshots y el journal con el orden de las migraciones generadas (las aplicadas se registran en la base, en drizzle.__drizzle_migrations)
  casing: 'snake_case', // En TypeScript escribís customerId y en la base queda customer_id, sin repetir el nombre en cada columna. Tiene que coincidir con el casing de client.ts: si no, las consultas buscarían columnas que no existen
  // Que no intente gestionar las tablas propias de PostGIS (spatial_ref_sys).
  extensionsFilters: ['postgis'], // PostGIS crea sus propias tablas, como spatial_ref_sys. Sin este filtro, drizzle-kit las ve, no las encuentra en tu esquema y propone borrarlas
  dbCredentials: { url }, // A qué base se conecta. generate y check no la usan (comparan el esquema con los snapshots de meta/); migrate sí, para aplicar las migraciones
  strict: true, // Pide confirmación antes de ejecutar las sentencias de drizzle-kit push. Acá es una red de seguridad extra, porque push está prohibido en el repo
  verbose: true, // Imprime todas las sentencias SQL que ejecutaría drizzle-kit push. No cambia la salida de generate ni de migrate
});
