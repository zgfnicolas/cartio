import { setupServer } from 'msw/node';

/**
 * Servidor de MSW de los tests. Arranca sin handlers: cada test suma los suyos con
 * `server.use(...)`, armados con los esquemas de `packages/shared`.
 */
export const server = setupServer();
