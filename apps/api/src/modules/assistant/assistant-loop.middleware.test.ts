import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAssistantDeadline } from './assistant-loop.deadline.ts';
import { AssistantLoopError, AssistantProviderError } from './assistant-loop.errors.ts';
import { createLoopModel } from './assistant-loop.middleware.ts';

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
