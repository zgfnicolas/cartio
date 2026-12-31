import {
  forgotPasswordResponseSchema,
  registerResponseSchema,
  verifyEmailResponseSchema,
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
const registration = { name: 'Cliente de prueba', email, termsAccepted: true };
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
  // Ruta autenticada de prueba: comprueba que un access token anterior deja de servir (RN-22).
  auth.get(
    '/principal-probe',
    requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => repository.findActivePrincipal(userId, claims),
    }),
    (_req, res) => {
      res.status(204).end();
    },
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
    post,
    probe: (accessToken: string) =>
      http.get('/api/v1/auth/principal-probe').set('Authorization', `Bearer ${accessToken}`),
    clock,
    deliveries,
    mailer,
    register: (input = registration, address = ip) => post('register', address).send(input),
    login: (input: { email: string; password: string }, address = ip) =>
      post('login', address).send(input),
    resend: (addressedEmail: string, address = ip) =>
      post('resend-verification', address).send({ email: addressedEmail }),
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
    await createUser(db, { email, passwordHash });
    const login = await context.login({ email, password }).expect(200);
    const cookieHeader: unknown = login.headers['set-cookie'];
    if (!Array.isArray(cookieHeader) || typeof cookieHeader[0] !== 'string') {
      throw new Error('Falta la cookie de sesión');
    }
    const [cookie] = cookieHeader[0].split(';');
    if (!cookie) throw new Error('La cookie de sesión está vacía');
    const { accessToken } = sessionResponseSchema.parse(login.body);
    await context.probe(accessToken).expect(204);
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
    await context.probe(accessToken).expect(401);
    await context.login({ email, password }).expect(401);
    await context.login({ email, password: newPassword }).expect(200);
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
    await context.verify(olderWelcome.token).expect(200);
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
    // Todo registro gasta el cupo por email (3/h): el alta y dos reenvíos; el resto no manda nada.
    expect(context.deliveries).toHaveLength(3);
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

  it('rn22 el reenvío es público, devuelve el mismo 202 exista o no la cuenta y solo manda a la pendiente', async () => {
    const context = setup();
    const customer = await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    const verified = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: null });

    await context
      .post('resend-verification')
      .send({})
      .expect(400)
      .expect('Content-Type', /problem\+json/);
    await context
      .post('resend-verification')
      .send({ email: 'sin-arroba' })
      .expect(400)
      .expect('Content-Type', /problem\+json/);

    const eligible = await context.resend(` ${email.toUpperCase()} `).expect(202);
    const noMails = [verified.email, admin.email, unknownEmail];
    for (const addressed of noMails) {
      const response = await context.resend(addressed).expect(202);
      expect(registerResponseSchema.parse(response.body)).toEqual(
        registerResponseSchema.parse(eligible.body),
      );
    }
    await context.mailer.drain();
    expect(context.deliveries.map((mail) => mail.to)).toEqual([email]);
    const sentToken = tokenFromMail(context.deliveries[0]);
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
    const verification = await context.verify(sentToken).expect(200);
    expect(verifyEmailResponseSchema.parse(verification.body)).toEqual({ email });
    await context.resend(email).expect(202);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(1);
  });

  it('rnf08 limita el reenvío por email aunque cambie la IP y aunque la cuenta no exista', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    for (let count = 0; count < 3; count += 1) await context.resend(email).expect(202);
    expectRateProblem(await context.resend(email, otherIp).expect(429), 3600);
    for (let count = 0; count < 3; count += 1) await context.resend(unknownEmail).expect(202);
    expectRateProblem(await context.resend(unknownEmail).expect(429), 3600);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(3);

    context.clock.advance(hourMs);
    await context.resend(email).expect(202);
    await context.mailer.drain();
  });

  it('rnf08 limita el reenvío a diez por IP aunque cambie el email', async () => {
    const context = setup();
    for (let count = 0; count < 10; count += 1) {
      await context.resend(`otro${count}@example.test`).expect(202);
    }
    expectRateProblem(await context.resend('otro10@example.test').expect(429), 3600);
    await context.resend('otro10@example.test', otherIp).expect(202);
  });

  it('rnf08 y hu01 el registro gasta el cupo de reenvío igual para un email nuevo que para uno pendiente', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    for (let count = 0; count < 3; count += 1) {
      await context.register().expect(202);
      await context.register({ ...registration, email: unknownEmail }, otherIp).expect(202);
    }
    // Después de tres registros, el reenvío da 429 para los dos emails: no revela cuál existe.
    expectRateProblem(await context.resend(email).expect(429), 3600);
    expectRateProblem(await context.resend(unknownEmail).expect(429), 3600);
  });

  it('rn23 una cuenta pendiente dada de baja no recibe reenvíos ni se reenvía al registrarse', async () => {
    const context = setup();
    const user = await createUser(db, {
      email,
      passwordHash,
      emailVerifiedAt: null,
      deactivatedAt: context.clock.now(),
    });

    await context.resend(email).expect(202);
    await context.register().expect(202);
    await context.mailer.drain();

    // Solo el aviso de intento de la cuenta existente: nunca un enlace para crear la contraseña.
    expect(context.deliveries.map((mail) => mail.subject)).toEqual([
      'Alguien intentó registrarse con tu email',
    ]);
    expect(
      await db.select().from(verificationTokens).where(eq(verificationTokens.userId, user.id)),
    ).toHaveLength(0);
  });

  it('rn22 una cuenta pendiente con contraseña anterior al cambio entra y verifica con el flujo nuevo', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    await context.login({ email, password }).expect(200);
    await context.resend(email).expect(202);
    await context.mailer.drain();

    await context.verify(tokenFromMail(context.deliveries[0])).expect(200);

    await context.login({ email, password: 'nueva frase elegida' }).expect(200);
    await context.login({ email, password }).expect(401);
  });

  it('rn22 verificar y reenviar a la vez dejan la cuenta verificada y sin un enlace nuevo vigente', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    await context.resend(email).expect(202);
    await context.mailer.drain();
    const token = tokenFromMail(context.deliveries[0]);

    const [verification] = await Promise.all([
      context.verify(token),
      context.resend(email, otherIp),
    ]);
    await context.mailer.drain();

    expect(verification.status).toBe(200);
    const [account] = await db.select().from(users).where(eq(users.id, user.id));
    expect(account?.emailVerifiedAt).not.toBeNull();
    // Si el reenvío ganó la carrera, su enlace se creó antes de verificar; después ya no hay otro.
    await context.resend(email).expect(202);
    await context.mailer.drain();
    expect(context.deliveries.length).toBeLessThanOrEqual(2);
  });

  it('rnf08 varios registros simultáneos de un email pendiente mandan como máximo tres mails', async () => {
    const context = setup();
    await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        context.register(registration, index % 2 === 0 ? ip : otherIp).expect(202),
      ),
    );
    await context.mailer.drain();
    expect(context.deliveries.length).toBeLessThanOrEqual(3);
    expect(context.deliveries.length).toBeGreaterThan(0);
  });

  it('rn22 la recuperación verifica una cuenta pendiente y deja entrar con la contraseña nueva', async () => {
    const context = setup();
    const user = await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    await context.forgot(email).expect(202);
    await context.mailer.drain();
    const newPassword = 'contraseña recuperada de prueba';
    await context.reset(tokenFromMail(context.deliveries[0]), newPassword).expect(204);
    const [account] = await db.select().from(users).where(eq(users.id, user.id));
    expect(account?.emailVerifiedAt).toEqual(context.clock.now());
    await context.login({ email, password: newPassword }).expect(200);
  });
});

it.runIf(process.env.CARTIO_AUTH_TIMING_SAMPLE === '1')(
  'mide percentiles de latencia de los casos de anti-enumeración',
  async () => {
    const context = setup();
    await createUser(db, { email, passwordHash, emailVerifiedAt: null });
    const verified = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const samples = new Map<string, number[]>();

    for (let round = 0; round < 26; round += 1) {
      context.clock.advance(hourMs);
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
        ['reenvioSinVerificar', () => context.resend(email).expect(202)],
        ['reenvioVerificado', () => context.resend(verified.email).expect(202)],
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
