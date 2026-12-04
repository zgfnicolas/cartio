import { sessionResponseSchema } from '@cartio/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { decodeJwt, decodeProtectedHeader } from 'jose';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { sessions, users, verificationTokens } from '../../src/db/schema/index.ts';
import { createAccessTokenService, type AccessTokenPrincipal } from '../../src/lib/access-token.ts';
import { hashPassword } from '../../src/lib/password-hasher.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthRouter, createAuthSessionsRouter } from '../../src/modules/auth/auth.routes.ts';
import { createAuthService } from '../../src/modules/auth/auth.service.ts';
import { createAuthSessionsRepository } from '../../src/modules/auth/auth-sessions.repository.ts';
import { createAuthSessionsService } from '../../src/modules/auth/auth-sessions.service.ts';
import { createOpaqueAuthToken, hashOpaqueAuthToken } from '../../src/modules/auth/auth-token.ts';
import { createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const requestLogs = vi.hoisted<string[]>(() => []);
vi.mock('../../src/logger.ts', async () => {
  const { default: pino } = await import('pino');
  return {
    logger: pino(
      { level: 'info' },
      {
        write: (line) => {
          requestLogs.push(line);
        },
      },
    ),
  };
});

const db = createDb(inject('databaseUrl'));
const email = 'cliente@example.test';
const password = 'frase para probar login';
const webOrigin = 'https://cartio.example.test';
const dayMs = 86_400_000;
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(password);
});

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE TABLE "verification_tokens", "sessions", "users" RESTART IDENTITY CASCADE`,
  );
});

afterAll(async () => db.$client.end());

function setup() {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const signAccessToken = vi.fn((principal: AccessTokenPrincipal) => tokens.sign(principal));
  const logger = { warn: vi.fn() };
  const service = createAuthSessionsService({
    repository: createAuthSessionsRepository(db),
    signAccessToken,
    refreshTokenTtlDays: 7,
    logger,
    now,
  });
  const auth = createAuthRouter({
    service: createAuthService({ repository: createAuthRepository(db), now }),
    mailer: { sendInBackground: vi.fn() },
    webOrigin,
  });
  auth.use(createAuthSessionsRouter({ service, webOrigin, now }));
  auth.get(
    '/principal-probe',
    requireAuth({
      verifyAccessToken: (accessToken) => tokens.verify(accessToken),
      async findActivePrincipal(userId) {
        const [user] = await db
          .select({ id: users.id, role: users.role, emailVerifiedAt: users.emailVerifiedAt })
          .from(users)
          .where(and(eq(users.id, userId), isNull(users.deactivatedAt)));
        return user
          ? { id: user.id, role: user.role, emailVerified: user.emailVerifiedAt !== null }
          : null;
      },
    }),
    (_req, res) => {
      res.status(204).end();
    },
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      auth,
    }),
  );
  const cookieRequest = (path: 'refresh' | 'logout', cookie?: string) => {
    const req = http.post(`/api/v1/auth/${path}`).set('Origin', webOrigin);
    return cookie === undefined ? req : req.set('Cookie', cookie);
  };

  return {
    clock,
    http,
    logger,
    signAccessToken,
    login: (input: object = { email, password }) => http.post('/api/v1/auth/login').send(input),
    refresh: (cookie?: string) => cookieRequest('refresh', cookie),
    logout: (cookie?: string) => cookieRequest('logout', cookie),
    principal: (accessToken: string) =>
      http.get('/api/v1/auth/principal-probe').set('Authorization', `Bearer ${accessToken}`),
  };
}

function setCookieHeader(response: Response): string {
  const header: unknown = response.headers['set-cookie'];
  if (!Array.isArray(header) || typeof header[0] !== 'string') {
    throw new Error('Falta Set-Cookie de la sesión');
  }
  return header[0];
}

function issuedSession(response: Response) {
  const { accessToken } = sessionResponseSchema.parse(response.body);
  const header = setCookieHeader(response);
  const cookie = header.split(';', 1)[0];
  const refreshToken = cookie?.match(/^__Secure-refresh=([A-Za-z0-9_-]{43})$/)?.[1];
  if (!cookie || !refreshToken) throw new Error('Falta el refresh en la cookie');
  return { accessToken, header, cookie, refreshToken };
}

async function findSession(refreshToken: string) {
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.refreshTokenHash, hashOpaqueAuthToken(refreshToken)));
  if (!session) throw new Error('Falta la sesión de prueba');
  return session;
}

describe('login, refresh y logout', () => {
  it('rnf01 emite un JWT de 15 minutos y un refresh opaco en una cookie segura', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    const response = await context.login({ email: ' CLIENTE@EXAMPLE.TEST ', password }).expect(200);
    const login = issuedSession(response);
    const claims = decodeJwt(login.accessToken);

    expect(decodeProtectedHeader(login.accessToken)).toMatchObject({ alg: 'HS256', typ: 'at+jwt' });
    expect(claims).toMatchObject({
      sub: user.id,
      iss: 'cartio-api',
      aud: 'cartio-web',
      role: 'customer',
      ev: false,
    });
    expect(claims.exp).toBe(Math.floor(context.clock.now().getTime() / 1000) + 900);
    for (const attribute of [
      'HttpOnly',
      'Secure',
      'SameSite=Strict',
      'Path=/api/v1/auth',
      'Max-Age=604800',
    ]) {
      expect(login.header).toContain(`; ${attribute}`);
    }
    expect(response.headers['cache-control']).toBe('no-store');
    expect(await findSession(login.refreshToken)).toMatchObject({
      userId: user.id,
      refreshTokenHash: hashOpaqueAuthToken(login.refreshToken),
      expiresAt: new Date(context.clock.now().getTime() + 7 * dayMs),
      usedAt: null,
      revokedAt: null,
    });
  });

  it('rn23 usa el mismo 401 para contraseña incorrecta, email inexistente y usuario dado de baja', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const inactiveEmail = 'baja@example.test';
    await createUser(db, {
      email: inactiveEmail,
      passwordHash,
      deactivatedAt: context.clock.now(),
    });

    for (const input of [
      { email, password: 'incorrecta' },
      { email: 'inexistente@example.test', password },
      { email: inactiveEmail, password },
    ]) {
      const response = await context
        .login(input)
        .expect(401)
        .expect('Content-Type', /problem\+json/);
      expect(response.body).toMatchObject({
        code: 'invalid_credentials',
        title: 'Email o contraseña incorrectos',
      });
      expect(response.headers['set-cookie']).toBeUndefined();
    }
    await context
      .login({ email })
      .expect(400)
      .expect('Content-Type', /problem\+json/);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it('rnf01 conserva el vencimiento absoluto al rotar y revoca solo la familia reutilizada', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    const first = issuedSession(await context.login().expect(200));
    const otherDevice = issuedSession(await context.login().expect(200));
    context.clock.advance(dayMs);
    const next = issuedSession(await context.refresh(first.cookie).expect(200));

    expect(next.refreshToken).not.toBe(first.refreshToken);
    expect(next.header).toContain('; Max-Age=518400');
    const previousRow = await findSession(first.refreshToken);
    expect(previousRow.usedAt).toEqual(context.clock.now());
    expect(await findSession(next.refreshToken)).toMatchObject({
      familyId: previousRow.familyId,
      expiresAt: previousRow.expiresAt,
    });

    await context
      .refresh(first.cookie)
      .expect(401)
      .expect('Content-Type', /problem\+json/);
    expect((await findSession(next.refreshToken)).revokedAt).toEqual(context.clock.now());
    expect((await findSession(otherDevice.refreshToken)).revokedAt).toBeNull();
    await context.refresh(next.cookie).expect(401);
    await context.refresh(otherDevice.cookie).expect(200);
    expect(context.logger.warn).toHaveBeenCalledExactlyOnceWith(
      { event: 'refresh_reused', userId: user.id },
      expect.any(String),
    );
  });

  it('rnf01 dos refresh simultáneos rotan una vez y dejan revocado al sucesor', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const first = issuedSession(await context.login().expect(200));

    const responses = await Promise.all([
      context.refresh(first.cookie),
      context.refresh(first.cookie),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 401]);
    const success = responses.find((response) => response.status === 200);
    if (!success) throw new Error('Falta la rotación exitosa');
    const next = issuedSession(success);
    expect(await db.select().from(sessions)).toHaveLength(2);
    await context.refresh(next.cookie).expect(401);
  });

  it('rnf01 rechaza el refresh al llegar al vencimiento original', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const login = issuedSession(await context.login().expect(200));
    context.clock.advance(7 * dayMs);

    await context
      .refresh(login.cookie)
      .expect(401)
      .expect('Content-Type', /problem\+json/);
    expect((await findSession(login.refreshToken)).usedAt).toBeNull();
  });

  it('rechaza un refresh sin cookie o con cookie inválida, sin registrar su valor', async () => {
    const context = setup();
    const invalidCookie = 'valor-secreto-de-prueba-que-no-se-debe-registrar';
    requestLogs.length = 0;

    const absent = await context
      .refresh()
      .expect(401)
      .expect('Content-Type', /problem\+json/);
    const malformed = await context
      .refresh(`__Secure-refresh=${invalidCookie}`)
      .expect(401)
      .expect('Content-Type', /problem\+json/);
    const expected = { code: 'unauthenticated', title: 'Iniciá sesión para continuar' };
    expect(absent.body).toMatchObject(expected);
    expect(malformed.body).toMatchObject(expected);
    expect(malformed.text).not.toContain(invalidCookie);
    const logs = requestLogs.join('\n');
    expect(logs).toContain('"code":"unauthenticated"');
    expect(logs).not.toContain(invalidCookie);
  });

  it('cierra la sesión, borra la cookie con sus atributos y admite repetir el logout', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const login = issuedSession(await context.login().expect(200));

    const response = await context.logout(login.cookie).expect(204);
    const cleared = setCookieHeader(response);
    expect(cleared).toMatch(/^__Secure-refresh=;/);
    for (const attribute of [
      'HttpOnly',
      'Secure',
      'SameSite=Strict',
      'Path=/api/v1/auth',
      'Expires=Thu, 01 Jan 1970',
    ]) {
      expect(cleared).toContain(`; ${attribute}`);
    }
    await context.logout(login.cookie).expect(204);
    await context.logout().expect(204);
    await context.refresh(login.cookie).expect(401);
    expect((await findSession(login.refreshToken)).revokedAt).toEqual(context.clock.now());
  });

  it('protege refresh y logout de otros orígenes antes de tocar la sesión', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const login = issuedSession(await context.login().expect(200));

    await context
      .refresh(login.cookie)
      .set('Origin', 'https://otro.example.test')
      .expect(403)
      .expect('Content-Type', /problem\+json/);
    await context
      .logout(login.cookie)
      .set('Sec-Fetch-Site', 'cross-site')
      .expect(403)
      .expect('Content-Type', /problem\+json/);
    expect(await findSession(login.refreshToken)).toMatchObject({ usedAt: null, revokedAt: null });
    await context
      .refresh(login.cookie)
      .set('Origin', 'https://preview.example.test')
      .set('Sec-Fetch-Site', 'same-origin')
      .expect(200);
  });

  it('rn23 rechaza el refresh y el JWT vigente después de la baja del usuario', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    const login = issuedSession(await context.login().expect(200));
    await context.principal(login.accessToken).expect(204);
    await db.update(users).set({ deactivatedAt: context.clock.now() }).where(eq(users.id, user.id));

    await context
      .refresh(login.cookie)
      .expect(401)
      .expect('Content-Type', /problem\+json/);
    await context
      .principal(login.accessToken)
      .expect(401)
      .expect('Content-Type', /problem\+json/);
  });

  it('rn22 un refresh concurrente con la verificación de email no deja una sesión activa', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    const login = issuedSession(await context.login().expect(200));
    const token = createOpaqueAuthToken();
    await db.insert(verificationTokens).values({
      userId: user.id,
      type: 'email_verification',
      tokenHash: hashOpaqueAuthToken(token),
      createdAt: context.clock.now(),
      expiresAt: new Date(context.clock.now().getTime() + dayMs),
    });

    const [refresh] = await Promise.all([
      context.refresh(login.cookie),
      context.http
        .post('/api/v1/auth/verify-email')
        .send({ token, newPassword: 'nueva frase elegida' })
        .expect(204),
    ]);
    expect([200, 401]).toContain(refresh.status);
    if (refresh.status === 200) await context.refresh(issuedSession(refresh).cookie).expect(401);
    expect(
      await db
        .select()
        .from(sessions)
        .where(and(eq(sessions.userId, user.id), isNull(sessions.revokedAt))),
    ).toHaveLength(0);
    await context.principal(login.accessToken).expect(401);
  });

  it('revierte el consumo del refresh si falla la firma del access token', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const login = issuedSession(await context.login().expect(200));
    context.signAccessToken.mockRejectedValueOnce(new Error('Firma no disponible en esta prueba'));

    await context
      .refresh(login.cookie)
      .expect(500)
      .expect('Content-Type', /problem\+json/);
    expect(await db.select().from(sessions)).toHaveLength(1);
    expect((await findSession(login.refreshToken)).usedAt).toBeNull();
    await context.refresh(login.cookie).expect(200);
  });
});
