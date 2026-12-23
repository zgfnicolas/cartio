import type { AssistantFactMemory } from '@cartio/shared';
import type { RequestHandler } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.ts';
import type { AuthenticatedUser } from '../../middlewares/auth.types.ts';
import { createAssistantRouter } from './assistant.routes.ts';
import type { AssistantMemoryService } from './assistant-memory.service.ts';

const base = '/api/v1/assistant/memories';
const MEMORY_ID = '11111111-1111-4111-8111-111111111111';
const customer = { id: 'customer-1', role: 'customer', emailVerified: true } as const;

const LIST = {
  enabled: true,
  memories: [
    {
      id: MEMORY_ID,
      kind: 'preference',
      key: 'diet',
      value: 'vegan',
      source: 'explicit',
      status: 'active',
      label: 'sos vegano',
      lastUsedAt: '2026-12-22T15:00:00.000Z',
      expiresAt: '2027-03-22T15:00:00.000Z',
    },
  ],
  facts: [],
} as const;

function setup(user: AuthenticatedUser | undefined) {
  const service = {
    list: vi.fn(() =>
      Promise.resolve({
        ...LIST,
        memories: [...LIST.memories],
        facts: [] as AssistantFactMemory[],
      }),
    ),
    setEnabled: vi.fn(() => Promise.resolve()),
    deleteOne: vi.fn((_customerId: string, memoryId: string) =>
      Promise.resolve(memoryId === MEMORY_ID),
    ),
    deleteAll: vi.fn(() => Promise.resolve()),
  } satisfies Pick<AssistantMemoryService, 'list' | 'setEnabled' | 'deleteOne' | 'deleteAll'>;
  const authenticate: RequestHandler = (req, _res, next) => {
    if (user) req.user = user;
    next();
  };
  const app = createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    assistant: createAssistantRouter({
      authenticate,
      handleQuery: () => Promise.resolve(),
      memory: { service, rateLimiter: (_req, _res, next) => next() },
    }),
  });
  return { http: request(app), service };
}

describe('rutas de la memoria del asistente (RN-43)', () => {
  it('rn43 exige sesión y rol de Cliente en cada ruta', async () => {
    for (const [user, status] of [
      [undefined, 401],
      [{ id: 'admin-1', role: 'admin', emailVerified: true }, 403],
    ] as const) {
      const { http, service } = setup(user);
      const responses = await Promise.all([
        http.get(base),
        http.put(`${base}/settings`).send({ enabled: true }),
        http.delete(`${base}/${MEMORY_ID}`),
        http.delete(base),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(status);
        expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
      }
      expect(service.list).not.toHaveBeenCalled();
      expect(service.setEnabled).not.toHaveBeenCalled();
      expect(service.deleteOne).not.toHaveBeenCalled();
      expect(service.deleteAll).not.toHaveBeenCalled();
    }
  });

  it('rn43 un Cliente sin el email verificado puede ver y borrar lo suyo', async () => {
    const { http, service } = setup({ id: 'customer-2', role: 'customer', emailVerified: false });

    await http.get(base).expect(200);
    await http.delete(base).expect(204);
    expect(service.deleteAll).toHaveBeenCalledWith('customer-2');
  });

  it('rn43 lista el estado y las preferencias sin guardarlas en ninguna caché', async () => {
    const { http, service } = setup(customer);

    const response = await http.get(base).expect(200);

    expect(response.body).toEqual(LIST);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(service.list).toHaveBeenCalledWith('customer-1');
  });

  it('rn43 el listado incluye los datos libres con su texto y sin embedding ni importancia', async () => {
    const fact = {
      id: '33333333-3333-4333-8333-333333333333',
      text: 'Evita los lugares ruidosos',
      source: 'explicit',
      status: 'active',
      lastUsedAt: '2026-12-22T15:00:00.000Z',
      expiresAt: '2027-06-20T15:00:00.000Z',
    } as const;
    const { http, service } = setup(customer);
    service.list.mockResolvedValueOnce({ ...LIST, memories: [], facts: [fact] });

    const response = await http.get(base).expect(200);

    expect(response.body).toMatchObject({ facts: [fact] });
    expect(JSON.stringify(response.body)).not.toContain('embedding');
    expect(JSON.stringify(response.body)).not.toContain('importance');
  });

  it('rn43 activar y apagar usan el id de la sesión y devuelven el estado nuevo', async () => {
    const { http, service } = setup(customer);

    const response = await http.put(`${base}/settings`).send({ enabled: false }).expect(200);

    expect(service.setEnabled).toHaveBeenCalledWith('customer-1', false);
    expect(response.body).toHaveProperty('memories');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('rn43 rechaza un cuerpo inválido o con campos de más antes de tocar el servicio', async () => {
    const { http, service } = setup(customer);

    for (const body of [{}, { enabled: 'si' }, { enabled: true, customerId: 'otro' }]) {
      const response = await http.put(`${base}/settings`).send(body);
      expect(response.status).toBe(400);
    }
    expect(service.setEnabled).not.toHaveBeenCalled();
  });

  it('rn43 borra una preferencia propia y responde 404 si no existe o es ajena', async () => {
    const { http, service } = setup(customer);

    await http.delete(`${base}/${MEMORY_ID}`).expect(204);
    expect(service.deleteOne).toHaveBeenCalledWith('customer-1', MEMORY_ID);

    const missing = await http.delete(`${base}/22222222-2222-4222-8222-222222222222`).expect(404);
    expect(missing.body).toMatchObject({ code: 'memory_not_found', status: 404 });
  });

  it('rn43 borrar un dato libre ajeno responde 404 problem+json y no revela que existe', async () => {
    const { http, service } = setup(customer);
    const foreignFact = '44444444-4444-4444-8444-444444444444';

    const response = await http.delete(`${base}/${foreignFact}`).expect(404);

    expect(service.deleteOne).toHaveBeenCalledWith('customer-1', foreignFact);
    expect(response.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(response.body).toMatchObject({ code: 'memory_not_found', status: 404 });
  });

  it('rn43 un id que no es uuid responde 400 sin consultar', async () => {
    const { http, service } = setup(customer);

    await http.delete(`${base}/no-es-un-uuid`).expect(400);
    expect(service.deleteOne).not.toHaveBeenCalled();
  });

  it('rn43 la ruta de ajustes no se confunde con un id de preferencia', async () => {
    const { http, service } = setup(customer);

    await http.delete(`${base}/settings`).expect(400);
    expect(service.deleteOne).not.toHaveBeenCalled();
  });
});
