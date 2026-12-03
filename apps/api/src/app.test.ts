import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { describe, it, type TestContext } from 'node:test';
import { createApp, type AppDeps } from './app.ts';
import { PROXY_SECRET_HEADER } from './middlewares/proxy-secret.ts';

// Valor de prueba sin entropía: no es un secreto real y los escáneres no lo confunden con uno.
const SECRET = 'x'.repeat(40);

const baseDeps: AppDeps = {
  env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
  checkDatabase: () => Promise.resolve(),
};

// Levanta la app en un puerto libre y la cierra al terminar el test.
async function serve(t: TestContext, deps: Partial<AppDeps> = {}): Promise<string> {
  const app = createApp({ ...baseDeps, ...deps });
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;
  return `http://localhost:${port}`;
}

describe('app', () => {
  it('GET /api/health responde 200 con status ok y sin x-powered-by', async (t) => {
    const base = await serve(t);
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.ok(res.headers.get('x-request-id'));
  });

  it('GET /api/docs publica OpenAPI 3.1 desde los esquemas Zod', async (t) => {
    const base = await serve(t);
    const res = await fetch(`${base}/api/docs`);
    assert.equal(res.status, 200);
    const document = (await res.json()) as { openapi: string; paths: Record<string, unknown> };
    assert.equal(document.openapi, '3.1.0');
    assert.ok('/api/health' in document.paths);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  it('un cuerpo JSON mayor a 100 kB responde 413 problem+json', async (t) => {
    const base = await serve(t);
    const res = await fetch(`${base}/api/no-existe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: 'x'.repeat(101 * 1024) }),
    });
    assert.equal(res.status, 413);
    assert.equal(((await res.json()) as { code: string }).code, 'payload_too_large');
  });

  it('GET /api/health/ready responde 200 cuando la base responde', async (t) => {
    const base = await serve(t);
    const res = await fetch(`${base}/api/health/ready`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });

  it('GET /api/health/ready responde 503 problem+json sin detalle cuando la base falla', async (t) => {
    const base = await serve(t, {
      checkDatabase: () => Promise.reject(new Error('conexión rechazada en tal lado')),
    });
    const res = await fetch(`${base}/api/health/ready`);
    assert.equal(res.status, 503);
    assert.match(res.headers.get('content-type') ?? '', /^application\/problem\+json/);
    const body = await res.text();
    assert.match(body, /"code":"service_unavailable"/);
    assert.ok(!body.includes('conexión rechazada en tal lado'));
  });

  it('GET /api/health/ready responde 503 cuando la base tarda más que el timeout', async (t) => {
    const base = await serve(t, {
      readyTimeoutMs: 50,
      checkDatabase: () => new Promise<void>(() => {}),
    });
    const res = await fetch(`${base}/api/health/ready`);
    assert.equal(res.status, 503);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'service_unavailable');
  });

  it('el pedido 31 del minuto a /api/health/ready responde 429 con code rate_limited', async (t) => {
    const base = await serve(t);
    const url = `${base}/api/health/ready`;
    for (let i = 0; i < 30; i += 1) {
      const res = await fetch(url);
      assert.equal(res.status, 200);
    }
    const res = await fetch(url);
    assert.equal(res.status, 429);
    assert.match(res.headers.get('content-type') ?? '', /^application\/problem\+json/);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'rate_limited');
  });

  it('con PROXY_SECRET exige el header salvo en /api/health', async (t) => {
    const base = await serve(t, { env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: SECRET } });

    const withoutHeader = await fetch(`${base}/api/health/ready`);
    assert.equal(withoutHeader.status, 403);
    assert.match(withoutHeader.headers.get('content-type') ?? '', /^application\/problem\+json/);
    assert.equal(((await withoutHeader.json()) as { code: string }).code, 'proxy_required');

    const wrongSecret = await fetch(`${base}/api/health/ready`, {
      headers: { [PROXY_SECRET_HEADER]: 'otro-secreto-que-no-es' },
    });
    assert.equal(wrongSecret.status, 403);
    assert.match(wrongSecret.headers.get('content-type') ?? '', /^application\/problem\+json/);

    const rightSecret = await fetch(`${base}/api/health/ready`, {
      headers: { [PROXY_SECRET_HEADER]: SECRET },
    });
    assert.equal(rightSecret.status, 200);

    const notFound = await fetch(`${base}/api/no-existe`, {
      headers: { [PROXY_SECRET_HEADER]: SECRET },
    });
    assert.equal(notFound.status, 404);
    assert.equal(((await notFound.json()) as { code: string }).code, 'not_found');

    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
  });

  it('una ruta inexistente responde 404 problem+json con code not_found', async (t) => {
    const base = await serve(t);
    const res = await fetch(`${base}/api/no-existe`);
    assert.equal(res.status, 404);
    assert.match(res.headers.get('content-type') ?? '', /^application\/problem\+json/);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'not_found');
  });
});
