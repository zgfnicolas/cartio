import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EventEmitter } from 'node:events';
import type { Request, RequestHandler, Response } from 'express';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import { AssistantLoopError } from './assistant-loop.errors.ts';
import { AssistantQuotaError } from './assistant-quota.service.ts';
import { createAssistantController, writeSseChunk } from './assistant.controller.ts';
import { createAssistantRouter } from './assistant.routes.ts';
import type { AssistantService, AssistantServiceResult } from './assistant.service.ts';

const CUSTOMER_ID = 'customer-1';
const INPUT = { question: '¿Dónde hay café?' };
const reply: AssistantServiceResult = {
  presentation: {
    event: 'reply',
    data: {
      message: 'Soy la IA de Cartio. Encontré estas opciones para vos.',
      recommendations: [
        {
          merchantId: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
          slug: 'la-esquina',
          name: 'La Esquina',
          href: '/comercios/la-esquina',
          reviews: [],
        },
      ],
    },
    invalidCitations: false,
    discardedRecommendations: 0,
  },
  metrics: {
    durationMs: 10,
    toolsUsed: ['search_merchants'],
    resultCount: 1,
    rounds: 1,
    toolCalls: 1,
    promptTokens: 40,
    completionTokens: 20,
    planCacheStatus: 'exact',
  },
};

class FakeResponse extends EventEmitter {
  statusCode = 200;
  headersSent = false;
  writableEnded = false;
  writableFinished = false;
  destroyed = false;
  pausedWrites = 0;
  readonly headers: Record<string, string> = {};
  readonly chunks: string[] = [];

  status(code: number) {
    this.statusCode = code;
    return this;
  }

  set(headers: Record<string, string>) {
    Object.assign(this.headers, headers);
    return this;
  }

  flushHeaders() {
    this.headersSent = true;
  }

  write(chunk: string) {
    this.chunks.push(chunk);
    if (this.pausedWrites > 0) {
      this.pausedWrites -= 1;
      return false;
    }
    return true;
  }

  end() {
    this.writableEnded = true;
    this.writableFinished = true;
    return this;
  }
}

class FakeRequest extends EventEmitter {
  readonly logs: Array<{ level: string; fields: Record<string, unknown> }> = [];
  readonly log = {
    info: (fields: Record<string, unknown>) => this.logs.push({ level: 'info', fields }),
    warn: (fields: Record<string, unknown>) => this.logs.push({ level: 'warn', fields }),
    error: (fields: Record<string, unknown>) => this.logs.push({ level: 'error', fields }),
  };
}

function createHandler(ask: AssistantService['ask'], heartbeatMs = 15_000) {
  return createAssistantController({ service: { ask }, heartbeatMs });
}

function parseFrames(response: FakeResponse) {
  return response.chunks.join('').split('\n\n').filter(Boolean);
}

function decodeChunk(chunk: unknown): string {
  if (!(chunk instanceof Uint8Array)) throw new Error('El stream devolvió un chunk inválido');
  return new TextDecoder().decode(chunk);
}

