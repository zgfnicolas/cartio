import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAssistantDeadline } from './assistant-loop.deadline.ts';
import { AssistantLoopError, AssistantProviderError } from './assistant-loop.errors.ts';
import { createChainLoopModel, createLoopModel } from './assistant-loop.middleware.ts';
import { createAssistantProviderChainService } from './assistant-provider-chain.service.ts';

const usage = {
  inputTokens: { total: 3, noCache: 3, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 2, text: 2, reasoning: undefined },
};

function reply(text: string) {
  return {
    content: [{ type: 'text' as const, text }],
    finishReason: { unified: 'stop' as const, raw: 'stop' },
    usage,
    warnings: [],
  };
}

function apiError(statusCode: number, headers?: Record<string, string>) {
  return new APICallError({
    message: 'falló',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    requestBodyValues: {},
    statusCode,
    ...(headers ? { responseHeaders: headers } : {}),
  });
}

const prompt = [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'hola' }] }];

function setup(
  options: {
    primary?: MockLanguageModelV4['doGenerate'] | ReturnType<typeof reply>;
    fallback?: MockLanguageModelV4['doGenerate'] | ReturnType<typeof reply>;
    deadlineMs?: number;
    now?: () => number;
    providerTimeoutMs?: number;
  } = {},
) {
  const primary = new MockLanguageModelV4({
    modelId: 'primary',
    doGenerate: options.primary ?? reply('principal'),
  });
  const fallback = new MockLanguageModelV4({
    modelId: 'fallback',
    doGenerate: options.fallback ?? reply('respaldo'),
  });
  const deadline = createAssistantDeadline(
    undefined,
    options.now ?? (() => Date.now()),
    options.deadlineMs ?? 20_000,
  );
  const model = createLoopModel({
    models: { primary, fallback },
    deadline,
    ...(options.providerTimeoutMs === undefined
      ? {}
      : { providerTimeoutMs: options.providerTimeoutMs }),
  });
  return { model, primary, fallback, deadline };
}

const text = (result: Awaited<ReturnType<MockLanguageModelV4['doGenerate']>>) =>
  result.content[0]?.type === 'text' ? result.content[0].text : undefined;

describe('createLoopModel', () => {
  afterEach(() => vi.useRealTimers());

  it('usa el modelo principal cuando responde bien', async () => {
    const { model, primary, fallback, deadline } = setup();
    expect(text(await model.doGenerate({ prompt }))).toBe('principal');
    expect(primary.doGenerateCalls).toHaveLength(1);
    expect(fallback.doGenerateCalls).toHaveLength(0);
    deadline.dispose();
  });

  it('ante un fallo transitorio reintenta una vez con el respaldo y el resto de la consulta se queda ahí', async () => {
    const { model, primary, fallback, deadline } = setup({
      primary: () => Promise.reject(apiError(503)),
    });
    expect(text(await model.doGenerate({ prompt }))).toBe('respaldo');
    expect(text(await model.doGenerate({ prompt }))).toBe('respaldo');
    expect(primary.doGenerateCalls).toHaveLength(1);
    expect(fallback.doGenerateCalls).toHaveLength(2);
    deadline.dispose();
  });

  it('rn31 un 429 no cambia de modelo ni se reintenta, y conserva el Retry-After', async () => {
    const { model, fallback, deadline } = setup({
      primary: () => Promise.reject(apiError(429, { 'retry-after': '6' })),
    });
    await expect(model.doGenerate({ prompt })).rejects.toMatchObject({
      reason: 'rate_limited',
      retryAfterSeconds: 6,
    });
    expect(fallback.doGenerateCalls).toHaveLength(0);
    deadline.dispose();
  });

  it('un error que no es transitorio no usa el respaldo', async () => {
    const { model, fallback, deadline } = setup({ primary: () => Promise.reject(apiError(401)) });
    await expect(model.doGenerate({ prompt })).rejects.toMatchObject({ reason: 'unavailable' });
    expect(fallback.doGenerateCalls).toHaveLength(0);
    deadline.dispose();
  });

  it('con 500 ms o menos de plazo no se intenta el respaldo', async () => {
    let now = 0;
    const { model, fallback, deadline } = setup({
      deadlineMs: 20_000,
      now: () => now,
      primary: () => {
        now = 19_600;
        return Promise.reject(apiError(503));
      },
    });
    await expect(model.doGenerate({ prompt })).rejects.toMatchObject({ reason: 'transient' });
    expect(fallback.doGenerateCalls).toHaveLength(0);
    deadline.dispose();
  });

  it('si el respaldo también falla, el error es el del respaldo y no se vuelve a intentar', async () => {
    const { model, primary, fallback, deadline } = setup({
      primary: () => Promise.reject(apiError(503)),
      fallback: () => Promise.reject(apiError(429, { 'retry-after': '2' })),
    });
    await expect(model.doGenerate({ prompt })).rejects.toMatchObject({
      reason: 'rate_limited',
      retryAfterSeconds: 2,
    });
    expect(primary.doGenerateCalls).toHaveLength(1);
    expect(fallback.doGenerateCalls).toHaveLength(1);
    deadline.dispose();
  });

  it('el tope por llamada al proveedor es un fallo transitorio y pasa al respaldo', async () => {
    const { model, fallback, deadline } = setup({
      providerTimeoutMs: 30,
      primary: (options) =>
        new Promise((_resolve, reject) => {
          options.abortSignal?.addEventListener('abort', () => reject(new Error('abortado')));
        }),
    });
    expect(text(await model.doGenerate({ prompt }))).toBe('respaldo');
    expect(fallback.doGenerateCalls).toHaveLength(1);
    deadline.dispose();
  });

  it('un plazo vencido sale como deadline_exceeded, sin respaldo', async () => {
    const controller = new AbortController();
    const deadline = createAssistantDeadline(controller.signal, () => Date.now(), 20_000);
    const primary = new MockLanguageModelV4({ doGenerate: reply('principal') });
    const fallback = new MockLanguageModelV4({ doGenerate: reply('respaldo') });
    const model = createLoopModel({
      models: { primary, fallback },
      deadline,
    });
    controller.abort(new AssistantLoopError('shutting_down'));
    await expect(model.doGenerate({ prompt })).rejects.toMatchObject({ reason: 'shutting_down' });
    expect(primary.doGenerateCalls).toHaveLength(0);
    expect(fallback.doGenerateCalls).toHaveLength(0);
    deadline.dispose();
  });

  it('un error propio que sale del proveedor no se envuelve de nuevo', async () => {
    const { model, deadline } = setup({
      primary: () =>
        Promise.reject(new AssistantProviderError('rate_limited', { retryAfterSeconds: 9 })),
    });
    await expect(model.doGenerate({ prompt })).rejects.toMatchObject({
      reason: 'rate_limited',
      retryAfterSeconds: 9,
    });
    deadline.dispose();
  });
});

