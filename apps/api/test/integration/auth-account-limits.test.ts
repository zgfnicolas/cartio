import {
  forgotPasswordResponseSchema,
  registerResponseSchema,
  sessionResponseSchema,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { users, verificationTokens } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { createMailer } from '../../src/lib/mail/mailer.ts';
import type { MailMessage } from '../../src/lib/mail/transports.ts';
import { hashPassword, type verifyPassword } from '../../src/lib/password-hasher.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAccountRateLimits } from '../../src/modules/auth/auth-rate-limits.ts';
import { createAuthSessionsRepository } from '../../src/modules/auth/auth-sessions.repository.ts';
import { createAuthSessionsService } from '../../src/modules/auth/auth-sessions.service.ts';
import { hashOpaqueAuthToken } from '../../src/modules/auth/auth-token.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthRouter, createAuthSessionsRouter } from '../../src/modules/auth/auth.routes.ts';
import { createAuthService } from '../../src/modules/auth/auth.service.ts';
import { createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const webOrigin = 'https://cartio.example.test';
const ip = '192.0.2.1';
const otherIp = '192.0.2.2';
const email = 'cliente@example.test';
const unknownEmail = 'desconocido@example.test';
const password = 'una frase segura de prueba';
const registration = { name: 'Cliente de prueba', email, password, termsAccepted: true };
const hourMs = 3_600_000;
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

function setup(comparePassword?: typeof verifyPassword) {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const repository = createAuthRepository(db, now);
  const authService = createAuthService({ repository, now });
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
  const auth = createAuthRouter({
    service: authService,
    mailer,
    webOrigin,
    rateLimits,
    authenticate: requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => repository.findActivePrincipal(userId, claims),
    }),
  });
  auth.use(
    createAuthSessionsRouter({
      service: createAuthSessionsService({
        repository: createAuthSessionsRepository(db),
        signAccessToken: (principal) => tokens.sign(principal),
        refreshTokenTtlDays: 7,
        logger,
        now,
        ...(comparePassword && { verifyPassword: comparePassword }),
      }),
      webOrigin,
      rateLimits,
      now,
    }),
  );
  const http = request(
    createApp({
      // Simula una conexión que llega al servidor desde un proxy de confianza.
      env: { TRUST_PROXY_HOPS: 1, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      auth,
    }),
  );
  const post = (action: string, address = ip) =>
    http.post(`/api/v1/auth/${action}`).set('X-Forwarded-For', address);

  return {
    authService,
    clock,
    deliveries,
    mailer,
    tokenFor: (user: Pick<typeof users.$inferSelect, 'id' | 'role' | 'emailVerifiedAt'>) =>
      tokens.sign({
        userId: user.id,
        role: user.role,
        emailVerified: user.emailVerifiedAt !== null,
      }),
    register: (input = registration, address = ip) => post('register', address).send(input),
    login: (input: { email: string; password: string }, address = ip) =>
      post('login', address).send(input),
    resend: (accessToken?: string, address = ip) => {
      const attempt = post('resend-verification', address);
      return accessToken ? attempt.set('Authorization', `Bearer ${accessToken}`) : attempt;
    },
    verify: (token: string) =>
      post('verify-email').send({ token, newPassword: 'nueva frase elegida' }),
    forgot: (addressedEmail: string, address = ip) =>
      post('forgot-password', address).send({ email: addressedEmail }),
    reset: (token: string, newPassword: string, userAgent = 'curl/8.0') =>
      post('reset-password').set('User-Agent', userAgent).send({ token, newPassword }),
    refresh: (cookie: string) => post('refresh').set('Origin', webOrigin).set('Cookie', cookie),
  };
}

function tokenFromMail(mail: MailMessage | undefined): string {
  const token = mail?.text.match(/#token=([A-Za-z0-9_-]{43})/)?.[1];
  if (!token) throw new Error('Falta el token en el correo de prueba');
  return token;
}

const chromeAndroid =
  'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';

describe('recuperación y bienvenida del dueño', () => {
  it('rnf08 no distingue cuentas y aplica los límites propios por email e IP', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const known = await context.forgot(email).expect(202);
    const unknown = await context.forgot(unknownEmail).expect(202);
    expect(forgotPasswordResponseSchema.parse(known.body)).toEqual(
      forgotPasswordResponseSchema.parse(unknown.body),
    );
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(1);
    await context.forgot(unknownEmail).expect(202);
    await context.forgot(unknownEmail).expect(202);
    expectRateProblem(
      await context.forgot(' DESCONOCIDO@EXAMPLE.TEST ', otherIp).expect(429),
      3600,
    );
    for (let index = 0; index < 6; index += 1)
      await context.forgot(`ausente${index}@example.test`).expect(202);
    expectRateProblem(await context.forgot('otro@example.test').expect(429), 3600);
  });

  it('rn22 consume un solo enlace vigente y corta refresh y JWT anteriores', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    const legacyToken = await context.tokenFor(user);
    const login = await context.login({ email, password }).expect(200);
    const cookieHeader: unknown = login.headers['set-cookie'];
    if (!Array.isArray(cookieHeader) || typeof cookieHeader[0] !== 'string') {
      throw new Error('Falta la cookie de sesión');
    }
    const [cookie] = cookieHeader[0].split(';');
    if (!cookie) throw new Error('La cookie de sesión está vacía');
    const { accessToken } = sessionResponseSchema.parse(login.body);
    await context.resend(accessToken).expect(202);
    await context.forgot(email).expect(202);
    await context.forgot(email).expect(202);
    await context.mailer.drain();
    const recoveries = context.deliveries.slice(-2).map(tokenFromMail);
    const newPassword = 'contraseña recuperada de prueba';
    const results = await Promise.all(
      recoveries.map((token) => context.reset(token, newPassword, chromeAndroid)),
    );
    expect(results.map((result) => result.status).sort()).toEqual([204, 400]);
    // #433: un solo cambio confirmado, un solo aviso, sin token ni enlace de recuperación.
    await context.mailer.drain();
    const notices = context.deliveries.filter(
      (delivery) => delivery.subject === 'Cambiaste tu contraseña de Cartio',
    );
    expect(notices).toHaveLength(1);
    expect(notices[0]?.to).toBe(email);
    expect(notices[0]?.text).toContain('Dispositivo: Chrome en Android');
    expect(notices[0]?.text).toContain('Sesiones: Cerramos todas tus sesiones');
    expect(notices[0]?.text).not.toContain('#token=');
    await context.refresh(cookie).expect(401);
    await context.resend(accessToken).expect(401);
    await context.resend(legacyToken).expect(401);
    await context.login({ email, password }).expect(401);
    const renewed = await context.login({ email, password: newPassword }).expect(200);
    await context.resend(sessionResponseSchema.parse(renewed.body).accessToken).expect(202);
  });

  it('rn20 y rn22 distinguen bienvenida de recuperación y respetan ambos vencimientos', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    const welcome = await context.authService.prepareOwnerWelcome(user.id, 'Café Cartio');
    if (welcome?.kind !== 'owner_welcome') throw new Error('Falta el enlace de bienvenida');
    await context.forgot(email).expect(202);
    await context.mailer.drain();
    const recovery = tokenFromMail(context.deliveries[0]);
    await context.verify(recovery).expect(400);
    await context.reset(welcome.token, 'nueva contraseña de prueba').expect(400);
    context.clock.advance(hourMs);
    await context.reset(recovery, 'nueva contraseña de prueba').expect(400);
    const olderWelcome = await context.authService.prepareOwnerWelcome(user.id, 'Café Cartio');
    if (olderWelcome?.kind !== 'owner_welcome') throw new Error('Falta el segundo enlace');
    context.clock.advance(23 * hourMs);
    await context.verify(welcome.token).expect(400);
    await context.verify(olderWelcome.token).expect(204);
    await context.verify(olderWelcome.token).expect(400);
    await expect(
      context.authService.prepareOwnerWelcome(user.id, 'Café Cartio'),
    ).resolves.toBeNull();
    const [verified] = await db.select().from(users).where(eq(users.id, user.id));
    expect(verified?.emailVerifiedAt).toEqual(context.clock.now());
  });

  it('rn23 no permite recuperar una cuenta dada de baja aunque tuviera un enlace vigente', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash });
    const active = await context.forgot(email).expect(202);
    await context.mailer.drain();
    const token = tokenFromMail(context.deliveries[0]);
    await db.update(users).set({ deactivatedAt: context.clock.now() }).where(eq(users.id, user.id));
    const inactive = await context.forgot(email).expect(202);
    expect(inactive.body).toEqual(active.body);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(1);
    await context.reset(token, 'nueva contraseña de prueba').expect(400);
  });
});

