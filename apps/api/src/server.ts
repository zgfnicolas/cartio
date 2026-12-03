import { createApp } from './app.ts';
import { loadEnv, type Env } from './config/env.ts';
import { createDb } from './db/client.ts';
import { pingDatabase } from './db/ping.ts';
import {
  createDiagnosticsRouter,
  loadDiagnosticsEnv,
  type DiagnosticsEnv,
} from './diagnostics/diagnostics.ts';

let env: Env;
let diagnosticsEnv: DiagnosticsEnv | null;
try {
  env = loadEnv(process.env);
  diagnosticsEnv = loadDiagnosticsEnv(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

const db = createDb(env.DATABASE_URL);
const app = createApp({
  env,
  checkDatabase: () => pingDatabase(db),
  ...(diagnosticsEnv && { diagnostics: createDiagnosticsRouter({ env: diagnosticsEnv }) }),
});
if (diagnosticsEnv) console.info('Diagnósticos temporales activos en /api/_diag (#31)');

const server = app.listen(env.PORT, (error?: Error) => {
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.info(`API escuchando en el puerto ${env.PORT}`);
});

// Mayores que el idle timeout del proxy de Render, para que el proxy cierre la conexión primero.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

// #32: reemplaza console por pino y suma el apagado ordenado ante SIGTERM.
