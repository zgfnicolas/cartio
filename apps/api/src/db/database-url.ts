// =============================================================================================
// database-url.ts — a qué base de datos se conecta cada proceso de la API
// =============================================================================================
//
// Es la única fuente de la cadena de conexión (DATABASE_URL). La usan:
//   - drizzle.config.ts → drizzle-kit (db:migrate, db:check, db:generate);
//   - src/db/seed/index.ts → el seed de demo (db:seed);
//   - desde la Fase 3, la configuración de la API cuando arranca el servidor.
//
// Una DATABASE_URL tiene cinco partes:
//
//   postgresql://cartio:cartio@localhost:5433/cartio
//                └─┬──┘ └─┬──┘ └───┬───┘ └┬─┘ └─┬──┘
//               usuario  clave   máquina  puerto base
//
// Cómo se resuelve en cada entorno:
//
//   | Entorno                 | Dónde corre        | Base                    | De dónde sale la URL                    |
//   |-------------------------|--------------------|-------------------------|-----------------------------------------|
//   | Desarrollo (tu máquina) | npm run dev / CLI  | Docker, en localhost    | Se arma acá con DB_PORT (5432 si falta) |
//   | Prueba                  | Render (develop)   | Supabase de prueba      | DATABASE_URL del panel de Render        |
//   | Producción              | Render (main)      | Supabase de producción  | DATABASE_URL del panel de Render        |
//   | Migración a Supabase    | Terminal de alguien| Supabase (sesión, 5432) | DATABASE_URL escrita en esa terminal    |
//
// Por qué en desarrollo no hace falta DATABASE_URL: en local la dirección siempre es la de Docker
// (usuario, clave y base "cartio", en localhost) y solo puede cambiar el puerto. Ese puerto se define
// una sola vez, en DB_PORT del .env de la raíz, y lo leen Docker Compose (para publicar la base) y
// esta función (para conectarse). Así el puerto no se repite en dos archivos.
//
// Puertos en desarrollo: adentro del contenedor PostgreSQL siempre escucha en el 5432. DB_PORT es
// el puerto de tu máquina donde Docker lo publica (docker-compose.yml: '127.0.0.1:${DB_PORT:-5432}:5432').
// Se cambia cuando el 5432 de Windows está ocupado (otro PostgreSQL instalado) o reservado.
// =============================================================================================

// Las variables de entorno tal como llegan: un diccionario de nombre → texto, que puede faltar.
// Se recibe como parámetro (en vez de leer process.env acá adentro) para que los tests puedan
// pasar un entorno inventado sin tocar el del proceso. Readonly: esta función nunca lo modifica.
type Env = Readonly<Record<string, string | undefined>>;

// Puerto estándar de PostgreSQL. Es el que se usa si DB_PORT no está definido, y el que se muestra
// cuando una URL no trae puerto (PostgreSQL asume 5432 en ese caso).
const DEFAULT_DB_PORT = 5432;

// Credenciales de ejemplo del servicio db de docker-compose.yml (POSTGRES_USER, POSTGRES_PASSWORD y
// POSTGRES_DB). No son secretas: la base de Docker se publica solo en 127.0.0.1, o sea, solo se
// puede entrar desde tu propia máquina. Si cambian en el compose, hay que cambiarlas acá también.
const LOCAL_USER = "cartio";
const LOCAL_PASSWORD = "cartio";
const LOCAL_DATABASE = "cartio";

/**
 * Devuelve la cadena de conexión que hay que usar, según el entorno.
 *
 * Orden de decisión (gana la primera que aplica):
 *   1. DATABASE_URL definida → se usa tal cual. Es el caso de prueba, producción y de quien migra
 *      a Supabase desde su terminal. También sirve en local si alguien quiere apuntar a otra base.
 *   2. Producción (NODE_ENV=production) sin DATABASE_URL → error. En Render nunca hay que caer en
 *      localhost: ahí no hay ninguna base, y es mejor que la API no arranque con un mensaje claro.
 *   3. Si no (desarrollo) → la base de Docker: localhost, en el puerto DB_PORT o 5432.
 *
 * @param env - Variables de entorno; en uso real, `process.env`. Se leen `DATABASE_URL`,
 *   `NODE_ENV` y `DB_PORT`.
 * @returns La cadena de conexión `postgresql://usuario:clave@host:puerto/base`.
 * @throws {Error} Si es producción y falta `DATABASE_URL`, o si `DB_PORT` no es un puerto válido.
 *
 * @example
 * resolveDatabaseUrl({ DATABASE_URL: "postgresql://u:p@x.supabase.com:6543/postgres" });
 * // → "postgresql://u:p@x.supabase.com:6543/postgres"
 * resolveDatabaseUrl({ DB_PORT: "5433" }); // → "postgresql://cartio:cartio@localhost:5433/cartio"
 * resolveDatabaseUrl({});                  // → "postgresql://cartio:cartio@localhost:5432/cartio"
 * resolveDatabaseUrl({ NODE_ENV: "production" }); // lanza "Falta DATABASE_URL"
 */
