import { z } from 'zod';
import { resolveDatabaseUrl } from '../db/database-url.ts';
import { ASSISTANT_DAILY_TOKEN_LIMIT } from '../modules/assistant/assistant-quota.rules.ts';
import {
  resolveAssistantProviderChain,
  type AssistantProviderChainEntry,
} from './assistant-provider-chain.config.ts';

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
  LLM_BASE_URL: string;
  LLM_API_KEY: string | undefined;
  LLM_MODEL: string;
  LLM_FALLBACK_MODEL: string;
  EMBEDDINGS_PRELOAD: boolean;
  ASSISTANT_DAILY_TOKEN_LIMIT: number;
  ASSISTANT_PROVIDER_CHAIN: readonly AssistantProviderChainEntry[];
  DEMO_MODE: boolean;
  ADMIN_CONTACT_EMAIL: string | undefined;
};

const nodeEnvSchema = z.enum(['development', 'test', 'production']);
const PROXY_SECRET_MIN_LENGTH = 32;
const JWT_SECRET_MIN_BYTES = 32;
const DEFAULT_LLM_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_LLM_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_LLM_FALLBACK_MODEL = 'openai/gpt-oss-20b';
const LLM_MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$/;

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

function checkLlmBaseUrl(raw: string | undefined): { value: string; problem?: string } {
  const value = raw?.trim() || DEFAULT_LLM_BASE_URL;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.hostname === '' ||
      url.username !== '' ||
      url.password !== '' ||
      url.search !== '' ||
      url.hash !== ''
    ) {
      return { value: DEFAULT_LLM_BASE_URL, problem: 'tiene que ser una URL HTTPS válida' };
    }
    return { value: url.toString().replace(/\/$/, '') };
  } catch {
    return { value: DEFAULT_LLM_BASE_URL, problem: 'tiene que ser una URL HTTPS válida' };
  }
}

// Precarga del modelo de embeddings y reconciliación de pendientes al arrancar (#266).
function checkEmbeddingsPreload(raw: string | undefined): { value: boolean; problem?: string } {
  const value = raw?.trim().toLowerCase();
  if (value === undefined || value === '' || value === 'true') return { value: true };
  if (value === 'false') return { value: false };
  return { value: true, problem: 'tiene que ser true o false' };
}

// Acceso rápido de demo en un clic (#290): apagado por defecto para no exponer sesiones sin clave.
function checkDemoMode(raw: string | undefined): { value: boolean; problem?: string } {
  const value = raw?.trim().toLowerCase();
  if (value === undefined || value === '' || value === 'false') return { value: false };
  if (value === 'true') return { value: true };
  return { value: false, problem: 'tiene que ser true o false' };
}

// Destinatario de solicitudes de nuevos comercios (#291). Opcional para arrancar; sin ella el
// formulario de /sumar-comercio responde 503.
function checkAdminContactEmail(raw: string | undefined): {
  value: string | undefined;
  problem?: string;
} {
  if (raw === undefined || raw.trim() === '') return { value: undefined };
  const parsed = z.string().trim().toLowerCase().pipe(z.email()).safeParse(raw);
  if (!parsed.success) return { value: undefined, problem: 'tiene que ser un email válido' };
  return { value: parsed.data };
}

// Tope diario de tokens del servidor para el asistente (RN-31, #278): cerca del límite gratuito de Groq.
const DEFAULT_ASSISTANT_DAILY_TOKEN_LIMIT = ASSISTANT_DAILY_TOKEN_LIMIT;

function checkAssistantDailyTokenLimit(raw: string | undefined): {
  value: number;
  problem?: string;
} {
  const text = raw?.trim();
  if (text === undefined || text === '') return { value: DEFAULT_ASSISTANT_DAILY_TOKEN_LIMIT };
  if (!isDigits(text)) {
    return {
      value: DEFAULT_ASSISTANT_DAILY_TOKEN_LIMIT,
      problem: 'tiene que ser un número entero',
    };
  }
  const limit = Number(text);
  if (limit < 10_000 || limit > 100_000_000) {
    return {
      value: DEFAULT_ASSISTANT_DAILY_TOKEN_LIMIT,
      problem: 'tiene que ser un número entre 10000 y 100000000',
    };
  }
  return { value: limit };
}

