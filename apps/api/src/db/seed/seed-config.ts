// Configuración y guardias del seed de demo (#104). Es una función pura sobre el entorno, así
// que se prueba con tablas de casos; `index.ts` solo la llama. El seed vacía una base y sube
// archivos con una clave de servicio, por eso acá se corta ante cualquier duda.
import { loadStorageConfig, type StorageConfig } from '../../lib/storage/storage-config.ts';
import { describeDatabaseTarget, resolveDatabaseUrl } from '../database-url.ts';

type Env = Readonly<Record<string, string | undefined>>;

export const MIN_PASSWORD_LENGTH = 12;

// Hosts de la base de Docker. Cualquier otro es "remoto".
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', 'db']);

export interface SeedConfig {
  databaseUrl: string;
  /** `host:puerto/base`, sin usuario ni contraseña. */
  targetLabel: string;
  isLocal: boolean;
  demoPassword: string;
  adminPassword: string;
  /** Con valor, el seed sube las fotos a ese Storage; `null`, no las sube. */
  storage: StorageConfig | null;
  /** Avisos para mostrar al empezar (por ejemplo, por qué no se suben las fotos). */
  notices: string[];
}

/**
 * Valida el entorno del seed y arma su configuración.
 *
 * Contra una base remota exige, además de `SEED_ALLOW_REMOTE=1`, que `SEED_CONFIRM_TARGET`
 * repita el destino (`host:puerto/base`): una `DATABASE_URL` de producción cargada por error no
 * alcanza para vaciarla. Las fotos solo se suben si la base es remota y el proyecto de Storage es
 * el mismo que el de la base.
 *
 * @throws {Error} Un mensaje claro, sin contraseñas ni claves.
 */
export function resolveSeedConfig(env: Env): SeedConfig {
  const databaseUrl = resolveDatabaseUrl(env);
  const targetLabel = describeDatabaseTarget(databaseUrl); // lanza si la URL no es válida
  const target = new URL(databaseUrl);
  const isLocal = LOCAL_HOSTS.has(target.hostname);

  // `pg` deja que `?host=` pise el host de la URL: sin este rechazo, el chequeo de "local" se
  // saltea con `postgresql://u:p@localhost/db?host=otra-maquina`.
  if (target.searchParams.has('host') || target.searchParams.has('hostaddr')) {
    throw new Error('DATABASE_URL no puede traer "host" ni "hostaddr" en la consulta (?host=…)');
  }

  if (!isLocal) {
    if (env.NODE_ENV === 'production') {
      throw new Error('El seed no corre con NODE_ENV=production: vacía la base.');
    }
    if (env.SEED_ALLOW_REMOTE !== '1') {
      throw new Error(
        `El seed vacía la base y DATABASE_URL apunta a ${targetLabel}, que no es local. ` +
          'Si de verdad querés recargar esa base, corrélo con SEED_ALLOW_REMOTE=1.',
      );
    }
    if (env.SEED_CONFIRM_TARGET?.trim() !== targetLabel) {
      throw new Error(
        `Para vaciar ${targetLabel}, confirmá el destino: SEED_CONFIRM_TARGET=${targetLabel}`,
      );
    }
  }

  // Las contraseñas de las cuentas de demo nunca se escriben en el repo.
  const demoPassword = env.DEMO_SEED_PASSWORD;
  if (!demoPassword || demoPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Falta DEMO_SEED_PASSWORD (mínimo ${MIN_PASSWORD_LENGTH} caracteres) para las cuentas de demo`,
    );
  }
  // La del admin va aparte en cada entorno remoto. En local, por comodidad, cae en la de demo.
  let adminPassword = env.ADMIN_SEED_PASSWORD;
  if (!adminPassword) {
    if (!isLocal) {
      throw new Error(
        `Falta ADMIN_SEED_PASSWORD (mínimo ${MIN_PASSWORD_LENGTH} caracteres): en una base remota la ` +
          'cuenta de admin no comparte contraseña con las de demo.',
      );
    }
    adminPassword = demoPassword;
  } else if (adminPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `ADMIN_SEED_PASSWORD tiene que tener al menos ${MIN_PASSWORD_LENGTH} caracteres`,
    );
  } else if (!isLocal && adminPassword === demoPassword) {
    throw new Error(
      'ADMIN_SEED_PASSWORD tiene que ser distinta de DEMO_SEED_PASSWORD en una base remota',
    );
  }

  const notices: string[] = [];
  const storageConfig = loadStorageConfig(env); // lanza si las variables están a medias
  let storage: StorageConfig | null = null;
  if (storageConfig === null) {
    notices.push('Sin SUPABASE_URL ni SUPABASE_SERVICE_ROLE_KEY: no se suben las fotos.');
  } else if (isLocal) {
    notices.push('La base es local: no se suben las fotos aunque haya claves de Storage.');
  } else if (!sameSupabaseProject(storageConfig.supabaseUrl, target)) {
    throw new Error(
      `SUPABASE_URL (${storageConfig.supabaseUrl}) no parece del mismo proyecto que la base ` +
        `(${targetLabel}). Con la clave de servicio se escribe en ese Storage: corregí la URL o ` +
        'quitá las claves de Storage para cargar solo los datos.',
    );
  } else {
    storage = storageConfig;
  }

  return {
    databaseUrl,
    targetLabel,
    isLocal,
    demoPassword,
    adminPassword,
    storage,
    notices,
  };
}

/**
 * ¿El proyecto de `SUPABASE_URL` (`https://<ref>.supabase.co`) es el de la base? El pooler usa
 * el usuario `postgres.<ref>` y la conexión directa, el host `db.<ref>.supabase.co`.
 */
function sameSupabaseProject(supabaseUrl: string, database: URL): boolean {
  const ref = new URL(supabaseUrl).hostname.split('.')[0];
  if (!ref) return false;
  const user = decodeURIComponent(database.username);
  return user.endsWith(`.${ref}`) || database.hostname.split('.').includes(ref);
}
