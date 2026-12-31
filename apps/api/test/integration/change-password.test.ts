import { profileResponseSchema, sessionResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { users, verificationTokens } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { createMailer } from '../../src/lib/mail/mailer.ts';
import type { MailMessage } from '../../src/lib/mail/transports.ts';
import { hashPassword, verifyPassword } from '../../src/lib/password-hasher.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createProfileRepository } from '../../src/modules/auth/auth-profile.repository.ts';
import { createProfileRouter } from '../../src/modules/auth/auth-profile.routes.ts';
import { createProfileService } from '../../src/modules/auth/auth-profile.service.ts';
import { createPasswordRepository } from '../../src/modules/auth/auth-password.repository.ts';
import { createPasswordRouter } from '../../src/modules/auth/auth-password.routes.ts';
import { createPasswordService } from '../../src/modules/auth/auth-password.service.ts';
import { createAccountRateLimits } from '../../src/modules/auth/auth-rate-limits.ts';
import { createAuthSessionsRepository } from '../../src/modules/auth/auth-sessions.repository.ts';
import { createAuthSessionsService } from '../../src/modules/auth/auth-sessions.service.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthRouter, createAuthSessionsRouter } from '../../src/modules/auth/auth.routes.ts';
import { createAuthService } from '../../src/modules/auth/auth.service.ts';
import { createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const webOrigin = 'https://cartio.example.test';
const email = 'ana@example.test';
const demoEmail = 'ana@cartio-demo.invalid';
const password = 'una frase actual de prueba';
const newPassword = 'una frase nueva de prueba';
const hourMs = 3_600_000;
const chromeAndroid =
  'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';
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

function setup({ demoMode = false } = {}) {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const rateLimits = createAccountRateLimits({ now: () => now().getTime() });
  const deliveries: MailMessage[] = [];
  const logger = { info: vi.fn(), warn: vi.fn() };
  const mailer = createMailer({
    logger,
    now,
    transport: {
      name: 'smtp',
      send(mail) {
        deliveries.push(mail);
        return Promise.resolve();
      },
    },
  });
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const auth = createAuthRouter({
    service: createAuthService({ repository: authRepository, now }),
    mailer,
    webOrigin,
    rateLimits,
  });
  auth.use(
    createAuthSessionsRouter({
      service: createAuthSessionsService({
        repository: createAuthSessionsRepository(db),
        signAccessToken: (principal) => tokens.sign(principal),
        refreshTokenTtlDays: 7,
        logger,
        now,
        demoMode,
      }),
      webOrigin,
      rateLimits,
      now,
    }),
  );
  const profile = createProfileRouter({
    service: createProfileService({
      repository: createProfileRepository(db),
      storage: {
        createSignedUpload: () => Promise.reject(new Error('sin storage')),
        verifyUploadedImage: () => Promise.reject(new Error('sin storage')),
        remove: () => Promise.resolve(),
        publicUrl: (path) => `https://storage.example.test/${path}`,
      },
      consumePhotoQuota: () => undefined,
      logger,
      demoMode,
    }),
    authenticate,
  });
  profile.use(
    createPasswordRouter({
      service: createPasswordService({
        repository: createPasswordRepository(db),
        now,
        demoMode,
      }),
      mailer,
      webOrigin,
      businessTimeZone: 'America/Argentina/Buenos_Aires',
      rateLimits,
      authenticate,
    }),
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 1, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      auth,
      profile,
    }),
  );

  async function signIn(loginEmail = email, device = 'curl/8.0') {
    const login = await http
      .post('/api/v1/auth/login')
      .set('X-Forwarded-For', '192.0.2.1')
      .set('User-Agent', device)
      .send({ email: loginEmail, password })
      .expect(200);
    const header: unknown = login.headers['set-cookie'];
    const cookie = Array.isArray(header) ? String(header[0]).split(';')[0] : undefined;
    if (!cookie) throw new Error('Falta la cookie de sesión');
    return {
      cookie,
      accessToken: sessionResponseSchema.parse(login.body).accessToken,
    };
  }

  return {
    clock,
    deliveries,
    mailer,
    signIn,
    me: (accessToken: string) =>
      http.get('/api/v1/me').set('Authorization', `Bearer ${accessToken}`),
    refresh: (cookie: string) =>
      http.post('/api/v1/auth/refresh').set('Origin', webOrigin).set('Cookie', cookie),
    change: (
      accessToken: string | undefined,
      body: object = {
        currentPassword: password,
        newPassword,
        signOutOtherSessions: true,
      },
      userAgent = chromeAndroid,
    ) => {
      const attempt = http.post('/api/v1/me/password').set('User-Agent', userAgent).send(body);
      return accessToken ? attempt.set('Authorization', `Bearer ${accessToken}`) : attempt;
    },
    login: (loginEmail: string, loginPassword: string) =>
      http
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', '192.0.2.9')
        .send({ email: loginEmail, password: loginPassword }),
  };
}

function expectProblem(response: Response, status: number, code: string): void {
  expect(response.headers['content-type']).toMatch(/problem\+json/);
  expect(response.body).toMatchObject({ status, code });
}

