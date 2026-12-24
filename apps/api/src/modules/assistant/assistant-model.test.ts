import { generateText } from 'ai';
import { createAssistantLoopService } from './assistant-loop.service.ts';
import { DEFAULT_AGENT_VOCABULARY } from './assistant-query-understanding.prompt.ts';
import { createAssistantTools } from './assistant-tools.ts';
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

  it('el bucle le manda a Groq una sola herramienta por vez, JSON y esfuerzo bajo solo en el plan y la respuesta', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const plan = JSON.stringify({ intent: 'dish', query: 'café' });
    const answer = JSON.stringify({
      answerable: false,
      message: 'No encontré eso en Cartio',
      recommendations: [],
    });
    const replies = [plan, '', answer];
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: unknown, init?: RequestInit) => {
        bodies.push(
          JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>,
        );
        return Promise.resolve(groqResponse(replies.shift() ?? ''));
      }),
    );
    const models = createAssistantModels(env);
    const tools = createAssistantTools({
      searchDishes: () => Promise.resolve({ results: [] }),
      searchMerchants: () => Promise.resolve({ results: [] }),
      searchReviewInsights: () => Promise.resolve({ results: [] }),
      getMerchantDetails: () => Promise.resolve(null),
      getMenu: () => Promise.resolve(null),
      compareMerchants: () => Promise.resolve({ merchants: [], truncated: false }),
      findRewards: () => Promise.resolve({ results: [] }),
      resolvePlace: () => Promise.resolve({ matches: [] }),
      listMyMerchantIds: () => Promise.resolve([]),
      listMyFavorites: () => Promise.resolve({ results: [] }),
      listMyStamps: () => Promise.resolve({ results: [] }),
      listVocabulary: () =>
        Promise.resolve({ vocabulary: DEFAULT_AGENT_VOCABULARY, truncated: false }),
    });
    await createAssistantLoopService({ models, tools }).run({ question: 'Busco café' });

    // Plan, ronda de refinamiento (sin resultados) y respuesta final.
    expect(bodies.map((body) => [body['response_format'], body['reasoning_effort']])).toEqual([
      [{ type: 'json_object' }, 'low'],
      [undefined, undefined],
      [{ type: 'json_object' }, 'low'],
    ]);
    expect(bodies[0]).toMatchObject({ temperature: 0, max_tokens: 500 });
    expect(bodies[1]).toMatchObject({
      parallel_tool_calls: false,
      tool_choice: 'auto',
      max_tokens: 400,
    });
    expect(bodies[2]).toMatchObject({ max_tokens: 800 });
    expect(bodies[2]).not.toHaveProperty('tools');
  });
});
