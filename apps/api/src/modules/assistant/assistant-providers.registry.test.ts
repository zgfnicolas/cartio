import { generateText } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssistantProviderChainEntry } from '../../config/assistant-provider-chain.config.ts';
import {
  ASSISTANT_PROVIDER_REGISTRY,
  createProviderLanguageModel,
  getProviderRegistryEntry,
} from './assistant-providers.registry.ts';

function chatJsonResponse(content = 'hola') {
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-1',
      object: 'chat.completion',
      created: 1,
      model: 'modelo-test',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

describe('registro de proveedores del asistente (RN-42, RN-44)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rn42 declara qué proveedores entrenan con datos y cuáles exigen tarjeta', () => {
    expect(ASSISTANT_PROVIDER_REGISTRY.groq.trainsOnData).toBe(false);
    expect(ASSISTANT_PROVIDER_REGISTRY.groq.needsCard).toBe(false);

    expect(ASSISTANT_PROVIDER_REGISTRY.openrouter.trainsOnData).toBe(true);
    expect(ASSISTANT_PROVIDER_REGISTRY.openrouter.needsCard).toBe(false);

    expect(ASSISTANT_PROVIDER_REGISTRY.google.trainsOnData).toBe(true);
    expect(ASSISTANT_PROVIDER_REGISTRY.google.needsCard).toBe(false);

    expect(ASSISTANT_PROVIDER_REGISTRY.mistral.trainsOnData).toBe(true);
    expect(ASSISTANT_PROVIDER_REGISTRY.mistral.needsCard).toBe(false);

    expect(ASSISTANT_PROVIDER_REGISTRY.cerebras.trainsOnData).toBe(false);
    expect(getProviderRegistryEntry('cerebras').needsCard).toBe(true);
  });

  it('rn44 crea modelos AI SDK apuntando al endpoint correcto con su Bearer', async () => {
    const scenarios: Array<{
      entry: AssistantProviderChainEntry;
      expectedUrl: string;
      expectedAuth: string;
      groqBaseUrl?: string;
    }> = [
      {
        entry: {
          key: 'groq:openai/gpt-oss-120b',
          provider: 'groq',
          model: 'openai/gpt-oss-120b',
          apiKey: 'gsk_local',
          dailyTokenLimit: 100_000,
          capabilities: { tools: true, jsonMode: true },
        },
        groqBaseUrl: 'https://groq-proxy.example.test/v1',
        expectedUrl: 'https://groq-proxy.example.test/v1/chat/completions',
        expectedAuth: 'Bearer gsk_local',
      },
      {
        entry: {
          key: 'google:gemini-2.5-flash',
          provider: 'google',
          model: 'gemini-2.5-flash',
          apiKey: 'goog_key',
          dailyTokenLimit: 100_000,
          capabilities: { tools: true, jsonMode: true },
        },
        expectedUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        expectedAuth: 'Bearer goog_key',
      },
      {
        entry: {
          key: 'mistral:mistral-small-latest',
          provider: 'mistral',
          model: 'mistral-small-latest',
          apiKey: 'mis_key',
          dailyTokenLimit: 100_000,
          capabilities: { tools: true, jsonMode: true },
        },
        expectedUrl: 'https://api.mistral.ai/v1/chat/completions',
        expectedAuth: 'Bearer mis_key',
      },
    ];

    for (const scenario of scenarios) {
      const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(chatJsonResponse()));
      vi.stubGlobal('fetch', fetchMock);

      const model = await createProviderLanguageModel(
        scenario.entry,
        scenario.groqBaseUrl ? { groqBaseUrl: scenario.groqBaseUrl } : undefined,
      );
      await generateText({
        model,
        prompt: 'hola',
        maxRetries: 0,
        maxOutputTokens: 20,
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0]!;
      expect(typeof url === 'string' ? url : '').toBe(scenario.expectedUrl);
      const headers = new Headers(init?.headers);
      expect(headers.get('authorization')).toBe(scenario.expectedAuth);
      const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
        model: string;
      };
      expect(body.model).toBe(scenario.entry.model);
    }
  });
});
