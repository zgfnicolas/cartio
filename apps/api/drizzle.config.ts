// =============================================================================================
// drizzle.config.ts — configuración de drizzle-kit (npm run db:migrate, db:check, db:generate)
// =============================================================================================
//
// drizzle-kit lee este archivo cada vez que corre. Los scripts de npm lo ejecutan dentro de
// apps/api, así que las rutas relativas de acá ('.env', './drizzle', '../../.env') parten de esa
// carpeta.
//
// Qué base usa en cada caso (lo decide resolveDatabaseUrl, en src/db/database-url.ts):
//
//   Desarrollo (tu máquina):
//     npm run db:migrate
//       → carga apps/api/.env (sin DATABASE_URL) y el .env de la raíz (DB_PORT=5433, por ejemplo)
//       → resolveDatabaseUrl arma postgresql://cartio:cartio@localhost:5433/cartio
//       → imprime "drizzle-kit → localhost:5433/cartio" y migra la base de Docker
//
//   Migración a Supabase (prueba o producción, a mano, desde la terminal de alguien del equipo):
//     DATABASE_URL="<pooler de Supabase, modo sesión>" npm run db:migrate          (Git Bash)
//     $env:DATABASE_URL = "<...>"; npm run db:migrate; Remove-Item Env:DATABASE_URL (PowerShell)
//       → la variable de la terminal gana sobre los .env
//       → imprime "drizzle-kit → <host de Supabase>:5432/postgres" y migra Supabase
//     Si alguien se olvida la variable, la línea muestra "localhost": hay que cortar ahí.
//     La cadena lleva la contraseña y la terminal guarda el historial (Git Bash y PowerShell):
//     en Git Bash, con HISTCONTROL=ignorespace, empezá el comando con un espacio; en PowerShell,
//     cargá la variable con $env:DATABASE_URL = Read-Host para no escribirla en el comando.
//
//   El CI y Render no corren migraciones: si lo hicieran, no hay .env y la DATABASE_URL vendría
//   de las variables del entorno, igual que en la terminal.
//
//   El procedimiento completo para migrar prueba y producción (qué cadena usar, el checklist y
//   el orden respecto del merge) está en docs/deployment.md › Migraciones: esa es la fuente.
// =============================================================================================

import { defineConfig } from 'drizzle-kit';
import { describeDatabaseTarget, resolveDatabaseUrl } from './src/db/database-url.ts';

// 1. Cargar los archivos .env.
//
// drizzle-kit no carga ningún .env por su cuenta. process.loadEnvFile(ruta) lee un archivo
// .env y copia sus variables a process.env, con una regla clave: si una variable YA existe, no
// la pisa. Por eso el orden de carga define quién gana, y gana el primero que la define:
//
//   1.º la terminal        → lo que se escribió en el comando (DATABASE_URL=... npm run ...)
//   2.º apps/api/.env      → se carga primero: la configuración de la API
//   3.º .env de la raíz    → se carga después: aporta DB_PORT (el mismo que usa Docker Compose)
//
// Si los dos .env definieran lo mismo, gana el de apps/api.
for (const file of ['.env', '../../.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // El archivo no existe: no es un error. Los dos son opcionales para drizzle-kit (en el CI,
    // en Render o en la terminal de quien migra a Supabase no hay .env), y se siguen usando las
    // variables que ya tenga el entorno.
  }
}

// 2. Resolver a qué base conectarse.
//
// process.env ya tiene todo lo cargado (terminal + apps/api/.env + .env de la raíz).
// resolveDatabaseUrl decide:
//   - con DATABASE_URL → usa esa (Supabase en prueba y producción);
//   - sin DATABASE_URL y con NODE_ENV=production → error;
//   - sin DATABASE_URL en desarrollo → localhost:DB_PORT (5432 por defecto), la base de Docker.
// Si DB_PORT es inválido, falla acá con un mensaje claro antes de intentar conectarse.
const url = resolveDatabaseUrl(process.env);

// 3. Mostrar a qué base apunta, sin usuario ni contraseña (por ejemplo, "localhost:5433/cartio").
//
// drizzle-kit migrate no muestra el motivo cuando falla la conexión, y no dice a qué base se
// conectó. Esta línea deja a la vista el destino:
//   - en tu máquina, confirma que usa el puerto de DB_PORT;
//   - al migrar a Supabase, si muestra "localhost" es que falta la DATABASE_URL de Supabase.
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
