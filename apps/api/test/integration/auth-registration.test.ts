import { createHash, randomUUID } from 'node:crypto';
import { registerResponseSchema, verifyEmailResponseSchema } from '@cartio/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { sessions, users, verificationTokens } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { createMailer } from '../../src/lib/mail/mailer.ts';
import type { MailMessage, MailTransport } from '../../src/lib/mail/transports.ts';
import { verifyPassword } from '../../src/lib/password-hasher.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import {
  createAuthRepository,
  type AuthRepository,
} from '../../src/modules/auth/auth.repository.ts';
import { createAuthRouter } from '../../src/modules/auth/auth.routes.ts';
import { createAuthService } from '../../src/modules/auth/auth.service.ts';
import { createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const email = 'juan@example.test';
const registration = {
  name: ' Juan Pérez ',
  email: ' JUAN@EXAMPLE.TEST ',
  termsAccepted: true,
};
const welcomeSubject = 'Te damos la bienvenida a Cartio: creá tu contraseña';
const accepted = { message: 'Revisá tu email para continuar' };
const newPassword = 'frase nueva del titular';
const verificationTtlMs = 24 * 60 * 60 * 1000;

function setup(options: { send?: MailTransport['send']; repository?: AuthRepository } = {}) {
  const clock = new TestClock();
  const deliveries: MailMessage[] = [];
  const logger = { info: vi.fn(), warn: vi.fn() };
  const mailer = createMailer({
    logger,
    now: () => clock.now(),
    transport: {
      name: 'smtp',
      async send(mail) {
        deliveries.push(mail);
        await options.send?.(mail);
      },
    },
  });
  const service = createAuthService({
    now: () => clock.now(),
    repository: options.repository ?? createAuthRepository(db),
  });
  const auth = createAuthRouter({ service, mailer, webOrigin: 'https://cartio.example.test' });
  const app = createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    auth,
  });
  const http = request(app);
  return {
    auth,
    http,
    clock,
    deliveries,
    logger,
    mailer,
    register: (input: object = registration) => http.post('/api/v1/auth/register').send(input),
    verify: (token: string, password = newPassword) =>
      http.post('/api/v1/auth/verify-email').send({ token, newPassword: password }),
  };
}

async function registerAndGetToken(context: ReturnType<typeof setup>) {
  const response = await context.register().expect(202, accepted);
  expect(registerResponseSchema.safeParse(response.body).success).toBe(true);
  await context.mailer.drain();
  const token = context.deliveries[0]?.text.match(/#token=([A-Za-z0-9_-]+)/)?.[1];
  if (!token) throw new Error('El mail no trae el token de verificación');
  return token;
}

async function findRegisteredUser() {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user) throw new Error('No está la cuenta registrada');
  return user;
}