async function withHttpServer<T>(
  app: ReturnType<typeof createApp>,
  run: (url: string) => Promise<T>,
): Promise<T> {
  const server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  try {
    return await run(`http://127.0.0.1:${address.port}/api/v1/assistant/queries`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function createHttpApp(ask: AssistantService['ask']) {
  const authenticate: RequestHandler = (request, _response, next) => {
    request.user = { id: CUSTOMER_ID, role: 'customer', emailVerified: true };
    next();
  };
  return createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    requestLogger: pino({ level: 'silent' }),
    assistant: createAssistantRouter({
      authenticate,
      ipRateLimiter: (_request, _response, next) => next(),
      handleQuery: createAssistantController({ service: { ask } }),
    }),
  });
}

describe('createAssistantController', () => {
  it('envía status antes de resolver la respuesta final y conserva el framing SSE', async () => {
    let release: (() => void) | undefined;
    let resolveProgress: (() => void) | undefined;
    let finalized = false;
    const finalGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const progressSent = new Promise<void>((resolve) => {
      resolveProgress = resolve;
    });
    const ask: AssistantService['ask'] = async (_id, _input, callbacks) => {
      await callbacks.onProgress('searching');
      resolveProgress?.();
      await finalGate;
      finalized = true;
      return reply;
    };
    const response = new FakeResponse();
    const request = new FakeRequest();
    const pending = createHandler(ask)(
      CUSTOMER_ID,
      { ...INPUT, location: { longitude: -58.3816, latitude: -34.6037 } },
      response as unknown as Response,
      request as unknown as Request,
    );
    await progressSent;

    expect(response.statusCode).toBe(200);
    expect(response.headers['Content-Type']).toBe('text/event-stream; charset=utf-8');
    expect(response.headers['Cache-Control']).toBe('no-store, no-transform');
    expect(finalized).toBe(false);
    expect(parseFrames(response)[0]).toMatch(
      /^id: [0-9a-f-]+\nevent: status\ndata: \{"phase":"searching"\}$/,
    );
    release?.();
    await pending;

    const frames = parseFrames(response);
    expect(frames).toHaveLength(2);
    expect(frames[1]).toMatch(/^id: [0-9a-f-]+\nevent: reply\ndata: /);
    expect(frames.filter((frame) => /event: (?:reply|abstention|error)/.test(frame))).toHaveLength(
      1,
    );
    const logs = JSON.stringify(request.logs);
    expect(logs).not.toContain(INPUT.question);
    expect(logs).not.toContain('-58.3816');
    expect(logs).not.toContain('-34.6037');
    const responded = request.logs.find((entry) => entry.fields['event'] === 'assistant.responded');
    expect(responded).toMatchObject({ level: 'info', fields: { planCacheStatus: 'exact' } });
  });

  it('rn30 incluye la herramienta en el status de búsqueda y la omite en las demás fases (#264)', async () => {
    const ask: AssistantService['ask'] = async (_id, _input, callbacks) => {
      await callbacks.onProgress('searching', { tool: 'search_review_insights' });
      await callbacks.onProgress('generating');
      await callbacks.onProgress('validating');
      return reply;
    };
    const response = new FakeResponse();

    await createHandler(ask)(
      CUSTOMER_ID,
      INPUT,
      response as unknown as Response,
      new FakeRequest() as unknown as Request,
    );

    const frames = parseFrames(response);
    expect(frames[0]).toMatch(
      /^id: [0-9a-f-]+\nevent: status\ndata: \{"phase":"searching","tool":"search_review_insights"\}$/,
    );
    expect(frames[1]).toMatch(/\ndata: \{"phase":"generating"\}$/);
    expect(frames[2]).toMatch(/\ndata: \{"phase":"validating"\}$/);
  });

  it('HTTP entrega el primer chunk antes de resolver la respuesta final', async () => {
    let release: (() => void) | undefined;
    let finalized = false;
    const finalGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const ask: AssistantService['ask'] = async (_id, _input, callbacks) => {
      await callbacks.onProgress('searching');
      await finalGate;
      finalized = true;
      return reply;
    };

    await withHttpServer(createHttpApp(ask), async (url) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(INPUT),
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toMatch(/^text\/event-stream/);
      if (!response.body) throw new Error('La respuesta no incluyó un stream');
      const reader = response.body.getReader();
      let firstFrame = '';
      while (!firstFrame) {
        const first = await reader.read();
        if (first.done) break;
        firstFrame = decodeChunk(first.value);
      }
      expect(firstFrame).toMatch(/^id: [0-9a-f-]+\nevent: status/);
      expect(firstFrame).toContain('data: {"phase":"searching"}\n\n');
      expect(finalized).toBe(false);
      release?.();

      const remaining: string[] = [];
      for (;;) {
        const next = await reader.read();
        if (next.done) break;
        remaining.push(decodeChunk(next.value));
      }
      const frames = `${firstFrame}${remaining.join('')}`.split('\n\n').filter(Boolean);
      expect(frames).toHaveLength(2);
      expect(frames[1]).toMatch(/^id: [0-9a-f-]+\nevent: reply\ndata: /);
    });
  });

  it('rn31 emite la repregunta como un solo evento terminal con sus opciones', async () => {
    const clarification: AssistantServiceResult = {
      ...reply,
      presentation: {
        event: 'clarification',
        data: { dimension: 'sort', options: ['price_asc', 'score'], remainingToday: 18 },
        invalidCitations: false,
        discardedRecommendations: 0,
      },
    };
    const response = new FakeResponse();
    const request = new FakeRequest();

    await createHandler(() => Promise.resolve(clarification))(
      CUSTOMER_ID,
      INPUT,
      response as unknown as Response,
      request as unknown as Request,
    );

    const frames = parseFrames(response);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatch(/^id: [0-9a-f-]+\nevent: clarification\ndata: /);
    expect(frames[0]).toContain('"options":["price_asc","score"]');
    const clarified = request.logs.find((entry) => entry.fields['event'] === 'assistant.clarified');
    expect(clarified).toMatchObject({
      level: 'info',
      fields: { dimension: 'sort', planCacheStatus: 'exact' },
    });
    expect(JSON.stringify(request.logs)).not.toContain(INPUT.question);
  });

  it('rn45 registra planCacheStatus en assistant.no_results ante abstención', async () => {
    const abstention: AssistantServiceResult = {
      presentation: {
        event: 'abstention',
        data: { message: 'No encontré eso en Cartio', remainingToday: 18 },
        invalidCitations: false,
        discardedRecommendations: 0,
      },
      metrics: { ...reply.metrics, planCacheStatus: 'bypass' },
    };
    const response = new FakeResponse();
    const request = new FakeRequest();

    await createHandler(() => Promise.resolve(abstention))(
      CUSTOMER_ID,
      INPUT,
      response as unknown as Response,
      request as unknown as Request,
    );

    const noResults = request.logs.find(
      (entry) => entry.fields['event'] === 'assistant.no_results',
    );
    expect(noResults).toMatchObject({ level: 'info', fields: { planCacheStatus: 'bypass' } });
    expect(JSON.stringify(request.logs)).not.toContain(INPUT.question);
  });

  it('rn31 el pedido 41 del día responde 429 con su propio código', async () => {
    const ask: AssistantService['ask'] = () =>
      Promise.reject(new AssistantQuotaError('request_limit', 3600));

    await expect(
      createHandler(ask)(
        CUSTOMER_ID,
        INPUT,
        new FakeResponse() as unknown as Response,
        new FakeRequest() as unknown as Request,
      ),
    ).rejects.toMatchObject({
      status: 429,
      code: 'assistant_request_limit',
      retryAfterSeconds: 3600,
    });
  });

  it('rn31 el tope de tokens del servidor responde 503 "ocupado" con Retry-After', async () => {
    const ask: AssistantService['ask'] = () =>
      Promise.reject(new AssistantQuotaError('server_busy', 900));

    await expect(
      createHandler(ask)(
        CUSTOMER_ID,
        INPUT,
        new FakeResponse() as unknown as Response,
        new FakeRequest() as unknown as Request,
      ),
    ).rejects.toMatchObject({
      status: 503,
      code: 'assistant_server_busy',
      retryAfterSeconds: 900,
    });
  });

  it('rn31 el tope de tokens del cliente responde 429 con su propio código', async () => {
    const ask: AssistantService['ask'] = () =>
      Promise.reject(new AssistantQuotaError('customer_token_limit', 900));

    await expect(
      createHandler(ask)(
        CUSTOMER_ID,
        INPUT,
        new FakeResponse() as unknown as Response,
        new FakeRequest() as unknown as Request,
      ),
    ).rejects.toMatchObject({
      status: 429,
      code: 'assistant_token_limit',
      retryAfterSeconds: 900,
    });
  });

  it('devuelve HTTP 503 si Groq limita antes de abrir el stream', async () => {
    const response = new FakeResponse();
    const ask: AssistantService['ask'] = () =>
      Promise.reject(new AssistantLoopError('provider_rate_limited'));

    await expect(
      createHandler(ask)(
        CUSTOMER_ID,
        INPUT,
        response as unknown as Response,
        new FakeRequest() as unknown as Request,
      ),
    ).rejects.toMatchObject({
      status: 503,
      code: 'assistant_provider_rate_limited',
      retryAfterSeconds: 60,
    });
    expect(response.headersSent).toBe(false);
  });

  it('envía error terminal 503 ante un 429 posterior al primer status', async () => {
    let resolveProgress: (() => void) | undefined;
    const progressSent = new Promise<void>((resolve) => {
      resolveProgress = resolve;
    });
    const ask: AssistantService['ask'] = async (_id, _input, callbacks) => {
      await callbacks.onProgress('searching');
      resolveProgress?.();
      throw new AssistantLoopError('provider_rate_limited', { retryAfterSeconds: 45 });
    };
    const response = new FakeResponse();
    const pending = createHandler(ask)(
      CUSTOMER_ID,
      INPUT,
      response as unknown as Response,
      new FakeRequest() as unknown as Request,
    );
    await progressSent;
    await pending;

    const frames = parseFrames(response);
    expect(response.statusCode).toBe(200);
    expect(frames.filter((frame) => /event: (?:reply|abstention|error)/.test(frame))).toHaveLength(
      1,
    );
    expect(frames[1]).toContain('event: error');
    expect(frames[1]).toContain('"status":503');
    expect(frames[1]).toContain('"retryAfterSeconds":45');
  });

  it('rn44 devuelve 503 assistant_server_busy cuando toda la cadena está agotada antes y después de abrir SSE', async () => {
    const preStreamRes = new FakeResponse();
    const preStream = createHandler(() =>
      Promise.reject(new AssistantLoopError('provider_chain_exhausted')),
    )(
      CUSTOMER_ID,
      INPUT,
      preStreamRes as unknown as Response,
      new FakeRequest() as unknown as Request,
    );
    await expect(preStream).rejects.toMatchObject({
      status: 503,
      code: 'assistant_server_busy',
      retryAfterSeconds: 60,
    });
    expect(preStreamRes.headersSent).toBe(false);

    const sseResponse = new FakeResponse();
    await createHandler(async (_id, _input, callbacks) => {
      await callbacks.onProgress('searching');
      throw new AssistantLoopError('provider_chain_exhausted', { retryAfterSeconds: 75 });
    })(
      CUSTOMER_ID,
      INPUT,
      sseResponse as unknown as Response,
      new FakeRequest() as unknown as Request,
    );
    expect(sseResponse.statusCode).toBe(200);
    const frames = parseFrames(sseResponse);
    expect(frames).toHaveLength(2);
    expect(frames[1]).toContain('event: error');
    expect(frames[1]).toContain('"code":"assistant_server_busy"');
    expect(frames[1]).toContain('"status":503');
    expect(frames[1]).toContain('"retryAfterSeconds":75');
  });

  it('mantiene el stream activo con heartbeats durante una operación lenta', async () => {
    let release: (() => void) | undefined;
    let resolveProgress: (() => void) | undefined;
    const finalGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const progressSent = new Promise<void>((resolve) => {
      resolveProgress = resolve;
    });
    const ask: AssistantService['ask'] = async (_id, _input, callbacks) => {
      await callbacks.onProgress('generating');
      resolveProgress?.();
      await finalGate;
      return reply;
    };
    const response = new FakeResponse();
    const pending = createHandler(ask, 5)(
      CUSTOMER_ID,
      INPUT,
      response as unknown as Response,
      new FakeRequest() as unknown as Request,
    );
    await progressSent;
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(response.chunks.join('')).toContain(': keep-alive\n\n');
    release?.();
    await pending;
  });

  it('responde 503 si SIGTERM cancela el trabajo antes de abrir SSE', async () => {
    const shutdown = new AbortController();
    let resolveListening: (() => void) | undefined;
    const listening = new Promise<void>((resolve) => {
      resolveListening = resolve;
    });
    const ask: AssistantService['ask'] = async (_id, _input, callbacks) =>
      await new Promise<AssistantServiceResult>((_resolve, reject) => {
        const abort = () => {
          const reason: unknown = callbacks.signal.reason;
          reject(reason instanceof Error ? reason : new AssistantLoopError('shutting_down'));
        };
        if (callbacks.signal.aborted) abort();
        else callbacks.signal.addEventListener('abort', abort, { once: true });
        resolveListening?.();
      });
    const response = new FakeResponse();
    const pending = createAssistantController({
      service: { ask },
      shutdownSignal: shutdown.signal,
    })(
      CUSTOMER_ID,
      INPUT,
      response as unknown as Response,
      new FakeRequest() as unknown as Request,
    );
    await listening;
    shutdown.abort(new AssistantLoopError('shutting_down'));

    await expect(pending).rejects.toMatchObject({
      status: 503,
      code: 'assistant_shutting_down',
    });
    expect(response.headersSent).toBe(false);
  });

  it('envía error terminal 503 si SIGTERM ocurre con SSE abierto', async () => {
    const shutdown = new AbortController();
    let resolveProgress: (() => void) | undefined;
    const progressSent = new Promise<void>((resolve) => {
      resolveProgress = resolve;
    });
    const ask: AssistantService['ask'] = async (_id, _input, callbacks) => {
      await callbacks.onProgress('searching');
      resolveProgress?.();
      return await new Promise<AssistantServiceResult>((_resolve, reject) => {
        callbacks.signal.addEventListener(
          'abort',
          () => {
            const reason: unknown = callbacks.signal.reason;
            reject(reason instanceof Error ? reason : new AssistantLoopError('shutting_down'));
          },
          { once: true },
        );
      });
    };
    const response = new FakeResponse();
    const pending = createAssistantController({
      service: { ask },
      shutdownSignal: shutdown.signal,
    })(
      CUSTOMER_ID,
      INPUT,
      response as unknown as Response,
      new FakeRequest() as unknown as Request,
    );
    await progressSent;
    shutdown.abort(new AssistantLoopError('shutting_down'));
    await pending;

    const frames = parseFrames(response);
    expect(frames[1]).toContain('event: error');
    expect(frames[1]).toContain('"code":"assistant_shutting_down"');
    expect(frames[1]).toContain('"status":503');
  });

  it('espera drain ante backpressure y aborta cuando el cliente se desconecta', async () => {
    const response = new FakeResponse();
    response.pausedWrites = 1;
    const write = writeSseChunk(
      response as unknown as Response,
      'data: status\n\n',
      new AbortController().signal,
    );
    let settled = false;
    void write.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    response.emit('drain');
    await write;
    expect(settled).toBe(true);

    let wasAborted = false;
    let resolveProgress: (() => void) | undefined;
    const progressSent = new Promise<void>((resolve) => {
      resolveProgress = resolve;
    });
    const ask: AssistantService['ask'] = async (_id, _input, callbacks) => {
      await callbacks.onProgress('searching');
      resolveProgress?.();
      return await new Promise<AssistantServiceResult>((_resolve, reject) => {
        callbacks.signal.addEventListener(
          'abort',
          () => {
            wasAborted = true;
            reject(new AssistantLoopError('cancelled'));
          },
          { once: true },
        );
      });
    };
    const streamResponse = new FakeResponse();
    const pending = createHandler(ask)(
      CUSTOMER_ID,
      INPUT,
      streamResponse as unknown as Response,
      new FakeRequest() as unknown as Request,
    );
    await progressSent;
    streamResponse.destroyed = true;
    streamResponse.emit('close');
    await pending;
    expect(wasAborted).toBe(true);
  });
});
