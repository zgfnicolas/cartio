import { z } from 'zod';

export const ASSISTANT_PROVIDER_IDS = [
  'groq',
  'openrouter',
  'google',
  'mistral',
  'cerebras',
] as const;

export type AssistantProviderId = (typeof ASSISTANT_PROVIDER_IDS)[number];

export const assistantProviderIdSchema = z.enum(ASSISTANT_PROVIDER_IDS);

export type AssistantProviderCapabilities = {
  tools: boolean;
  jsonMode: boolean;
};

export type AssistantProviderChainEntry = {
  key: string;
  provider: AssistantProviderId;
  model: string;
  apiKey: string;
  dailyTokenLimit: number;
  capabilities: AssistantProviderCapabilities;
};

type ProviderEnvSpec = {
  keyEnvs: readonly string[];
  dailyTokenLimitEnv: string;
  defaultCapabilities: AssistantProviderCapabilities;
  needsCard?: boolean;
};

const PROVIDER_SPECS: Record<AssistantProviderId, ProviderEnvSpec> = {
  groq: {
    keyEnvs: ['GROQ_API_KEY', 'LLM_API_KEY'],
    dailyTokenLimitEnv: 'GROQ_DAILY_TOKEN_LIMIT',
    defaultCapabilities: { tools: true, jsonMode: true },
  },
  openrouter: {
    keyEnvs: ['OPENROUTER_API_KEY'],
    dailyTokenLimitEnv: 'OPENROUTER_DAILY_TOKEN_LIMIT',
    // ADR 0015: los modelos `:free` de OpenRouter fallan con Output.object y usan prompt JSON + Zod.
    defaultCapabilities: { tools: true, jsonMode: false },
  },
  google: {
    keyEnvs: ['GOOGLE_API_KEY'],
    dailyTokenLimitEnv: 'GOOGLE_DAILY_TOKEN_LIMIT',
    defaultCapabilities: { tools: true, jsonMode: true },
  },
  mistral: {
    keyEnvs: ['MISTRAL_API_KEY'],
    dailyTokenLimitEnv: 'MISTRAL_DAILY_TOKEN_LIMIT',
    defaultCapabilities: { tools: true, jsonMode: true },
  },
  cerebras: {
    keyEnvs: ['CEREBRAS_API_KEY'],
    dailyTokenLimitEnv: 'CEREBRAS_DAILY_TOKEN_LIMIT',
    defaultCapabilities: { tools: true, jsonMode: true },
    needsCard: true,
  },
};

const modelIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/);
const apiKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .refine((value) => !/\s/.test(value));
const dailyTokenLimitSchema = z
  .string()
  .trim()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().min(10_000).max(100_000_000));

type ChainCandidate = {
  key: string;
  provider: AssistantProviderId;
  model: string;
  capabilities: AssistantProviderCapabilities;
};

function parseChainCandidates(
  rawChain: string | undefined,
  { llmModel, llmFallbackModel }: { llmModel: string; llmFallbackModel: string },
): { candidates: ChainCandidate[]; explicit: boolean; problem?: string } {
  const trimmed = rawChain?.trim();
  if (trimmed === undefined || trimmed === '') {
    const defaults: ChainCandidate[] = [
      {
        key: `groq:${llmModel}`,
        provider: 'groq',
        model: llmModel,
        capabilities: { ...PROVIDER_SPECS.groq.defaultCapabilities },
      },
    ];
    if (llmFallbackModel !== llmModel) {
      defaults.push({
        key: `groq:${llmFallbackModel}`,
        provider: 'groq',
        model: llmFallbackModel,
        capabilities: { ...PROVIDER_SPECS.groq.defaultCapabilities },
      });
    }
    return { candidates: defaults, explicit: false };
  }

  const seen = new Set<string>();
  const candidates: ChainCandidate[] = [];

  for (const part of trimmed.split(',')) {
    const item = part.trim();
    const colon = item.indexOf(':');
    if (colon <= 0 || colon === item.length - 1) {
      return {
        candidates: [],
        explicit: true,
        problem: '- ASSISTANT_PROVIDER_CHAIN: cada entrada debe tener el formato proveedor:modelo',
      };
    }

    const rawProvider = item.slice(0, colon);
    const rawModel = item.slice(colon + 1);
    const parsedProvider = assistantProviderIdSchema.safeParse(rawProvider);
    if (!parsedProvider.success) {
      return {
        candidates: [],
        explicit: true,
        problem: `- ASSISTANT_PROVIDER_CHAIN: el proveedor debe ser uno de ${ASSISTANT_PROVIDER_IDS.join(', ')}`,
      };
    }

    const parsedModel = modelIdSchema.safeParse(rawModel);
    if (!parsedModel.success) {
      return {
        candidates: [],
        explicit: true,
        problem: '- ASSISTANT_PROVIDER_CHAIN: cada modelo debe ser un identificador válido',
      };
    }

    const provider = parsedProvider.data;
    if (PROVIDER_SPECS[provider].needsCard) {
      return {
        candidates: [],
        explicit: true,
        problem: `- ASSISTANT_PROVIDER_CHAIN: el proveedor ${provider} requiere tarjeta y permanece apagado por política de servicios gratuitos`,
      };
    }
    const model = parsedModel.data;
    const key = `${provider}:${model}`;
    if (seen.has(key)) {
      return {
        candidates: [],
        explicit: true,
        problem:
          '- ASSISTANT_PROVIDER_CHAIN: no puede repetir la misma combinación proveedor:modelo',
      };
    }
    seen.add(key);

    candidates.push({
      key,
      provider,
      model,
      capabilities: { ...PROVIDER_SPECS[provider].defaultCapabilities },
    });
  }

  return { candidates, explicit: true };
}