describe('cambio de contraseña con sesión (RN-46)', () => {
  it('rn46 cambia la contraseña, anula las recuperaciones y manda un solo aviso', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    await db.insert(verificationTokens).values({
      userId: user.id,
      type: 'password_reset',
      tokenHash: 'a'.repeat(64),
      expiresAt: new Date(context.clock.now().getTime() + hourMs),
    });
    const { accessToken } = await context.signIn();

    await context.change(accessToken).expect(204);
    await context.mailer.drain();

    const [stored] = await db.select().from(users).where(eq(users.id, user.id));
    await expect(verifyPassword(stored?.passwordHash ?? '', newPassword)).resolves.toBe(true);
    await expect(verifyPassword(stored?.passwordHash ?? '', password)).resolves.toBe(false);
    await context.login(email, newPassword).expect(200);
    await context.login(email, password).expect(401);
    expect(await db.select().from(verificationTokens)).toMatchObject([
      { usedAt: context.clock.now() },
    ]);
    expect(context.deliveries).toHaveLength(1);
    expect(context.deliveries[0]).toMatchObject({
      to: email,
      subject: 'Cambiaste tu contraseña de Cartio',
    });
    expect(context.deliveries[0]?.text).toContain('Dispositivo: Chrome en Android');
    expect(context.deliveries[0]?.text).toContain('Sesiones: Cerramos tus otras sesiones');
    expect(context.deliveries[0]?.text).not.toContain('#token=');
  });

  it('rn46 cierra las otras sesiones y conserva la actual cuando se pide', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const current = await context.signIn(email, 'Chrome/140 (Windows NT 10.0)');
    const other = await context.signIn(email, 'Firefox/140 (X11; Linux)');

    await context.change(current.accessToken).expect(204);

    await context.me(current.accessToken).expect(200);
    await context.me(other.accessToken).expect(401);
    await context.refresh(other.cookie).expect(401);
    await context.refresh(current.cookie).expect(200);
  });

  it('rn46 deja abiertas las otras sesiones cuando no se pide y el aviso lo dice', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const current = await context.signIn();
    const other = await context.signIn();

    await context
      .change(current.accessToken, {
        currentPassword: password,
        newPassword,
        signOutOtherSessions: false,
      })
      .expect(204);
    await context.mailer.drain();

    await context.me(other.accessToken).expect(200);
    await context.refresh(other.cookie).expect(200);
    expect(context.deliveries[0]?.text).toContain('Tus otras sesiones siguen abiertas');
  });

  it('rn46 con una contraseña actual incorrecta responde 403 y no cambia ni avisa', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    const { accessToken } = await context.signIn();

    expectProblem(
      await context
        .change(accessToken, {
          currentPassword: 'otra frase equivocada',
          newPassword,
          signOutOtherSessions: true,
        })
        .expect(403),
      403,
      'invalid_password',
    );
    await context.mailer.drain();

    const [stored] = await db.select().from(users).where(eq(users.id, user.id));
    expect(stored?.passwordHash).toBe(passwordHash);
    expect(context.deliveries).toHaveLength(0);
  });

  it('rn46 rechaza una nueva igual a la actual y una inválida o con campos de más', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const { accessToken } = await context.signIn();

    expectProblem(
      await context
        .change(accessToken, {
          currentPassword: password,
          newPassword: password,
          signOutOtherSessions: true,
        })
        .expect(400),
      400,
      'password_unchanged',
    );
    for (const body of [
      { currentPassword: password, newPassword: 'corta', signOutOtherSessions: true },
      { currentPassword: password, newPassword, signOutOtherSessions: true, extra: 1 },
      { currentPassword: password, newPassword },
    ]) {
      expect((await context.change(accessToken, body).expect(400)).headers['content-type']).toMatch(
        /problem\+json/,
      );
    }
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(0);
  });

  it('rn46 sin sesión responde 401', async () => {
    const context = setup();
    expectProblem(await context.change(undefined).expect(401), 401, 'unauthenticated');
  });

  it('rnf08 frena el sexto intento en 15 minutos y lo libera después', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const { accessToken } = await context.signIn();
    const wrong = { currentPassword: 'equivocada', newPassword, signOutOtherSessions: true };

    for (let count = 0; count < 5; count += 1) {
      await context.change(accessToken, wrong).expect(403);
    }
    const blocked = await context.change(accessToken, wrong).expect(429);
    expect(blocked.headers['retry-after']).toBe('900');
    expectProblem(blocked, 429, 'rate_limited');

    // El access token dura 15 minutos: pasada la espera hay que ingresar de nuevo.
    context.clock.advance(15 * 60_000);
    await context.change((await context.signIn()).accessToken).expect(204);
  });

  it('rn46 también la cambia quien tiene el email sin verificar', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    const { accessToken } = await context.signIn();
    await context.change(accessToken).expect(204);
  });

  it('rn46 bloquea las cuentas de demo con el modo demo activo y el perfil trae sharedAccount', async () => {
    const context = setup({ demoMode: true });
    await createUser(db, { email: demoEmail, passwordHash });
    const { accessToken } = await context.signIn(demoEmail);

    const profile = await context.me(accessToken).expect(200);
    expect(profileResponseSchema.parse(profile.body).sharedAccount).toBe(true);
    expectProblem(await context.change(accessToken).expect(403), 403, 'demo_account_locked');
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(0);
  });

  it('rn46 con el modo demo apagado una cuenta con ese email la cambia y no es compartida', async () => {
    const context = setup({ demoMode: false });
    await createUser(db, { email: demoEmail, passwordHash });
    const { accessToken } = await context.signIn(demoEmail);

    const profile = await context.me(accessToken).expect(200);
    expect(profileResponseSchema.parse(profile.body).sharedAccount).toBe(false);
    await context.change(accessToken).expect(204);
  });

  it('rn46 dos cambios simultáneos con la misma actual dejan una sola contraseña nueva', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    const { accessToken } = await context.signIn();
    const other = {
      currentPassword: password,
      newPassword: `${newPassword} B`,
      signOutOtherSessions: false,
    };

    const results = await Promise.all([
      context.change(accessToken),
      context.change(accessToken, other),
    ]);

    expect(results.map((response) => response.status).sort()).toEqual([204, 403]);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(1);
    const [stored] = await db.select().from(users).where(eq(users.id, user.id));
    expect(stored?.passwordHash).not.toBe(passwordHash);
  });
});
