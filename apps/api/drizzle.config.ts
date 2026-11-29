import { defineConfig } from 'drizzle-kit';

// drizzle-kit no carga el .env por su cuenta: process.loadEnvFile lo lee si existe.
try {
  process.loadEnvFile('.env');
} catch {
  // Sin .env: se usan las variables del entorno (CI, Render). En producción, DATABASE_URL apunta a Supabase y no a Docker: el valor lo carga Render o el CI, no el .env de desarrollo. Si no está definida, se lanza un error más abajo.
}

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('Falta DATABASE_URL: copiá apps/api/.env.example a apps/api/.env');
}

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
