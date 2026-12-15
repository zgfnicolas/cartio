import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssistantCompletionRequest } from './assistant-loop.service.ts';
import { createGroqCompletionClient } from './assistant-groq.client.ts';

afterEach(() => vi.unstubAllGlobals());

function successResponse() {
  return new Response(
    JSON.stringify({
      id: 'chatcmpl-test',
      object: 'chat.completion',
      created: 1,
      model: 'openai/gpt-oss-120b',
      choices: [
        {
          index: 0,
          finish_reason: 'tool_calls',
          message: {
            role: 'assistant',
            content: null,
            tool_calls: [
              {
                id: 'call-1',
                type: 'function',
                function: { name: 'search_merchants', arguments: '{"near":true}' },
              },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

const request: AssistantCompletionRequest = {
  model: 'openai/gpt-oss-120b',
  messages: [{ role: 'user', content: 'Busco algo cerca' }],
  maxCompletionTokens: 300,
  tools: [
    {
      type: 'function',
      function: {
        name: 'search_merchants',
        description: 'Busca comercios.',
        parameters: {
          type: 'object',
          properties: { near: { type: 'boolean' } },
          additionalProperties: false,
        },
      },
    },
  ],
  toolChoice: 'auto',
  parallelToolCalls: false,
  reasoningEffort: 'low',
};

describe('createGroqCompletionClient', () => {
  it('adapta tool calling y tokens al protocolo OpenAI compatible de Groq', async () => {
    let capturedRequest: Request | undefined;
    const fetchMock = vi.fn((input: string | URL | Request, init?: RequestInit) => {
      capturedRequest = input instanceof Request ? input.clone() : new Request(input, init);
      return Promise.resolve(successResponse());
    });
    vi.stubGlobal('fetch', fetchMock);
    const client = createGroqCompletionClient({
      LLM_API_KEY: 'fake-test-token',
      LLM_BASE_URL: 'https://api.groq.com/openai/v1',
    });

    const result = await client?.createChatCompletion(request, {
      signal: new AbortController().signal,
      timeout: 4_000,
      maxRetries: 0,
    });
    const body: unknown = await capturedRequest?.json();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(capturedRequest?.url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(capturedRequest?.headers.get('authorization')).toBe('Bearer fake-test-token');
    expect(body).toMatchObject({
      model: 'openai/gpt-oss-120b',
      max_completion_tokens: 300,
      tool_choice: 'auto',
      parallel_tool_calls: false,
      reasoning_effort: 'low',
    });
    expect(JSON.stringify(body)).not.toContain('"max_tokens"');
    expect(result).toMatchObject({
      message: {
        content: null,
        toolCalls: [
          {
            id: 'call-1',
            name: 'search_merchants',
            arguments: '{"near":true}',
          },
        ],
      },
      usage: { promptTokens: 10, completionTokens: 8 },
    });
  });

  it('no reintenta en el SDK un error 503 del proveedor', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: { message: 'indisponible' } }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createGroqCompletionClient({
      LLM_API_KEY: 'fake-test-token',
      LLM_BASE_URL: 'https://api.groq.com/openai/v1',
    });

    await expect(
      client?.createChatCompletion(
        { model: request.model, messages: request.messages, maxCompletionTokens: 100 },
        { signal: new AbortController().signal, timeout: 1_000, maxRetries: 0 },
      ),
    ).rejects.toMatchObject({ reason: 'transient', cause: { status: 503 } });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('rnf08 trata un 400 tool_use_failed o json_validate_failed como transitorio y cualquier otro 400 como no disponible', async () => {
    // #256: Groq rechaza con 400 tool_use_failed una llamada a herramienta mal generada por el
    // modelo, y json_validate_failed una respuesta JSON cortada o inválida (#260); otra generación
    // (o el modelo de respaldo) puede salir bien.
    const respond = (error: Record<string, string>) =>
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error }), {
            status: 400,
            headers: { 'content-type': 'application/json' },
          }),
        ),
      );
    // El SDK toma el fetch global al construirse: un cliente nuevo por cada respuesta simulada.
    const call = () =>
      createGroqCompletionClient({
        LLM_API_KEY: 'fake-test-token',
        LLM_BASE_URL: 'https://api.groq.com/openai/v1',
      })?.createChatCompletion(
        { model: request.model, messages: request.messages, maxCompletionTokens: 100 },
        { signal: new AbortController().signal, timeout: 1_000, maxRetries: 0 },
      );

    vi.stubGlobal(
      'fetch',
      respond({
        message: 'Tool choice is none, but model called a tool',
        type: 'invalid_request_error',
        code: 'tool_use_failed',
      }),
    );
    await expect(call()).rejects.toMatchObject({ reason: 'transient', cause: { status: 400 } });

    vi.stubGlobal(
      'fetch',
      respond({
        message: 'Failed to validate JSON',
        type: 'invalid_request_error',
        code: 'json_validate_failed',
      }),
    );
    await expect(call()).rejects.toMatchObject({ reason: 'transient', cause: { status: 400 } });

    vi.stubGlobal(
      'fetch',
      respond({ message: 'invalid model', type: 'invalid_request_error', code: 'model_not_found' }),
    );
    await expect(call()).rejects.toMatchObject({ reason: 'unavailable', cause: { status: 400 } });
  });

  it('traduce un 429 del proveedor y conserva Retry-After sin reintentar', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: { message: 'saturado' } }), {
          status: 429,
          headers: { 'content-type': 'application/json', 'retry-after': '45' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const client = createGroqCompletionClient({
      LLM_API_KEY: 'fake-test-token',
      LLM_BASE_URL: 'https://api.groq.com/openai/v1',
    });

    await expect(
      client?.createChatCompletion(
        { model: request.model, messages: request.messages, maxCompletionTokens: 100 },
        { signal: new AbortController().signal, timeout: 1_000, maxRetries: 0 },
      ),
    ).rejects.toMatchObject({ reason: 'rate_limited', retryAfterSeconds: 45 });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('no construye un cliente si en desarrollo falta la clave', () => {
    expect(
      createGroqCompletionClient({
        LLM_API_KEY: undefined,
        LLM_BASE_URL: 'https://api.groq.com/openai/v1',
      }),
    ).toBeNull();
  });
});