async function createSession(userId: string, now: Date) {
  await db.insert(sessions).values({
    userId,
    familyId: randomUUID(),
    refreshTokenHash: randomUUID(),
    createdAt: now,
    expiresAt: new Date(now.getTime() + verificationTtlMs),
  });
}

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE TABLE "verification_tokens", "sessions", "users" RESTART IDENTITY CASCADE`,
  );
});

afterAll(async () => db.$client.end());

describe('registro y verificación de email', () => {
  it('hu01 normaliza el email, guarda la aceptación y manda un enlace con vencimiento de 24 horas', async () => {
    const context = setup();
    const token = await registerAndGetToken(context);
    const user = await findRegisteredUser();
    expect(user).toMatchObject({
      name: 'Juan Pérez',
      emailVerifiedAt: null,
      role: 'customer',
      termsAcceptedAt: context.clock.now(),
    });
    // RN-22: el registro no pide contraseña; la cuenta nace con el hash de un secreto descartado.
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    await expect(verifyPassword(user.passwordHash, newPassword)).resolves.toBe(false);

    const rows = await db.select().from(verificationTokens);
    expect(rows).toMatchObject([
      {
        userId: user.id,
        type: 'email_verification',
        tokenHash: createHash('sha256').update(token).digest('hex'),
        usedAt: null,
        expiresAt: new Date(context.clock.now().getTime() + verificationTtlMs),
      },
    ]);
    expect(context.deliveries[0]?.text).toContain(
      'https://cartio.example.test/verificar-email#token=',
    );
  });

  it.each([
    { termsAccepted: false },
    { password: 'una frase larga de prueba' },
    { email: 'sin-arroba' },
    { name: 'Nombre\0inválido' },
    { role: 'admin' },
  ])('hu01 rechaza un registro inválido (%j)', async (override) => {
    const context = setup();
    await context
      .register({ ...registration, ...override })
      .expect(400)
      .expect('Content-Type', /problem\+json/);
    expect(await db.select().from(users)).toHaveLength(0);
    expect(context.deliveries).toHaveLength(0);
  });

  it('hu01 conserva la cuenta existente y devuelve el mismo 202 en registros simultáneos', async () => {
    const context = setup();
    await Promise.all([
      context.register().expect(202, accepted),
      context.register({ ...registration, email }).expect(202, accepted),
    ]);
    const user = await findRegisteredUser();
    await context.register({ ...registration, name: 'Otro nombre' }).expect(202, accepted);
    await context.mailer.drain();

    // RN-22: la cuenta pendiente se conserva, y cada registro repetido le reenvía el enlace.
    expect(await db.select().from(users)).toEqual([user]);
    expect(await db.select().from(verificationTokens)).toHaveLength(3);
    expect(context.deliveries.map((mail) => mail.to)).toEqual([email, email, email]);
    expect(context.deliveries.map((mail) => mail.subject)).toEqual(Array(3).fill(welcomeSubject));
    expect(context.deliveries.every((mail) => !mail.text.includes('Otro nombre'))).toBe(true);
  });

  it('hu01 avisa a la dueña de una cuenta ya verificada y no toca la cuenta', async () => {
    const context = setup();
    const token = await registerAndGetToken(context);
    await context.verify(token).expect(200);
    const user = await findRegisteredUser();

    await context.register().expect(202, accepted);
    await context.mailer.drain();

    await expect(findRegisteredUser()).resolves.toEqual(user);
    expect(context.deliveries.map((mail) => mail.subject)).toEqual([
      welcomeSubject,
      'Alguien intentó registrarse con tu email',
    ]);
  });

  it('rnf08 un registro repetido de una cuenta pendiente sin cupo responde igual y no manda mail', async () => {
    const context = setup();
    for (let count = 0; count < 5; count += 1) await context.register().expect(202, accepted);
    await context.mailer.drain();
    // El alta y dos reenvíos gastan el cupo por email (3/h); los otros dos registros no mandan nada.
    expect(context.deliveries).toHaveLength(3);
  });

  it('hu01 conserva el 202 y la cuenta cuando falla el transporte de mail', async () => {
    const context = setup({ send: () => Promise.reject(new Error('Transporte caído')) });
    await context.register().expect(202, accepted);
    await context.mailer.drain();
    await expect(findRegisteredUser()).resolves.toMatchObject({ emailVerifiedAt: null });
    expect(context.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'mail.failed' }),
      expect.any(String),
    );
  });

  it('rn22 verifica sin sesión, cambia la contraseña y revoca solo las sesiones de esa cuenta', async () => {
    const context = setup();
    const token = await registerAndGetToken(context);
    const user = await findRegisteredUser();
    const otherUser = await createUser(db);
    await createSession(user.id, context.clock.now());
    await createSession(user.id, context.clock.now());
    await createSession(otherUser.id, context.clock.now());

    const tokens = createAccessTokenService({
      secret: TEST_JWT_SECRET,
      now: () => context.clock.now(),
    });
    context.auth.get(
      '/principal-probe',
      requireAuth({
        verifyAccessToken: (accessToken) => tokens.verify(accessToken),
        async findActivePrincipal(userId) {
          const [current] = await db
            .select()
            .from(users)
            .where(and(eq(users.id, userId), isNull(users.deactivatedAt)));
          return current
            ? {
                id: current.id,
                role: current.role,
                emailVerified: current.emailVerifiedAt !== null,
              }
            : null;
        },
      }),
      (_req, res) => {
        res.status(204).end();
      },
    );
    const oldAccessToken = await tokens.sign({
      userId: user.id,
      role: 'customer',
      emailVerified: false,
    });
    const useOldAccessToken = () =>
      context.http
        .get('/api/v1/auth/principal-probe')
        .set('Authorization', `Bearer ${oldAccessToken}`);

    await useOldAccessToken().expect(204);
    await context
      .verify(token, 'corta')
      .expect(400)
      .expect('Content-Type', /problem\+json/);
    const verification = await context.verify(token).expect(200);
    expect(verifyEmailResponseSchema.parse(verification.body)).toEqual({ email });
    await useOldAccessToken()
      .expect(401)
      .expect('Content-Type', /problem\+json/);
    const verified = await findRegisteredUser();
    expect(verified.emailVerifiedAt).toEqual(context.clock.now());
    await expect(verifyPassword(verified.passwordHash, newPassword)).resolves.toBe(true);
    expect(await db.select().from(verificationTokens)).toMatchObject([
      { usedAt: context.clock.now() },
    ]);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toMatchObject([
      { revokedAt: context.clock.now() },
      { revokedAt: context.clock.now() },
    ]);
    expect(await db.select().from(sessions).where(eq(sessions.userId, otherUser.id))).toMatchObject(
      [{ revokedAt: null }],
    );
  });

  it('rn22 solo consume el enlace una vez ante dos verificaciones simultáneas', async () => {
    const context = setup();
    const token = await registerAndGetToken(context);
    const responses = await Promise.all([context.verify(token), context.verify(token)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400]);
    await context
      .verify(token)
      .expect(400)
      .expect('Content-Type', /problem\+json/);
    expect(await db.select().from(verificationTokens)).toMatchObject([
      { usedAt: context.clock.now() },
    ]);
  });

  it('rn22 rechaza un enlace al cumplirse las 24 horas y rechaza tokens de otro tipo', async () => {
    const context = setup();
    const token = await registerAndGetToken(context);
    const resetToken = 'r'.repeat(43);
    const user = await findRegisteredUser();
    await db.insert(verificationTokens).values({
      userId: user.id,
      type: 'password_reset',
      tokenHash: createHash('sha256').update(resetToken).digest('hex'),
      expiresAt: new Date(context.clock.now().getTime() + verificationTtlMs + 60_000),
    });
    context.clock.advance(verificationTtlMs);

    const expired = await context
      .verify(token)
      .expect(400)
      .expect('Content-Type', /problem\+json/);
    const wrongType = await context
      .verify(resetToken)
      .expect(400)
      .expect('Content-Type', /problem\+json/);
    expect(expired.body).toMatchObject({ code: 'invalid_email_verification' });
    expect(wrongType.body).toMatchObject({ code: 'invalid_email_verification' });
    await expect(findRegisteredUser()).resolves.toEqual(user);
  });

  it('rn22 revierte la verificación y el consumo si falla la revocación de sesiones', async () => {
    const repository = createAuthRepository(db);
    const context = setup({
      repository: {
        ...repository,
        transaction: (run) =>
          repository.transaction((tx) =>
            run({
              ...tx,
              revokeSessions: () => Promise.reject(new Error('Falla simulada de revocación')),
            }),
          ),
      },
    });
    const token = await registerAndGetToken(context);
    const user = await findRegisteredUser();
    await createSession(user.id, context.clock.now());

    await context
      .verify(token)
      .expect(500)
      .expect('Content-Type', /problem\+json/);
    await expect(findRegisteredUser()).resolves.toEqual(user);
    expect(await db.select().from(verificationTokens)).toMatchObject([{ usedAt: null }]);
    expect(await db.select().from(sessions)).toMatchObject([{ revokedAt: null }]);
  });
});