function expectRateProblem(response: Response, seconds: number): void {
  expect(response.headers['content-type']).toMatch(/problem\+json/);
  expect(response.headers['retry-after']).toBe(String(seconds));
  expect(response.body).toMatchObject({ status: 429, code: 'rate_limited' });
}

describe('límites y anti-enumeración de la cuenta', () => {
  it('rnf08 y hu01 el registro responde igual por email y frena el sexto pedido por IP', async () => {
    const context = setup();
    const first = await context.register().expect(202);
    const duplicate = await context
      .register({ ...registration, email: ' CLIENTE@EXAMPLE.TEST ' })
      .expect(202);
    expect(registerResponseSchema.parse(duplicate.body)).toEqual(
      registerResponseSchema.parse(first.body),
    );

    for (let count = 0; count < 3; count += 1) await context.register().expect(202);
    expectRateProblem(
      await context.register({ ...registration, email: unknownEmail }).expect(429),
      3600,
    );
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(5);
    expect(await db.select().from(users)).toHaveLength(1);

    context.clock.advance(hourMs);
    await context.register({ ...registration, email: unknownEmail }).expect(202);
    await context.mailer.drain();
  });

  it('rnf08 el login aplica el cupo por IP y email incluso si el email no existe', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    const incorrect = { email, password: 'contraseña incorrecta' };
    const unknown = { ...incorrect, email: unknownEmail };
    const expected = {
      status: 401,
      code: 'invalid_credentials',
      title: 'Email o contraseña incorrectos',
    };
    expect((await context.login(incorrect, otherIp).expect(401)).body).toMatchObject(expected);

    for (let count = 0; count < 5; count += 1) {
      expect((await context.login(unknown).expect(401)).body).toMatchObject(expected);
    }
    expectRateProblem(
      await context.login({ ...unknown, email: ' DESCONOCIDO@EXAMPLE.TEST ' }, otherIp).expect(429),
      900,
    );
    expectRateProblem(await context.login(incorrect).expect(429), 900);

    context.clock.advance(15 * 60_000);
    await context.login(unknown).expect(401);
  });

  it('rnf08 los logins exitosos no consumen el cupo de fallos', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash });
    for (let count = 0; count < 6; count += 1) await context.login({ email, password }).expect(200);
    for (let count = 0; count < 5; count += 1)
      await context.login({ email, password: 'incorrecta' }).expect(401);
    expectRateProblem(await context.login({ email, password }).expect(429), 900);
  });

  it('rnf08 reserva el cupo de logins simultáneos antes de verificar las credenciales', async () => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    const compare = vi.fn<typeof verifyPassword>(() => promise);
    const context = setup(compare);
    const input = { email: unknownEmail, password: 'incorrecta' };
    const requests = Array.from({ length: 5 }, () => context.login(input).expect(401).then());

    try {
      await vi.waitFor(() => expect(compare).toHaveBeenCalledTimes(5), { timeout: 5000 });
      expectRateProblem(await context.login(input).expect(429), 900);
      expect(compare).toHaveBeenCalledTimes(5);
    } finally {
      resolve(false);
      await Promise.all(requests);
    }
    expectRateProblem(await context.login(input).expect(429), 900);
  });

  it('rn22 reenvía solo al usuario autenticado y devuelve el mismo 202 si ya verificó', async () => {
    const context = setup();
    const customer = await createUser(db, { email, passwordHash });
    const verified = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const admin = await createUser(db, { role: 'admin' });
    const token = await context.tokenFor(customer);

    await context
      .resend()
      .expect(401)
      .expect('Content-Type', /problem\+json/);
    await context
      .resend(await context.tokenFor(admin))
      .expect(403)
      .expect('Content-Type', /problem\+json/);
    await context
      .resend(token)
      .send({ email: verified.email })
      .expect(400)
      .expect('Content-Type', /problem\+json/);

    const eligible = await context.resend(token).expect(202);
    const noMail = await context.resend(await context.tokenFor(verified)).expect(202);
    expect(registerResponseSchema.parse(eligible.body)).toEqual(
      registerResponseSchema.parse(noMail.body),
    );
    await context.mailer.drain();
    expect(context.deliveries.map((mail) => mail.to)).toEqual([email]);
    const sentToken = context.deliveries[0]?.text.match(/#token=([A-Za-z0-9_-]+)/)?.[1];
    if (!sentToken) throw new Error('Falta el enlace de verificación');
    expect(
      await db.select().from(verificationTokens).where(eq(verificationTokens.userId, customer.id)),
    ).toMatchObject([
      {
        type: 'email_verification',
        tokenHash: hashOpaqueAuthToken(sentToken),
        expiresAt: new Date(context.clock.now().getTime() + 24 * hourMs),
        usedAt: null,
      },
    ]);
    await context.verify(sentToken).expect(204);
    await context.resend(token).expect(401);
  });

  it('rnf08 limita el reenvío por email aunque cambie la IP', async () => {
    const context = setup();
    const customer = await createUser(db);
    const token = await context.tokenFor(customer);
    for (let count = 0; count < 3; count += 1) await context.resend(token).expect(202);
    expectRateProblem(await context.resend(token, otherIp).expect(429), 3600);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(3);

    context.clock.advance(hourMs);
    await context.resend(await context.tokenFor(customer)).expect(202);
    await context.mailer.drain();
  });

  it('rnf08 limita el reenvío a diez por IP aunque cambie el usuario', async () => {
    const context = setup();
    for (let count = 0; count < 10; count += 1) {
      await context.resend(await context.tokenFor(await createUser(db))).expect(202);
    }
    const otherToken = await context.tokenFor(await createUser(db));
    expectRateProblem(await context.resend(otherToken).expect(429), 3600);
    await context.resend(otherToken, otherIp).expect(202);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(11);
  });
});

