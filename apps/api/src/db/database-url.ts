// Única fuente de la cadena de conexión de la API, drizzle-kit y el seed.
// Prueba y producción pasan DATABASE_URL explícita (Supabase). En local es opcional: sin ella se usa
// la base de Docker en localhost, en el puerto DB_PORT del .env de la raíz (el mismo que publica
// docker-compose.yml), o 5432 si no está definido.

type Env = Readonly<Record<string, string | undefined>>;

const DEFAULT_DB_PORT = 5432;

// Credenciales de ejemplo del servicio db de docker-compose.yml: solo valen en esta máquina.
const LOCAL_USER = "cartio";
const LOCAL_PASSWORD = "cartio";
const LOCAL_DATABASE = "cartio";

export function resolveDatabaseUrl(env: Env): string {
  const explicitUrl = env.DATABASE_URL?.trim();
  if (explicitUrl) return explicitUrl;

  // En el servidor nunca se cae en localhost: si falta la cadena, es un error de configuración.
  if (env.NODE_ENV === "production") {
    throw new Error("Falta DATABASE_URL: en producción se define siempre, con la cadena de Supabase");
  }

  const port = parseDbPort(env.DB_PORT);
  return `postgresql://${LOCAL_USER}:${LOCAL_PASSWORD}@localhost:${port}/${LOCAL_DATABASE}`;
}

// host:puerto/base, sin usuario ni contraseña: para mostrar a qué base se conecta un comando.
export function describeDatabaseTarget(url: string): string {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    // El TypeError de new URL trae la cadena completa en `input`, con la contraseña: no se propaga.
    throw new Error("DATABASE_URL no es una URL válida (revisá que la contraseña esté codificada)");
  }
  return `${target.hostname}:${target.port || String(DEFAULT_DB_PORT)}${target.pathname}`;
}

function parseDbPort(raw: string | undefined): number {
  const value = raw?.trim();
  if (!value) return DEFAULT_DB_PORT;

  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`DB_PORT inválido: "${value}". Tiene que ser un número entre 1 y 65535`);
  }
  return port;
}