function checkLlmModel(
  raw: string | undefined,
  fallback: string,
): { value: string; problem?: string } {
  const value = raw?.trim() || fallback;
  if (!LLM_MODEL_PATTERN.test(value)) {
    return { value: fallback, problem: 'tiene que ser un identificador de modelo válido' };
  }
  return { value };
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

  const llmBaseUrl = checkLlmBaseUrl(source.LLM_BASE_URL);
  if (llmBaseUrl.problem) problems.push(`- LLM_BASE_URL: ${llmBaseUrl.problem}`);

  const llmApiKeyRaw = source.LLM_API_KEY?.trim();
  const llmApiKey =
    llmApiKeyRaw && llmApiKeyRaw.length <= 512 && !/\s/.test(llmApiKeyRaw)
      ? llmApiKeyRaw
      : undefined;
  if (llmApiKeyRaw && llmApiKey === undefined) {
    problems.push('- LLM_API_KEY: tiene que ser una clave no vacía y de hasta 512 caracteres');
  }

  const llmModel = checkLlmModel(source.LLM_MODEL, DEFAULT_LLM_MODEL);
  if (llmModel.problem) problems.push(`- LLM_MODEL: ${llmModel.problem}`);

  const llmFallbackModel = checkLlmModel(source.LLM_FALLBACK_MODEL, DEFAULT_LLM_FALLBACK_MODEL);
  if (llmFallbackModel.problem) {
    problems.push(`- LLM_FALLBACK_MODEL: ${llmFallbackModel.problem}`);
  }
  if (llmModel.value === llmFallbackModel.value) {
    problems.push('- LLM_FALLBACK_MODEL: tiene que ser distinto de LLM_MODEL');
  }

  const embeddingsPreload = checkEmbeddingsPreload(source.EMBEDDINGS_PRELOAD);
  if (embeddingsPreload.problem)
    problems.push(`- EMBEDDINGS_PRELOAD: ${embeddingsPreload.problem}`);

  const assistantTokenLimit = checkAssistantDailyTokenLimit(source.ASSISTANT_DAILY_TOKEN_LIMIT);
  if (assistantTokenLimit.problem) {
    problems.push(`- ASSISTANT_DAILY_TOKEN_LIMIT: ${assistantTokenLimit.problem}`);
  }

  const providerChain = resolveAssistantProviderChain(source, {
    defaultDailyTokenLimit: assistantTokenLimit.value,
    llmModel: llmModel.value,
    llmFallbackModel: llmFallbackModel.value,
    llmApiKey,
    nodeEnv,
  });
  problems.push(...providerChain.problems);

  const demoMode = checkDemoMode(source.DEMO_MODE);
  if (demoMode.problem) {
    problems.push(`- DEMO_MODE: ${demoMode.problem}`);
  }

  const adminContactEmail = checkAdminContactEmail(source.ADMIN_CONTACT_EMAIL);
  if (adminContactEmail.problem) {
    problems.push(`- ADMIN_CONTACT_EMAIL: ${adminContactEmail.problem}`);
  }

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
    LLM_BASE_URL: llmBaseUrl.value,
    LLM_API_KEY: llmApiKey,
    LLM_MODEL: llmModel.value,
    LLM_FALLBACK_MODEL: llmFallbackModel.value,
    EMBEDDINGS_PRELOAD: embeddingsPreload.value,
    ASSISTANT_DAILY_TOKEN_LIMIT: assistantTokenLimit.value,
    ASSISTANT_PROVIDER_CHAIN: providerChain.entries,
    DEMO_MODE: demoMode.value,
    ADMIN_CONTACT_EMAIL: adminContactEmail.value,
  };
}