export function resolveDatabaseUrl(env: Env): string {
  // 1. ¿Alguien dio la dirección completa? `?.` evita romper si la variable no existe, y `trim()`
  //    hace que una línea vacía o con espacios (DATABASE_URL= ) cuente como "no definida".
  const explicitUrl = env.DATABASE_URL?.trim();
  if (explicitUrl) return explicitUrl;

  // 2. Sin DATABASE_URL en producción: es un error de configuración del servidor (falta cargarla
  //    en el panel de Render). Se corta acá para no conectarse a localhost por error.
  //    Ojo: quien migra a Supabase desde su terminal normalmente no tiene NODE_ENV=production; si
  //    se olvida la cadena, cae en el paso 3 y drizzle-kit lo muestra (ver drizzle.config.ts).
  if (env.NODE_ENV === "production") {
    throw new Error("Falta DATABASE_URL: en producción se define siempre, con la cadena de Supabase");
  }

  // 3. Desarrollo: se arma la dirección de Docker. Solo cambia el puerto, que sale de DB_PORT
  //    (cargado desde el .env de la raíz) o queda en 5432.
  const port = parseDbPort(env.DB_PORT);
  return `postgresql://${LOCAL_USER}:${LOCAL_PASSWORD}@localhost:${port}/${LOCAL_DATABASE}`;
}

/**
 * Describe a qué base apunta una URL, sin usuario ni contraseña: "host:puerto/base".
 *
 * Sirve para imprimir en la terminal a dónde se va a conectar un comando (drizzle-kit, el seed)
 * sin mostrar secretos.
 *
 * @param url - Una cadena de conexión, normalmente el resultado de `resolveDatabaseUrl`.
 * @returns `host:puerto/base`; si la URL no trae puerto, muestra 5432.
 * @throws {Error} Si la URL está mal formada. El mensaje no incluye la cadena, para no filtrar
 *   la contraseña.
 *
 * @example
 * describeDatabaseTarget("postgresql://user:secret@x.supabase.com:6543/postgres");
 * // → "x.supabase.com:6543/postgres"
 * describeDatabaseTarget("postgresql://cartio:cartio@localhost/cartio"); // → "localhost:5432/cartio"
 */
export function describeDatabaseTarget(url: string): string {
  let target: URL;
  try {
    // new URL separa la cadena en partes (hostname, port, pathname, username, password...).
    target = new URL(url);
  } catch {
    // Si la URL está mal formada (por ejemplo, una contraseña con caracteres especiales sin
    // codificar), el TypeError de new URL guarda la cadena completa en su propiedad `input`, y
    // Node la imprime si el error no se captura: la contraseña terminaría en la terminal o en los
    // logs. Por eso se descarta ese error y se lanza uno propio, sin la cadena ni la causa.
    throw new Error("DATABASE_URL no es una URL válida (revisá que la contraseña esté codificada)");
  }
  // target.port viene vacío ("") cuando la URL no trae puerto: en ese caso se muestra el 5432.
  // target.pathname es "/<base>", con la barra incluida.
  return `${target.hostname}:${target.port || String(DEFAULT_DB_PORT)}${target.pathname}`;
}

/**
 * Convierte DB_PORT (texto) en un número de puerto válido.
 *
 * Las variables de entorno siempre llegan como texto, así que hay que convertir y validar.
 *
 * @param raw - El valor de `DB_PORT` tal como llega del entorno; puede faltar.
 * @returns El puerto como número; 5432 si `raw` falta o está vacío.
 * @throws {Error} Si no es un entero entre 1 y 65535.
 *
 * @example
 * parseDbPort(undefined); // → 5432 (también "" o "  ")
 * parseDbPort(" 5433 ");  // → 5433
 * parseDbPort("abc");     // lanza "DB_PORT inválido" (también "0", "65536", "54.32" o "-1")
 */
function parseDbPort(raw: string | undefined): number {
  const value = raw?.trim();
  if (!value) return DEFAULT_DB_PORT;

  const port = Number(value);
  // /^\d+$/: solo dígitos, así se rechazan decimales ("54.32"), negativos ("-1") y texto ("abc").
  // 1–65535: el rango de puertos TCP válidos.
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error(`DB_PORT inválido: "${value}". Tiene que ser un número entre 1 y 65535`);
  }
  return port;
}
