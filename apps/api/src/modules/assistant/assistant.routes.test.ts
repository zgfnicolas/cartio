import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { AuthenticatedUser } from '../../middlewares/auth.types.ts';
import type { RequestHandler } from 'express';
import { createAssistantRouter, type AssistantQueryHandler } from './assistant.routes.ts';
import { createAssistantController } from './assistant.controller.ts';
import { AssistantLoopError } from './assistant-loop.errors.ts';

const root = '/api/v1/assistant/queries';

function createHttp(user: AuthenticatedUser | undefined, handler: AssistantQueryHandler) {
  const authenticate: RequestHandler = (req, _res, next) => {
    if (user) req.user = user;
    next();
  };
  const app = createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    assistant: createAssistantRouter({
      authenticate,
      handleQuery: handler,
      ipRateLimiter: (_req, _res, next) => next(),
    }),
  });
  return request(app);
}

const verifiedCustomer = { id: 'customer-1', role: 'customer', emailVerified: true } as const;

describe('createAssistantRouter', () => {
  it('rn22 exige autenticación, rol de Cliente y email verificado', async () => {
    const handler: AssistantQueryHandler = (_customerId, _input, res) => {
      res.sendStatus(204);
      return Promise.resolve();
    };

    for (const [user, status] of [
      [undefined, 401],
      [{ id: 'admin-1', role: 'admin', emailVerified: true }, 403],
      [{ id: 'customer-2', role: 'customer', emailVerified: false }, 403],
    ] as const) {
      const response = await createHttp(user, handler).post(root).send({ question: '¿Qué hay?' });
      expect(response.status).toBe(status);
      expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    }
  });

  it('rechaza el body inválido antes de invocar al controlador', async () => {
    let called = false;
    const handler: AssistantQueryHandler = (_customerId, _input, res) => {
      called = true;
      res.sendStatus(204);
      return Promise.resolve();
    };

    const response = await createHttp(verifiedCustomer, handler)
      .post(root)
      .send({ question: '¿Qué hay?', customerId: 'no-confiable' });

    expect(response.status).toBe(400);
    expect((response.body as { code: string }).code).toBe('validation_failed');
    expect(called).toBe(false);
  });

  it.each([
    [
      'refine=near sin ubicación',
      {
        question: 'una milanesa',
        refine: 'near',
        history: [{ question: 'una milanesa', outcome: 'reply' }],
      },
    ],
    ['refine sin historial', { question: 'una milanesa', refine: 'cheaper' }],
    [
      'más de tres vueltas de historial',
      {
        question: 'una milanesa',
        history: Array.from({ length: 4 }, () => ({ question: 'hola', outcome: 'reply' })),
      },
    ],
    [
      'un id de contexto que no es uuid',
      {
        question: 'una milanesa',
        history: [{ question: 'hola', outcome: 'reply', merchantIds: ['no-es-uuid'] }],
      },
    ],
    [
      'una respuesta de repregunta de otra dimensión',
      {
        question: 'una milanesa',
        history: [{ question: 'hola', outcome: 'clarification' }],
        clarificationAnswer: { dimension: 'sort', value: 'takeaway' },
      },
    ],
  ])('rechaza con 400 %s antes de invocar al controlador', async (_name, body) => {
    let called = false;
    const handler: AssistantQueryHandler = (_customerId, _input, res) => {
      called = true;
      res.sendStatus(204);
      return Promise.resolve();
    };

    const response = await createHttp(verifiedCustomer, handler).post(root).send(body);

    expect(response.status).toBe(400);
    expect((response.body as { code: string }).code).toBe('validation_failed');
    expect(called).toBe(false);
  });

  it('pasa al controlador solo el id autenticado y la entrada validada', async () => {
    let received: { customerId: string; question: string } | undefined;
    const handler: AssistantQueryHandler = (customerId, input, res) => {
      received = { customerId, question: input.question };
      res.sendStatus(204);
      return Promise.resolve();
    };

    await createHttp(verifiedCustomer, handler)
      .post(root)
      .send({ question: '  ¿Qué hay?  ' })
      .expect(204);

    expect(received).toEqual({ customerId: 'customer-1', question: '¿Qué hay?' });
  });

  it('responde HTTP 503 con Retry-After si Groq limita antes de abrir SSE', async () => {
    const handler = createAssistantController({
      service: {
        ask: () =>
          Promise.reject(
            new AssistantLoopError('provider_rate_limited', { retryAfterSeconds: 45 }),
          ),
      },
    });

    const response = await createHttp(verifiedCustomer, handler)
      .post(root)
      .send({ question: '¿Qué hay?' });

    expect(response.status).toBe(503);
    expect(response.headers['retry-after']).toBe('45');
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(response.body as { code: string }).toMatchObject({
      code: 'assistant_provider_rate_limited',
    });
  });

  it('rn31 y rn44 responde HTTP 503 assistant_server_busy con Retry-After si se agota la cadena', async () => {
    const handler = createAssistantController({
      service: {
        ask: () =>
          Promise.reject(
            new AssistantLoopError('provider_chain_exhausted', { retryAfterSeconds: 120 }),
          ),
      },
    });

    const response = await createHttp(verifiedCustomer, handler)
      .post(root)
      .send({ question: '¿Qué hay?' });

    expect(response.status).toBe(503);
    expect(response.headers['retry-after']).toBe('120');
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(response.body as { code: string }).toMatchObject({
      code: 'assistant_server_busy',
    });
  });

  it('limita a diez consultas por minuto por IP con Retry-After', async () => {
    const authenticate: RequestHandler = (req, _res, next) => {
      req.user = verifiedCustomer;
      next();
    };
    const app = createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      assistant: createAssistantRouter({
        authenticate,
        handleQuery: (_customerId, _input, res) => {
          res.sendStatus(204);
          return Promise.resolve();
        },
      }),
    });
    const http = request(app);

    for (let count = 0; count < 10; count += 1) {
      await http.post(root).send({ question: '¿Qué hay?' }).expect(204);
    }
    const response = await http.post(root).send({ question: '¿Qué hay?' }).expect(429);
    expect(response.headers['retry-after']).toBe('60');
    expect((response.body as { code: string }).code).toBe('rate_limited');
  });
});
