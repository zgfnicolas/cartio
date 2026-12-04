import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import {
  healthResponseSchema,
  registerRequestSchema,
  registerResponseSchema,
  verifyEmailRequestSchema,
} from '@cartio/shared';
import { authPaths } from './modules/auth/auth.routes.ts';

const registry = new OpenAPIRegistry();

registry.registerPath({
  method: 'get',
  path: '/api/health',
  responses: {
    200: {
      description: 'La API está disponible',
      content: { 'application/json': { schema: healthResponseSchema } },
    },
  },
});
registry.registerPath({
  method: 'get',
  path: '/api/health/ready',
  responses: {
    200: {
      description: 'La API y la base están disponibles',
      content: { 'application/json': { schema: healthResponseSchema } },
    },
    503: { description: 'La base no está disponible' },
  },
});

registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.register}`,
  security: [],
  request: {
    body: { required: true, content: { 'application/json': { schema: registerRequestSchema } } },
  },
  responses: {
    202: {
      description: 'Registro recibido',
      content: { 'application/json': { schema: registerResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
  },
});
registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.verifyEmail}`,
  security: [],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: verifyEmailRequestSchema } },
    },
  },
  responses: {
    204: { description: 'Email verificado y sesiones anteriores revocadas' },
    400: { description: 'Revisá los datos enviados o el enlace de verificación' },
  },
});

const generator = new OpenApiGeneratorV31(registry.definitions);

export const openApiDocument = generator.generateDocument({
  openapi: '3.1.0',
  info: { title: 'Cartio API', version: '1.0.0' },
});