function readProviderKeys(
  source: Readonly<Record<string, string | undefined>>,
  problems: string[],
): Map<AssistantProviderId, string> {
  const keys = new Map<AssistantProviderId, string>();

  for (const provider of ASSISTANT_PROVIDER_IDS) {
    const { keyEnvs } = PROVIDER_SPECS[provider];
    let resolvedKey: string | undefined;

    for (const envName of keyEnvs) {
      const raw = source[envName]?.trim();
      if (!raw) continue;
      const parsed = apiKeySchema.safeParse(raw);
      if (!parsed.success) {
        if (envName !== 'LLM_API_KEY') {
          problems.push(`- ${envName}: tiene que ser una clave no vacía y de hasta 512 caracteres`);
        }
        continue;
      }
      resolvedKey ??= parsed.data;
    }

    if (resolvedKey !== undefined) {
      keys.set(provider, resolvedKey);
    }
  }

  return keys;
}

function readDailyTokenLimits(
  source: Readonly<Record<string, string | undefined>>,
  defaultDailyTokenLimit: number,
  problems: string[],
): Map<AssistantProviderId, number> {
  const limits = new Map<AssistantProviderId, number>();

  for (const provider of ASSISTANT_PROVIDER_IDS) {
    const { dailyTokenLimitEnv } = PROVIDER_SPECS[provider];
    const raw = source[dailyTokenLimitEnv]?.trim();
    if (raw === undefined || raw === '') {
      limits.set(provider, defaultDailyTokenLimit);
      continue;
    }

    const parsed = dailyTokenLimitSchema.safeParse(raw);
    if (!parsed.success) {
      problems.push(
        `- ${dailyTokenLimitEnv}: tiene que ser un número entero entre 10000 y 100000000`,
      );
      limits.set(provider, defaultDailyTokenLimit);
      continue;
    }
    limits.set(provider, parsed.data);
  }

  return limits;
}

export type ResolveAssistantProviderChainOptions = {
  defaultDailyTokenLimit: number;
  llmModel: string;
  llmFallbackModel: string;
  llmApiKey: string | undefined;
  nodeEnv: 'development' | 'test' | 'production';
};

/**
 * Valida la cadena de proveedores de IA (`ASSISTANT_PROVIDER_CHAIN`), las claves y los topes
 * diarios por proveedor; omite entradas sin clave y exige al menos una usable en producción.
 */
export function resolveAssistantProviderChain(
  source: Readonly<Record<string, string | undefined>>,
  options: ResolveAssistantProviderChainOptions,
): { entries: readonly AssistantProviderChainEntry[]; problems: string[] } {
  const problems: string[] = [];
  const parsedChain = parseChainCandidates(source.ASSISTANT_PROVIDER_CHAIN, options);
  if (parsedChain.problem) problems.push(parsedChain.problem);

  const keys = readProviderKeys(source, problems);
  if (!keys.has('groq') && options.llmApiKey !== undefined) {
    keys.set('groq', options.llmApiKey);
  }
  const limits = readDailyTokenLimits(source, options.defaultDailyTokenLimit, problems);

  const entries: AssistantProviderChainEntry[] = [];
  for (const candidate of parsedChain.candidates) {
    const apiKey = keys.get(candidate.provider);
    if (apiKey === undefined) continue;
    entries.push({
      ...candidate,
      apiKey,
      dailyTokenLimit: limits.get(candidate.provider) ?? options.defaultDailyTokenLimit,
    });
  }

  if (options.nodeEnv === 'production' && entries.length === 0 && !parsedChain.problem) {
    if (parsedChain.explicit) {
      problems.push(
        '- ASSISTANT_PROVIDER_CHAIN: ninguno de los proveedores configurados tiene clave',
      );
    } else if (!source.LLM_API_KEY?.trim() && !source.GROQ_API_KEY?.trim()) {
      problems.push('- LLM_API_KEY: falta; en producción es obligatoria');
    }
  }

  return { entries, problems };
}
