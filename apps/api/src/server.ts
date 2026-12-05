import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { loadEnv, type Env } from './config/env.ts';
import { createDb } from './db/client.ts';
import { pingDatabase } from './db/ping.ts';
import {
  createDiagnosticsRouter,
  loadDiagnosticsEnv,
  type DiagnosticsEnv,
} from './diagnostics/diagnostics.ts';
import { logger } from './logger.ts';
import { createAccessTokenService } from './lib/access-token.ts';
import { loadMailConfig, type MailConfig } from './lib/mail/mail-config.ts';
import { createMailer } from './lib/mail/mailer.ts';
import { createMailTransport } from './lib/mail/transports.ts';
import { requireAuth } from './middlewares/authentication.ts';
import { createAccountRateLimits } from './modules/auth/auth-rate-limits.ts';
import { createAuthRepository } from './modules/auth/auth.repository.ts';
import { createAuthSessionsRepository } from './modules/auth/auth-sessions.repository.ts';
import { createAuthSessionsService } from './modules/auth/auth-sessions.service.ts';
import { createAuthRouter, createAuthSessionsRouter } from './modules/auth/auth.routes.ts';
import { createAuthService } from './modules/auth/auth.service.ts';

let env: Env;
let mailConfig: MailConfig;
let diagnosticsEnv: DiagnosticsEnv | null;
try {
  env = loadEnv(process.env);
  mailConfig = loadMailConfig(process.env);
  diagnosticsEnv = loadDiagnosticsEnv(process.env);
} catch (error) {
  logger.fatal(
    { errorName: error instanceof Error ? error.name : 'UnknownError' },
    'Configuración inválida',
  );
  process.exit(1);
}

const db = createDb(env.DATABASE_URL);
const accessTokens = env.JWT_SECRET
  ? createAccessTokenService({ secret: env.JWT_SECRET })
  : undefined;
const mailer = createMailer({ transport: createMailTransport(mailConfig), logger });
const authRepository = createAuthRepository(db);
const rateLimits = createAccountRateLimits();
const auth = createAuthRouter({
  service: createAuthService({ repository: authRepository }),
  mailer,
  webOrigin: mailConfig.webOrigin,
  rateLimits,
  ...(accessTokens && {
    authenticate: requireAuth({
      verifyAccessToken: (token) => accessTokens.verify(token),
      findActivePrincipal: (userId) => authRepository.findActivePrincipal(userId),
    }),
  }),
});
auth.use(
  createAuthSessionsRouter({
    service: createAuthSessionsService({
      repository: createAuthSessionsRepository(db),
      signAccessToken: accessTokens && ((principal) => accessTokens.sign(principal)),
      refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
      logger,
    }),
    webOrigin: mailConfig.webOrigin,
    rateLimits,
  }),
);
const app = createApp({
  env,
  checkDatabase: () => pingDatabase(db),
  auth,
  ...(diagnosticsEnv && { diagnostics: createDiagnosticsRouter({ env: diagnosticsEnv }) }),
});
if (diagnosticsEnv) logger.info('Diagnósticos temporales activos en /api/_diag (#31)');

const server = createServer(app);
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'API escuchando');
});

let shuttingDown = false;
process.once('SIGTERM', () => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Apagado ordenado iniciado');

  const forceExit = setTimeout(() => {
    logger.error('Se agotó el tiempo para cerrar el servidor');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  server.close((error) => {
    if (error) logger.error({ errorName: error.name }, 'Falló el cierre del servidor HTTP');
    void Promise.all([db.$client.end(), mailer.drain()])
      .then(() => {
        clearTimeout(forceExit);
        logger.info('Servidor cerrado, conexiones liberadas y envíos de mail terminados');
        process.exit(error ? 1 : 0);
      })
      .catch((closeError: unknown) => {
        logger.error(
          { errorName: closeError instanceof Error ? closeError.name : 'UnknownError' },
          'Falló el cierre de las conexiones o de los envíos de mail',
        );
        process.exit(1);
      });
  });
});
