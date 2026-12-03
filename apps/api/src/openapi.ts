import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { healthResponseSchema } from '@cartio/shared';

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

const generator = new OpenApiGeneratorV31(registry.definitions);

export const openApiDocument = generator.generateDocument({
  openapi: '3.1.0',
  info: { title: 'Cartio API', version: '1.0.0' },
});
