import { generateText } from 'ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAssistantModels } from './assistant-model.ts';

const env = {
  LLM_API_KEY: 'gsk_test',
  LLM_BASE_URL: 'https://api.groq.com/openai/v1',
  LLM_MODEL: 'openai/gpt-oss-120b',
  LLM_FALLBACK_MODEL: 'openai/gpt-oss-20b',
};

function groqResponse(content: string) {
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-1',
      object: 'chat.completion',
      created: 1,
      model: 'openai/gpt-oss-120b',
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 4, completion_tokens: 2, total_tokens: 6 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

describe('createAssistantModels', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('no crea modelos sin LLM_API_KEY: el asistente queda no disponible', () => {
    expect(createAssistantModels({ ...env, LLM_API_KEY: undefined })).toBeNull();
    expect(createAssistantModels({ ...env, LLM_API_KEY: '' })).toBeNull();
  });

  it('crea el modelo principal y el de respaldo con los ids configurados', () => {
    const models = createAssistantModels(env);
    expect(models?.primary.modelId).toBe('openai/gpt-oss-120b');
    expect(models?.fallback.modelId).toBe('openai/gpt-oss-20b');
  });

  it('pega contra LLM_BASE_URL con la clave en Authorization y sin reintentos', async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(groqResponse('hola')));
    vi.stubGlobal('fetch', fetchMock);
    const models = createAssistantModels(env);
    const result = await generateText({
      model: models!.primary,
      prompt: 'hola',
      maxRetries: 0,
      maxOutputTokens: 50,
      temperature: 0,
      providerOptions: { groq: { reasoningEffort: 'low' } },
    });
    expect(result.text).toBe('hola');
    expect(result.usage.inputTokens).toBe(4);
    expect(result.usage.outputTokens).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(typeof url === 'string' ? url : '').toBe(
      'https://api.groq.com/openai/v1/chat/completions',
    );
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer gsk_test');
    const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      model: 'openai/gpt-oss-120b',
      reasoning_effort: 'low',
      temperature: 0,
    });
  });

  it('un 503 no se reintenta dentro del SDK (el respaldo lo decide el bucle)', async () => {
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response('{"error":{"message":"caído","type":"server_error"}}', { status: 503 }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const models = createAssistantModels(env);
    await expect(
      generateText({ model: models!.primary, prompt: 'hola', maxRetries: 0 }),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
