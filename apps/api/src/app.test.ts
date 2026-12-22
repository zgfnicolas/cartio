import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import request from 'supertest';
import { createApp, type AppDeps } from './app.ts';
import { PROXY_SECRET_HEADER } from './middlewares/proxy-secret.ts';

const SECRET = 'x'.repeat(40);
const baseDeps: AppDeps = {
  env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
  checkDatabase: () => Promise.resolve(),
};

function app(deps: Partial<AppDeps> = {}) {
  return createApp({ ...baseDeps, ...deps });
}

describe('app', () => {
  it('GET /api/health responde 200 con status ok y sin x-powered-by', async () => {
    const res = await request(app()).get('/api/health').expect(200);
    assert.deepEqual(res.body, { status: 'ok' });
    assert.equal(res.headers['x-powered-by'], undefined);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.ok(res.headers['x-request-id']);
  });

  it('GET /api/docs publica OpenAPI 3.1 desde los esquemas Zod', async () => {
    const res = await request(app()).get('/api/docs').expect(200);
    const document = res.body as {
      openapi: string;
      paths: Record<
        string,
        Partial<
          Record<
            'get' | 'post' | 'put' | 'delete',
            { description?: string; responses?: Record<string, unknown> }
          >
        >
      >;
    };
    assert.equal(document.openapi, '3.1.0');
    assert.ok('/api/health' in document.paths);
    assert.ok('/api/v1/auth/register' in document.paths);
    assert.ok('/api/v1/auth/verify-email' in document.paths);
    assert.ok('/api/v1/auth/login' in document.paths);
    assert.ok('/api/v1/auth/demo-login' in document.paths);
    assert.ok('/api/v1/auth/refresh' in document.paths);
    assert.ok('/api/v1/auth/logout' in document.paths);
    assert.ok('/api/v1/merchants/onboarding-requests' in document.paths);
    assert.ok('/api/v1/assistant/queries' in document.paths);
    assert.ok(document.paths['/api/v1/assistant/memories']?.get?.responses?.['200']);
    assert.ok(document.paths['/api/v1/assistant/memories']?.delete?.responses?.['204']);
    assert.ok(document.paths['/api/v1/assistant/memories/settings']?.put?.responses?.['200']);
    assert.ok(document.paths['/api/v1/assistant/memories/{memoryId}']?.delete?.responses?.['404']);
    assert.ok(document.paths['/api/v1/assistant/queries']?.post?.responses?.['200']);
    assert.ok(document.paths['/api/v1/assistant/queries']?.post?.responses?.['409']);
    assert.ok(document.paths['/api/v1/assistant/queries']?.post?.responses?.['502']);
    assert.ok(document.paths['/api/v1/assistant/queries']?.post?.responses?.['503']);
    assert.ok(document.paths['/api/v1/assistant/queries']?.post?.responses?.['504']);
    for (const path of [
      '/api/v1/auth/register',
      '/api/v1/auth/login',
      '/api/v1/auth/demo-login',
      '/api/v1/auth/resend-verification',
      '/api/v1/merchants/onboarding-requests',
    ]) {
      assert.ok(document.paths[path]?.post?.responses?.['429']);
    }
    for (const path of ['/api/v1/auth/refresh', '/api/v1/auth/logout']) {
      assert.match(document.paths[path]?.post?.description ?? '', /Sec-Fetch-Site.*Origin/);
    }
    const profile = document.paths as Record<string, Record<string, unknown>>;
    assert.deepEqual(Object.keys(profile['/api/v1/me'] ?? {}).sort(), ['get', 'patch']);
    assert.ok(profile['/api/v1/me/photo/upload-url']?.post);
    assert.deepEqual(Object.keys(profile['/api/v1/me/photo'] ?? {}).sort(), ['delete', 'put']);
    assert.ok(document.paths['/api/v1/me/photo/upload-url']?.post?.responses?.['429']);
    assert.deepEqual(Object.keys(profile['/api/v1/me/favorites'] ?? {}).sort(), ['get']);
    assert.deepEqual(Object.keys(profile['/api/v1/me/favorites/{merchantId}'] ?? {}).sort(), [
      'delete',
      'put',
    ]);
    assert.ok(profile['/api/v1/merchants/{merchantId}/hours']?.put);
    assert.deepEqual(Object.keys(profile['/api/v1/merchants/{merchantId}/metrics'] ?? {}), ['get']);
    assert.deepEqual(Object.keys(profile['/api/v1/merchants'] ?? {}), ['get']);
    assert.deepEqual(Object.keys(profile['/api/v1/merchants/map'] ?? {}), ['get']);
    assert.deepEqual(Object.keys(profile['/api/v1/merchants/nearby'] ?? {}), ['post']);
    assert.deepEqual(
      Object.keys(profile['/api/v1/merchants/{merchantId}/stamp-program'] ?? {}).sort(),
      ['get', 'put'],
    );
    assert.deepEqual(Object.keys(profile['/api/v1/merchants/{slug}/reviews'] ?? {}), ['get']);
    assert.deepEqual(Object.keys(profile['/api/v1/reviews'] ?? {}), ['post']);
    assert.deepEqual(Object.keys(profile['/api/v1/reviews/mine'] ?? {}), ['get']);
    assert.deepEqual(Object.keys(profile['/api/v1/reviews/visits/{visitId}/context'] ?? {}), [
      'get',
    ]);
    assert.deepEqual(Object.keys(profile['/api/v1/reviews/{reviewId}'] ?? {}).sort(), [
      'delete',
      'get',
      'patch',
    ]);
    assert.ok(profile['/api/v1/reviews/{reviewId}/flags']?.post);
    assert.ok(profile['/api/v1/admin/review-flags']?.get);
    assert.ok(profile['/api/v1/admin/review-flags/{flagId}/accept']?.post);
    assert.ok(profile['/api/v1/admin/review-flags/{flagId}/reject']?.post);
    assert.ok(profile['/api/v1/admin/reviews/{reviewId}/hide']?.post);
    assert.ok(profile['/api/v1/admin/reviews/{reviewId}/restore']?.post);
    assert.deepEqual(Object.keys(profile['/api/v1/reviews/{reviewId}/photos'] ?? {}), ['post']);
    assert.ok(profile['/api/v1/reviews/{reviewId}/photos/upload-url']?.post);
    assert.deepEqual(Object.keys(profile['/api/v1/reviews/{reviewId}/photos/{photoId}'] ?? {}), [
      'delete',
    ]);
    assert.deepEqual(Object.keys(profile['/api/v1/reviews/{reviewId}/reply'] ?? {}).sort(), [
      'delete',
      'patch',
      'post',
    ]);
    assert.equal(res.headers['cache-control'], 'no-store');
  });

  it('un cuerpo JSON mayor a 100 kB responde 413 problem+json', async () => {
    const res = await request(app())
      .post('/api/no-existe')
      .send({ value: 'x'.repeat(101 * 1024) });
    assert.equal(res.status, 413);
    assert.equal((res.body as { code: string }).code, 'payload_too_large');
  });

  it('un cuerpo JSON malformado responde 400 problem+json', async () => {
    const res = await request(app())
      .post('/api/v1/auth/register')
      .type('json')
      .send('{')
      .expect(400);
    assert.match(res.headers['content-type'] ?? '', /^application\/problem\+json/);
    assert.equal((res.body as { code: string }).code, 'validation_failed');
  });

  it('GET /api/health/ready responde 200 cuando la base responde', async () => {
    const res = await request(app()).get('/api/health/ready').expect(200);
    assert.deepEqual(res.body, { status: 'ok' });
  });

  it('GET /api/health/ready responde 503 problem+json sin detalle cuando la base falla', async () => {
    const res = await request(
      app({
        checkDatabase: () => Promise.reject(new Error('conexión rechazada en tal lado')),
      }),
    ).get('/api/health/ready');
    assert.equal(res.status, 503);
    assert.match(res.headers['content-type'] ?? '', /^application\/problem\+json/);
    assert.equal((res.body as { code: string }).code, 'service_unavailable');
    assert.ok(!JSON.stringify(res.body).includes('conexión rechazada en tal lado'));
  });

  it('GET /api/health/ready responde 503 cuando la base tarda más que el timeout', async () => {
    const res = await request(
      app({
        readyTimeoutMs: 50,
        checkDatabase: () => new Promise<void>(() => {}),
      }),
    ).get('/api/health/ready');
    assert.equal(res.status, 503);
    assert.equal((res.body as { code: string }).code, 'service_unavailable');
  });

  it('el pedido 31 del minuto a /api/health/ready responde 429 con code rate_limited', async () => {
    const testApp = app();
    for (let i = 0; i < 30; i += 1) await request(testApp).get('/api/health/ready').expect(200);
    const res = await request(testApp).get('/api/health/ready');
    assert.equal(res.status, 429);
    assert.match(res.headers['content-type'] ?? '', /^application\/problem\+json/);
    assert.equal((res.body as { code: string }).code, 'rate_limited');
  });

  it('con PROXY_SECRET exige el header salvo en /api/health', async () => {
    const testApp = app({ env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: SECRET } });
    const withoutHeader = await request(testApp).get('/api/health/ready');
    assert.equal(withoutHeader.status, 403);
    assert.match(withoutHeader.headers['content-type'] ?? '', /^application\/problem\+json/);
    assert.equal((withoutHeader.body as { code: string }).code, 'proxy_required');

    const wrongSecret = await request(testApp)
      .get('/api/health/ready')
      .set(PROXY_SECRET_HEADER, 'otro-secreto-que-no-es');
    assert.equal(wrongSecret.status, 403);
    assert.match(wrongSecret.headers['content-type'] ?? '', /^application\/problem\+json/);

    await request(testApp).get('/api/health/ready').set(PROXY_SECRET_HEADER, SECRET).expect(200);
    const notFound = await request(testApp).get('/api/no-existe').set(PROXY_SECRET_HEADER, SECRET);
    assert.equal(notFound.status, 404);
    assert.equal((notFound.body as { code: string }).code, 'not_found');
    await request(testApp).get('/api/health').expect(200);
  });

  it('una ruta inexistente responde 404 problem+json con code not_found', async () => {
    const res = await request(app()).get('/api/no-existe');
    assert.equal(res.status, 404);
    assert.match(res.headers['content-type'] ?? '', /^application\/problem\+json/);
    assert.equal((res.body as { code: string }).code, 'not_found');
  });
});
