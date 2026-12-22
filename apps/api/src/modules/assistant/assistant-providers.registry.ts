import type { LanguageModel } from 'ai';
import type {
  AssistantProviderChainEntry,
  AssistantProviderId,
} from '../../config/assistant-provider-chain.config.ts';

export type CreateProviderModelOptions = {
  groqBaseUrl?: string | undefined;
};

export type AssistantProviderRegistryEntry = {
  id: AssistantProviderId;
  /** Si el proveedor puede entrenar con los datos enviados: solo recibe texto anonimizado (RN-42). */
  trainsOnData: boolean;
  /** Requiere tarjeta para su plan (permanece apagado salvo configuración explícita, ADR 0015). */
  needsCard: boolean;
  createModel(
    apiKey: string,
    model: string,
    options?: CreateProviderModelOptions,
  ): Promise<LanguageModel>;
};

const GOOGLE_OPENAI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai';
const MISTRAL_OPENAI_BASE_URL = 'https://api.mistral.ai/v1';

// Importación dinámica por proveedor para mantener la memoria del proceso bajo el límite de Render (D10).
export const ASSISTANT_PROVIDER_REGISTRY: Readonly<
  Record<AssistantProviderId, AssistantProviderRegistryEntry>
> = {
  groq: {
    id: 'groq',
    trainsOnData: false,
    needsCard: false,
    async createModel(apiKey, model, options) {
      const { createGroq } = await import('@ai-sdk/groq');
      return createGroq({
        apiKey,
        ...(options?.groqBaseUrl ? { baseURL: options.groqBaseUrl } : {}),
      })(model);
    },
  },
  openrouter: {
    id: 'openrouter',
    trainsOnData: true,
    needsCard: false,
    async createModel(apiKey, model) {
      const { createOpenRouter } = await import('@openrouter/ai-sdk-provider');
      return createOpenRouter({ apiKey })(model);
    },
  },
  google: {
    id: 'google',
    trainsOnData: true,
    needsCard: false,
    async createModel(apiKey, model) {
      const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible');
      return createOpenAICompatible({
        name: 'google',
        apiKey,
        baseURL: GOOGLE_OPENAI_BASE_URL,
      })(model);
    },
  },
  mistral: {
    id: 'mistral',
    trainsOnData: true,
    needsCard: false,
    async createModel(apiKey, model) {
      const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible');
      return createOpenAICompatible({
        name: 'mistral',
        apiKey,
        baseURL: MISTRAL_OPENAI_BASE_URL,
      })(model);
    },
  },
  cerebras: {
    id: 'cerebras',
    trainsOnData: false,
    needsCard: true,
    async createModel(apiKey, model) {
      const { createCerebras } = await import('@ai-sdk/cerebras');
      return createCerebras({ apiKey })(model);
    },
  },
};

export function getProviderRegistryEntry(
  provider: AssistantProviderId,
): AssistantProviderRegistryEntry {
  return ASSISTANT_PROVIDER_REGISTRY[provider];
}

export function createProviderLanguageModel(
  entry: Pick<AssistantProviderChainEntry, 'provider' | 'model' | 'apiKey'>,
  options?: CreateProviderModelOptions,
): Promise<LanguageModel> {
  return ASSISTANT_PROVIDER_REGISTRY[entry.provider].createModel(
    entry.apiKey,
    entry.model,
    options,
  );
}
