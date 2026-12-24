import { createGroq } from '@ai-sdk/groq';
import type { Env } from '../../config/env.ts';

type GroqProvider = ReturnType<typeof createGroq>;
export type AssistantModel = ReturnType<GroqProvider>;

export type AssistantModels = {
  primary: AssistantModel;
  /** Modelo de respaldo ante un fallo transitorio (se usa una sola vez por consulta). */
  fallback: AssistantModel;
};

/**
 * Modelos de lenguaje del asistente (#323). Hoy el único proveedor es Groq (ADR 0015); la cadena de
 * proveedores y su carga dinámica llegan con #324. Sin `LLM_API_KEY` no hay modelos y el bucle
 * responde "no disponible".
 */
export function createAssistantModels(
  env: Pick<Env, 'LLM_API_KEY' | 'LLM_BASE_URL' | 'LLM_MODEL' | 'LLM_FALLBACK_MODEL'>,
): AssistantModels | null {
  if (!env.LLM_API_KEY) return null;
  const provider = createGroq({ apiKey: env.LLM_API_KEY, baseURL: env.LLM_BASE_URL });
  return { primary: provider(env.LLM_MODEL), fallback: provider(env.LLM_FALLBACK_MODEL) };
}
