// Registro de proveedores de la prueba técnica (#321). Cada entrada declara cómo se crea el modelo y
// qué se sabe del proveedor; sumar uno con API compatible con OpenAI es una entrada más, sin código
// nuevo ni dependencia (`@ai-sdk/openai-compatible`). La cadena con cambio automático es de #324.
import { createCerebras } from '@ai-sdk/cerebras';
import { createGroq } from '@ai-sdk/groq';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import type { LanguageModel } from 'ai';

export type ProviderEntry = {
  id: string;
  /** Variables de entorno donde se busca la clave, en orden. */
  keyEnv: readonly string[];
  /** Modelo por defecto para la prueba. */
  defaultModel: string;
  /** El proveedor puede usar lo que recibe para entrenar: solo recibe texto anonimizado (#322). */
  trainsOnData: boolean;
  /** Pide tarjeta para activar su plan. */
  needsCard: boolean;
  create(apiKey: string, model: string, baseURL?: string): LanguageModel;
};

export const PROVIDERS: Record<string, ProviderEntry> = {
  groq: {
    id: 'groq',
    keyEnv: ['GROQ_API_KEY', 'LLM_API_KEY'],
    defaultModel: 'openai/gpt-oss-120b',
    trainsOnData: false,
    needsCard: false,
    create: (apiKey, model) => createGroq({ apiKey })(model),
  },
  openrouter: {
    id: 'openrouter',
    keyEnv: ['OPENROUTER_API_KEY'],
    // No hay gpt-oss gratuito (2026-12-20). Candidatos con herramientas: z-ai/glm-5.3:free,
    // nvidia/nemotron-3-ultra-550b-a55b:free, google/gemma-4-31b-it:free (el listado público cambia).
    defaultModel: 'z-ai/glm-5.3:free',
    // Los modelos `:free` de OpenRouter suelen entrenar con los datos: se confirma por modelo.
    trainsOnData: true,
    needsCard: false,
    create: (apiKey, model) => createOpenRouter({ apiKey })(model),
  },
  cerebras: {
    id: 'cerebras',
    keyEnv: ['CEREBRAS_API_KEY'],
    defaultModel: 'gpt-oss-120b',
    trainsOnData: false,
    // Sin plan gratuito permanente: crédito de prueba con tarjeta (2026-12-20). Apagado por defecto.
    needsCard: true,
    create: (apiKey, model) => createCerebras({ apiKey })(model),
  },
  // Cualquier otro con API compatible con OpenAI (Gemini, Mistral, etc.): EVAL_BASE_URL y EVAL_MODEL.
  compatible: {
    id: 'compatible',
    keyEnv: ['EVAL_API_KEY'],
    defaultModel: '',
    trainsOnData: true,
    needsCard: false,
    create: (apiKey, model, baseURL) =>
      createOpenAICompatible({
        name: 'compatible',
        apiKey,
        baseURL: baseURL ?? '',
      })(model),
  },
};

export function resolveProvider(id: string): ProviderEntry {
  const provider = PROVIDERS[id];
  if (!provider) {
    throw new Error(
      `Proveedor desconocido "${id}". Opciones: ${Object.keys(PROVIDERS).join(', ')}`,
    );
  }
  return provider;
}

export function readKey(provider: ProviderEntry): string | undefined {
  for (const name of provider.keyEnv) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return undefined;
}
