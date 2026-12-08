import { z } from 'zod';
import { resolveDatabaseUrl } from '../db/database-url.ts';

export type Env = {
  NODE_ENV: 'development' | 'test' | 'production';
  PORT: number;
  DATABASE_URL: string;
  JWT_SECRET: string | undefined;
  QR_TOKEN_SECRET: string | undefined;
  REFRESH_TOKEN_TTL_DAYS: number;
  PROXY_SECRET: string | undefined;
  TRUST_PROXY_HOPS: number;
  BUSINESS_TZ: string;
};

const nodeEnvSchema = z.enum(['development', 'test', 'production']);
const PROXY_SECRET_MIN_LENGTH = 32;
const JWT_SECRET_MIN_BYTES = 32;

const isDigits = (value: string): boolean => /^\d+$/.test(value);

// Devuelven el valor o el problema, nunca el texto recibido: así el mensaje de error no filtra
// secretos ni datos del entorno.
function checkPort(raw: string | undefined): { value: number; problem?: string } {
  if (raw === undefined || raw === '') return { value: 3000 };
  if (!isDigits(raw)) return { value: 0, problem: 'tiene que ser un número entero' };
  const port = Number(raw);
  if (port < 1 || port > 65535) {
    return { value: 0, problem: 'tiene que ser un número entre 1 y 65535' };
  }
  return { value: port };
}

function checkTrustProxyHops(raw: string | undefined): { value: number; problem?: string } {
  if (raw === undefined || raw === '') return { value: 0 };
  if (!isDigits(raw)) return { value: 0, problem: 'tiene que ser un número entero' };
  const hops = Number(raw);
  if (hops < 0 || hops > 10) {
    return { value: 0, problem: 'tiene que ser un número entre 0 y 10' };
  }
  return { value: hops };
}

/**
 * Valida las variables de entorno de la API y devuelve la configuración tipada.
 *
 * @param source - Variables tal como llegan; en uso real, `process.env`.
 * @throws {Error} Un solo error con una línea por variable con problema, sin sus valores.
 */
export function loadEnv(source: Readonly<Record<string, string | undefined>>): Env {
  const problems: string[] = [];

  const nodeEnvRaw = source.NODE_ENV;
  let nodeEnv: Env['NODE_ENV'] = 'development';
  if (nodeEnvRaw !== undefined && nodeEnvRaw !== '') {
    const parsed = nodeEnvSchema.safeParse(nodeEnvRaw);
    if (parsed.success) {
      nodeEnv = parsed.data;
    } else {
      problems.push('- NODE_ENV: tiene que ser development, test o production');
    }
  }

  const port = checkPort(source.PORT);
  if (port.problem) problems.push(`- PORT: ${port.problem}`);

  const hops = checkTrustProxyHops(source.TRUST_PROXY_HOPS);
  if (hops.problem) problems.push(`- TRUST_PROXY_HOPS: ${hops.problem}`);

  // RN-40: la zona del día de negocio. Intl la valida: una zona que no existe lanza RangeError.
  const businessTz = source.BUSINESS_TZ?.trim() || 'America/Argentina/Buenos_Aires';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: businessTz });
  } catch {
    problems.push('- BUSINESS_TZ: tiene que ser una zona horaria IANA válida');
  }

  const refreshTtlRaw = source.REFRESH_TOKEN_TTL_DAYS || '7';
  const refreshTtlDays = Number(refreshTtlRaw);
  const refreshTtlMs = refreshTtlDays * 86_400_000;
  if (
    !isDigits(refreshTtlRaw) ||
    refreshTtlDays < 1 ||
    !Number.isFinite(new Date(Date.now() + refreshTtlMs).getTime())
  ) {
    problems.push('- REFRESH_TOKEN_TTL_DAYS: tiene que ser un número entero positivo válido');
  }

  let databaseUrl = '';
  if (nodeEnv === 'production' && !source.DATABASE_URL?.trim()) {
    problems.push('- DATABASE_URL: falta; en producción es obligatoria');
  } else {
    try {
      databaseUrl = resolveDatabaseUrl(source);
    } catch {
      // Acá el único error posible es un DB_PORT inválido; su mensaje original incluye el
      // valor recibido, así que se reemplaza por uno sin datos.
      problems.push('- DB_PORT: tiene que ser un número entre 1 y 65535');
    }
  }

  const proxySecretRaw = source.PROXY_SECRET;
  let proxySecret: string | undefined;
  if (proxySecretRaw !== undefined && proxySecretRaw !== '') {
    proxySecret = proxySecretRaw;
    if (proxySecret.length < PROXY_SECRET_MIN_LENGTH) {
      problems.push('- PROXY_SECRET: tiene que tener 32 caracteres o más');
    }
  } else if (nodeEnv === 'production') {
    problems.push('- PROXY_SECRET: falta; en producción es obligatoria');
  }

  const jwtSecretRaw = source.JWT_SECRET;
  let jwtSecret: string | undefined;
  if (jwtSecretRaw !== undefined && jwtSecretRaw !== '') {
    jwtSecret = jwtSecretRaw;
    if (new TextEncoder().encode(jwtSecretRaw).byteLength < JWT_SECRET_MIN_BYTES) {
      problems.push('- JWT_SECRET: tiene que tener al menos 32 bytes');
    }
  } else if (nodeEnv === 'production') {
    problems.push('- JWT_SECRET: falta; en producción es obligatoria');
  }

  const qrTokenSecret = source.QR_TOKEN_SECRET?.trim() || undefined;
  if (qrTokenSecret && new TextEncoder().encode(qrTokenSecret).byteLength < JWT_SECRET_MIN_BYTES) {
    problems.push('- QR_TOKEN_SECRET: tiene que tener al menos 32 bytes');
  }
  if (qrTokenSecret && qrTokenSecret === jwtSecret) {
    problems.push('- QR_TOKEN_SECRET: tiene que ser distinta de JWT_SECRET');
  }

  if (problems.length > 0) {
    throw new Error(`Configuración inválida de la API:\n${problems.join('\n')}`);
  }

  return {
    NODE_ENV: nodeEnv,
    PORT: port.value,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    QR_TOKEN_SECRET: qrTokenSecret,
    REFRESH_TOKEN_TTL_DAYS: refreshTtlDays,
    PROXY_SECRET: proxySecret,
    TRUST_PROXY_HOPS: hops.value,
    BUSINESS_TZ: businessTz,
  };
}