it.runIf(process.env.CARTIO_AUTH_TIMING_SAMPLE === '1')(
  'mide percentiles de latencia de los casos de anti-enumeración',
  async () => {
    const context = setup();
    const customer = await createUser(db, { email, passwordHash });
    const verified = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const samples = new Map<string, number[]>();

    for (let round = 0; round < 26; round += 1) {
      context.clock.advance(hourMs);
      const customerToken = await context.tokenFor(customer);
      const verifiedToken = await context.tokenFor(verified);
      const cases: [string, () => PromiseLike<Response>][] = [
        [
          'registroNuevo',
          () =>
            context.register({ ...registration, email: `nuevo${round}@example.test` }).expect(202),
        ],
        ['registroExistente', () => context.register().expect(202)],
        [
          'loginInexistente',
          () => context.login({ email: unknownEmail, password: 'incorrecta' }).expect(401),
        ],
        ['loginIncorrecto', () => context.login({ email, password: 'incorrecta' }).expect(401)],
        ['reenvioSinVerificar', () => context.resend(customerToken).expect(202)],
        ['reenvioVerificado', () => context.resend(verifiedToken).expect(202)],
      ];
      if (round % 2 === 1) cases.reverse();
      for (const [label, run] of cases) {
        const start = performance.now();
        await run();
        const duration = performance.now() - start;
        if (round < 6) continue;
        const values = samples.get(label) ?? [];
        values.push(duration);
        samples.set(label, values);
      }
    }
    await context.mailer.drain();
    const report = Array.from(samples, ([label, values]) => {
      const sorted = values.toSorted((a, b) => a - b);
      const percentile = (part: number) =>
        Number(sorted.at(Math.ceil(part * sorted.length) - 1)?.toFixed(2));
      return { label, n: sorted.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95) };
    });
    expect(report).toHaveLength(6);
    console.info('Muestra de latencia local (#37):', JSON.stringify(report));
  },
);