describe('createChainLoopModel', () => {
  it('rn44 degrada responseFormat a text cuando jsonMode es false, registra consumo y salta ante 429', async () => {
    const now = new Date('2026-12-21T15:00:00.000Z');
    const stateRepository = {
      findByKeys: vi.fn().mockResolvedValue(new Map()),
      recordPause: vi.fn().mockResolvedValue(undefined),
      recordTokenUsage: vi.fn().mockResolvedValue(undefined),
    };
    const primary = new MockLanguageModelV4({
      modelId: 'openai/gpt-oss-120b',
      doGenerate: () =>
        Promise.reject(
          new APICallError({
            message: 'rate limit',
            url: 'https://api.groq.test',
            requestBodyValues: {},
            statusCode: 429,
            responseHeaders: { 'retry-after': '15' },
          }),
        ),
    });
    const backup = new MockLanguageModelV4({
      modelId: 'z-ai/glm-5.3:free',
      doGenerate: reply('{"ok":true}'),
    });

    const providerChain = createAssistantProviderChainService({
      entries: [
        {
          key: 'groq:openai/gpt-oss-120b',
          provider: 'groq',
          model: 'openai/gpt-oss-120b',
          apiKey: 'gsk_1',
          dailyTokenLimit: 100_000,
          capabilities: { tools: true, jsonMode: true },
        },
        {
          key: 'openrouter:z-ai/glm-5.3:free',
          provider: 'openrouter',
          model: 'z-ai/glm-5.3:free',
          apiKey: 'sk_or_1',
          dailyTokenLimit: 100_000,
          capabilities: { tools: true, jsonMode: false },
        },
      ],
      stateRepository,
      createModel: (entry) => Promise.resolve(entry.provider === 'groq' ? primary : backup),
      now: () => now,
    });

    const deadline = createAssistantDeadline(undefined, () => now.getTime(), 20_000);
    const chainModel = createChainLoopModel({
      providerChain,
      deadline,
      allowTrainingProviders: true,
    });

    const result = await chainModel.doGenerate({
      prompt,
      responseFormat: { type: 'json' },
      tools: [{ type: 'function', name: 'search_merchants', inputSchema: { type: 'object' } }],
    });
    expect(text(result)).toBe('{"ok":true}');
    expect(primary.doGenerateCalls[0]?.responseFormat).toEqual({ type: 'json' });
    expect(backup.doGenerateCalls[0]?.responseFormat).toEqual({ type: 'text' });
    expect(stateRepository.recordPause).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKey: 'groq:openai/gpt-oss-120b',
        pauseReason: 'rate_limit_minute',
      }),
    );
    expect(stateRepository.recordTokenUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKey: 'openrouter:z-ai/glm-5.3:free',
        tokens: 5,
      }),
    );
    deadline.dispose();
  });

  it('rn44 ante timeout pasa a transient y cambia de proveedor', async () => {
    let clock = 1_000;
    const stateRepository = {
      findByKeys: vi.fn().mockResolvedValue(new Map()),
      recordPause: vi.fn().mockResolvedValue(undefined),
      recordTokenUsage: vi.fn().mockResolvedValue(undefined),
    };
    const primary = new MockLanguageModelV4({
      modelId: 'openai/gpt-oss-120b',
      doGenerate: (options) =>
        new Promise((_resolve, reject) => {
          options.abortSignal?.addEventListener('abort', () => reject(new Error('timeout')));
        }),
    });
    const backup = new MockLanguageModelV4({
      modelId: 'openai/gpt-oss-20b',
      doGenerate: reply('desde respaldo'),
    });

    const providerChain = createAssistantProviderChainService({
      entries: [
        {
          key: 'groq:openai/gpt-oss-120b',
          provider: 'groq',
          model: 'openai/gpt-oss-120b',
          apiKey: 'gsk_1',
          dailyTokenLimit: 100_000,
          capabilities: { tools: true, jsonMode: true },
        },
        {
          key: 'groq:openai/gpt-oss-20b',
          provider: 'groq',
          model: 'openai/gpt-oss-20b',
          apiKey: 'gsk_1',
          dailyTokenLimit: 100_000,
          capabilities: { tools: true, jsonMode: true },
        },
      ],
      stateRepository,
      createModel: (entry) =>
        Promise.resolve(entry.model === 'openai/gpt-oss-120b' ? primary : backup),
      now: () => new Date(clock),
    });

    const deadline = createAssistantDeadline(undefined, () => clock, 20_000);
    const chainModel = createChainLoopModel({
      providerChain,
      deadline,
      providerTimeoutMs: 20,
    });

    const result = await chainModel.doGenerate({ prompt });
    clock = 1_025;
    expect(text(result)).toBe('desde respaldo');
    expect(stateRepository.recordPause).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKey: 'groq:openai/gpt-oss-120b',
        pauseReason: 'transient',
      }),
    );
    deadline.dispose();
  });

  it('rn42 y rn44 falla cerrado en allowTrainingProviders y no pausa proveedores ante deadline_exceeded', async () => {
    const controller = new AbortController();
    let clock = 10_000;
    const deadline = createAssistantDeadline(controller.signal, () => clock, 20_000);
    const stateRepository = {
      findByKeys: vi.fn().mockResolvedValue(new Map()),
      recordPause: vi.fn().mockResolvedValue(undefined),
      recordTokenUsage: vi.fn().mockResolvedValue(undefined),
    };
    const model = new MockLanguageModelV4({
      modelId: 'openai/gpt-oss-120b',
      doGenerate: async () => {
        await Promise.resolve();
        clock = 31_000;
        throw new Error('tarde');
      },
    });
    const providerChain = createAssistantProviderChainService({
      entries: [
        {
          key: 'groq:openai/gpt-oss-120b',
          provider: 'groq',
          model: 'openai/gpt-oss-120b',
          apiKey: 'gsk_1',
          dailyTokenLimit: 100_000,
          capabilities: { tools: true, jsonMode: true },
        },
      ],
      stateRepository,
      createModel: () => Promise.resolve(model),
      now: () => new Date(clock),
    });

    const chainModel = createChainLoopModel({ providerChain, deadline });
    await expect(
      chainModel.doGenerate({ prompt, responseFormat: { type: 'json' } }),
    ).rejects.toMatchObject({ reason: 'deadline_exceeded' });
    expect(stateRepository.recordPause).not.toHaveBeenCalled();

    const executeSpy = vi.fn().mockRejectedValue(new AssistantLoopError('deadline_exceeded'));
    const freshDeadline = createAssistantDeadline(controller.signal, () => 10_000, 20_000);
    const closedDefaultModel = createChainLoopModel({
      providerChain: { executeCall: executeSpy },
      deadline: freshDeadline,
    });
    await expect(
      closedDefaultModel.doGenerate({ prompt, responseFormat: { type: 'json' } }),
    ).rejects.toMatchObject({ reason: 'deadline_exceeded' });
    expect(executeSpy).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        requireTools: false,
        requireJsonMode: false,
        allowTrainingProviders: false,
      }),
    );
    await expect(closedDefaultModel.doStream({ prompt })).rejects.toThrow(/doGenerate/);

    // #334: una función se evalúa en cada intento, para retirar el permiso a mitad de la consulta.
    let allowed = true;
    const perCallSpy = vi.fn().mockRejectedValue(new AssistantLoopError('deadline_exceeded'));
    const perCallModel = createChainLoopModel({
      providerChain: { executeCall: perCallSpy },
      deadline: freshDeadline,
      allowTrainingProviders: () => allowed,
    });
    await expect(perCallModel.doGenerate({ prompt })).rejects.toBeInstanceOf(AssistantLoopError);
    allowed = false;
    await expect(perCallModel.doGenerate({ prompt })).rejects.toBeInstanceOf(AssistantLoopError);
    expect(
      perCallSpy.mock.calls.map(
        ([, options]) => (options as { allowTrainingProviders: boolean }).allowTrainingProviders,
      ),
    ).toEqual([true, false]);
    deadline.dispose();
    freshDeadline.dispose();
  });
});
