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

let env: Env;
let diagnosticsEnv: DiagnosticsEnv | null;
try {
  env = loadEnv(process.env);
  diagnosticsEnv = loadDiagnosticsEnv(process.env);
} catch (error) {
  logger.fatal(
    { errorName: error instanceof Error ? error.name : 'UnknownError' },
    'Configuración inválida',
  );
  process.exit(1);
}

const db = createDb(env.DATABASE_URL);
const app = createApp({
  env,
  checkDatabase: () => pingDatabase(db),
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
    void db.$client
      .end()
      .then(() => {
        clearTimeout(forceExit);
        logger.info('Servidor y conexiones a la base cerrados');
        process.exit(error ? 1 : 0);
      })
      .catch((closeError: unknown) => {
        logger.error(
          { errorName: closeError instanceof Error ? closeError.name : 'UnknownError' },
          'Falló el cierre del pool de base de datos',
        );
        process.exit(1);
      });
  });
});
