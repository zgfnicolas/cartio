import { sessionResponseSchema, userSessionListResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { sessions } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { hashPassword } from '../../src/lib/password-hasher.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAccountSessionsRepository } from '../../src/modules/auth/auth-account-sessions.repository.ts';
import { createAccountSessionsRouter } from '../../src/modules/auth/auth-account-sessions.routes.ts';
import { createAccountSessionsService } from '../../src/modules/auth/auth-account-sessions.service.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthSessionsRouter } from '../../src/modules/auth/auth.routes.ts';
import { createAuthSessionsRepository } from '../../src/modules/auth/auth-sessions.repository.ts';
import { createAuthSessionsService } from '../../src/modules/auth/auth-sessions.service.ts';
import { createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const password = 'frase para probar sesiones';
const webOrigin = 'https://cartio.example.test';
const demoEmail = 'ana@cartio-demo.invalid';
const chromeWindows =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const firefoxLinux = 'Mozilla/5.0 (X11; Linux x86_64; rv:142.0) Gecko/20100101 Firefox/142.0';
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(password);
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE "sessions", "users" RESTART IDENTITY CASCADE`);
});

afterAll(async () => db.$client.end());

function setup({ demoMode = false }: { demoMode?: boolean } = {}) {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      auth: createAuthSessionsRouter({
        service: createAuthSessionsService({
          repository: createAuthSessionsRepository(db),
          signAccessToken: (principal) => tokens.sign(principal),
          refreshTokenTtlDays: 7,
          logger: { warn: () => undefined },
          now,
        }),
        webOrigin,
        now,
      }),
      profile: createAccountSessionsRouter(
        createAccountSessionsService({
          repository: createAccountSessionsRepository(db),
          now,
          demoMode,
        }),
        authenticate,
      ),
    }),
  );
  const bearer = (accessToken: string) => ({ Authorization: `Bearer ${accessToken}` });

  return {
    clock,
    async login(email: string, userAgent = chromeWindows) {
      const response = await http
        .post('/api/v1/auth/login')
        .set('User-Agent', userAgent)
        .send({ email, password })
        .expect(200);
      return issued(response);
    },
    refresh: (cookie: string, userAgent = chromeWindows) =>
      http
        .post('/api/v1/auth/refresh')
        .set('Origin', webOrigin)
        .set('User-Agent', userAgent)
        .set('Cookie', cookie),
    anonymous: () =>
      [
        http.get('/api/v1/me/sessions'),
        http.delete('/api/v1/me/sessions/a75bfaa3-fda9-4873-8377-ef5446611141'),
        http.post('/api/v1/me/sessions/revoke-others'),
      ] as const,
    refreshWithoutUserAgent: (cookie: string) =>
      http.post('/api/v1/auth/refresh').set('Origin', webOrigin).set('Cookie', cookie),
    async list(accessToken: string) {
      const response = await http.get('/api/v1/me/sessions').set(bearer(accessToken)).expect(200);
      return userSessionListResponseSchema.parse(response.body);
    },
    probe: (accessToken: string) => http.get('/api/v1/me/sessions').set(bearer(accessToken)),
    revoke: (accessToken: string, id: string) =>
      http.delete(`/api/v1/me/sessions/${id}`).set(bearer(accessToken)),
    revokeOthers: (accessToken: string) =>
      http.post('/api/v1/me/sessions/revoke-others').set(bearer(accessToken)),
  };
}

function issued(response: Response) {
  const { accessToken } = sessionResponseSchema.parse(response.body);
  const header: unknown = response.headers['set-cookie'];
  const cookie = Array.isArray(header) ? String(header[0]).split(';', 1)[0] : undefined;
  if (!cookie) throw new Error('Falta el refresh en la cookie');
  return { accessToken, cookie };
}

const createAccount = (email = 'cliente@example.test') => createUser(db, { email, passwordHash });

describe('mis sesiones con PostgreSQL', () => {
  it('lista una fila por inicio de sesión, con dispositivo y última actividad', async () => {
    const test = setup();
    await createAccount();
    const phone = await test.login('cliente@example.test', firefoxLinux);
    test.clock.advance(60_000);
    const desktop = await test.login('cliente@example.test');
    test.clock.advance(60_000);
    // Una renovación no suma una fila.
    const renewed = issued(await test.refresh(desktop.cookie).expect(200));

    const { items } = await test.list(renewed.accessToken);

    expect(items.map(({ browser, os, current }) => [browser, os, current])).toEqual([
      ['Chrome', 'Windows', true],
      ['Firefox', 'Linux', false],
    ]);
    expect(Date.parse(items[0]!.lastActiveAt)).toBeGreaterThan(Date.parse(items[0]!.startedAt));
    expect(phone.accessToken).not.toBe(renewed.accessToken);
  });

  it('la renovación actualiza el dispositivo, y sin User-Agent conserva el anterior', async () => {
    const test = setup();
    await createAccount();
    const first = await test.login('cliente@example.test');
    test.clock.advance(60_000);
    const updated = issued(await test.refresh(first.cookie, firefoxLinux).expect(200));
    expect((await test.list(updated.accessToken)).items).toMatchObject([{ browser: 'Firefox' }]);

    test.clock.advance(60_000);
    const silent = issued(await test.refreshWithoutUserAgent(updated.cookie).expect(200));

    expect((await test.list(silent.accessToken)).items).toMatchObject([{ browser: 'Firefox' }]);
  });

  it('una sesión vencida figura como tal y ya no se puede cerrar', async () => {
    const test = setup();
    await createAccount();
    const old = await test.login('cliente@example.test', firefoxLinux);
    const oldId = (await test.list(old.accessToken)).items[0]!.id;
    test.clock.advance(8 * 24 * 60 * 60_000);
    const current = await test.login('cliente@example.test');

    const { items } = await test.list(current.accessToken);

    expect(items.map(({ status }) => status)).toEqual(['active', 'expired']);
    await test
      .revoke(current.accessToken, oldId)
      .expect(404)
      .expect('Content-Type', /problem\+json/);
  });

  it('sin access token las tres rutas responden 401', async () => {
    const test = setup();

    for (const pending of test.anonymous()) {
      await pending.expect(401).expect('Content-Type', /problem\+json/);
    }
  });

  it('dos "cerrar las demás" a la vez dejan una sesión abierta', async () => {
    const test = setup();
    const user = await createAccount();
    const first = await test.login('cliente@example.test');
    const second = await test.login('cliente@example.test');

    const responses = await Promise.all([
      test.revokeOthers(first.accessToken),
      test.revokeOthers(second.accessToken),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([204, 401]);
    const rows = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    expect(rows.filter(({ revokedAt }) => revokedAt === null)).toHaveLength(1);
  });

  it('cerrar una sesión corta su access token y su refresh en el momento', async () => {
    const test = setup();
    await createAccount();
    const phone = await test.login('cliente@example.test', firefoxLinux);
    const desktop = await test.login('cliente@example.test');
    const phoneId = (await test.list(phone.accessToken)).items[0]!.id;

    await test.revoke(desktop.accessToken, phoneId).expect(204);

    await test.probe(phone.accessToken).expect(401);
    await test.refresh(phone.cookie).expect(401);
    const { items } = await test.list(desktop.accessToken);
    expect(items.map(({ status }) => status)).toEqual(['active', 'closed']);
    await test.revoke(desktop.accessToken, phoneId).expect(404);
  });

  it('nadie ve ni cierra las sesiones de otra persona', async () => {
    const test = setup();
    await createAccount();
    await createAccount('otra@example.test');
    const mine = await test.login('cliente@example.test');
    const theirs = await test.login('otra@example.test');
    const theirId = (await test.list(theirs.accessToken)).items[0]!.id;

    expect((await test.list(mine.accessToken)).items.map(({ id }) => id)).not.toContain(theirId);
    await test.revoke(mine.accessToken, theirId).expect(404);
    await test.revokeOthers(mine.accessToken).expect(204);

    await test.probe(theirs.accessToken).expect(200);
  });

  it('cerrar las demás conserva la actual', async () => {
    const test = setup();
    await createAccount();
    const first = await test.login('cliente@example.test');
    const second = await test.login('cliente@example.test');
    const current = await test.login('cliente@example.test');

    await test.revokeOthers(current.accessToken).expect(204);

    await test.probe(current.accessToken).expect(200);
    await test.probe(first.accessToken).expect(401);
    await test.probe(second.accessToken).expect(401);
  });

  it('una renovación simultánea no revive la sesión cerrada', async () => {
    const test = setup();
    const user = await createAccount();
    const phone = await test.login('cliente@example.test', firefoxLinux);
    const desktop = await test.login('cliente@example.test');
    const phoneId = (await test.list(phone.accessToken)).items[0]!.id;

    const [refreshed, revoked] = await Promise.all([
      test.refresh(phone.cookie, firefoxLinux),
      test.revoke(desktop.accessToken, phoneId),
    ]);

    expect(revoked.status).toBe(204);
    expect([200, 401]).toContain(refreshed.status);
    if (refreshed.status === 200) await test.probe(issued(refreshed).accessToken).expect(401);

    const rows = await db.select().from(sessions).where(eq(sessions.userId, user.id));
    const family = rows.filter(({ familyId }) => familyId === phoneId);
    expect(family.every(({ revokedAt }) => revokedAt !== null)).toBe(true);
  });

  it('en una cuenta de demo cada visitante ve y cierra solo la suya', async () => {
    const test = setup({ demoMode: true });
    await createAccount(demoEmail);
    const visitor = await test.login(demoEmail, firefoxLinux);
    const other = await test.login(demoEmail);

    const { items, sharedAccount } = await test.list(other.accessToken);
    expect(sharedAccount).toBe(true);
    expect(items).toHaveLength(1);

    const visitorId = (await test.list(visitor.accessToken)).items[0]!.id;
    await test.revoke(other.accessToken, visitorId).expect(404);
    await test.revokeOthers(other.accessToken).expect(403);
    await test.probe(visitor.accessToken).expect(200);
  });
});
