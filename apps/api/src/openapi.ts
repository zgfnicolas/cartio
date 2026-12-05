import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import {
  forgotPasswordRequestSchema,
  forgotPasswordResponseSchema,
  healthResponseSchema,
  loginRequestSchema,
  registerRequestSchema,
  registerResponseSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  sessionResponseSchema,
  verifyEmailRequestSchema,
} from '@cartio/shared';
import { REFRESH_COOKIE_NAME } from './modules/auth/auth-cookie.ts';
import { authPaths } from './modules/auth/auth.routes.ts';

const registry = new OpenAPIRegistry();

registry.registerComponent('securitySchemes', 'refreshCookie', {
  type: 'apiKey',
  in: 'cookie',
  name: REFRESH_COOKIE_NAME,
});

registry.registerComponent('securitySchemes', 'bearerToken', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

const rateLimitResponse = {
  description: 'Se alcanzó el límite de pedidos',
  headers: {
    'Retry-After': {
      description: 'Segundos hasta poder volver a intentar',
      schema: { type: 'integer' as const },
    },
  },
};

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
    429: rateLimitResponse,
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

registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.resendVerification}`,
  description: 'Pide el enlace para el email del usuario con sesión si aún no está verificado.',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: false,
      content: { 'application/json': { schema: resendVerificationRequestSchema } },
    },
  },
  responses: {
    202: {
      description: 'Pedido de verificación recibido',
      content: { 'application/json': { schema: registerResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    401: { description: 'Iniciá sesión para continuar' },
    403: { description: 'El rol no permite el reenvío' },
    429: rateLimitResponse,
    503: { description: 'El servicio de sesión no está disponible' },
  },
});

registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.forgotPassword}`,
  security: [],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: forgotPasswordRequestSchema } },
    },
  },
  responses: {
    202: {
      description: 'Solicitud recibida',
      content: { 'application/json': { schema: forgotPasswordResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    429: rateLimitResponse,
  },
});

registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.resetPassword}`,
  security: [],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: resetPasswordRequestSchema } },
    },
  },
  responses: {
    204: { description: 'Contraseña actualizada y sesiones anteriores revocadas' },
    400: { description: 'Revisá los datos enviados o el enlace de recuperación' },
  },
});

const sessionSuccess = {
  description: 'Access token emitido y refresh enviado en una cookie segura',
  content: { 'application/json': { schema: sessionResponseSchema } },
  headers: { 'Set-Cookie': { schema: { type: 'string' as const } } },
};

const sessionOriginDescription =
  'Hacé el pedido por el rewrite del mismo origen. Si falta Sec-Fetch-Site, enviá Origin con el WEB_ORIGIN configurado.';

registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.login}`,
  security: [],
  request: {
    body: { required: true, content: { 'application/json': { schema: loginRequestSchema } } },
  },
  responses: {
    200: sessionSuccess,
    400: { description: 'Revisá los datos enviados' },
    401: { description: 'Email o contraseña incorrectos' },
    429: rateLimitResponse,
    503: { description: 'El servicio de sesión no está disponible' },
  },
});
registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.refresh}`,
  description: sessionOriginDescription,
  security: [{ refreshCookie: [] }],
  responses: {
    200: sessionSuccess,
    401: { description: 'El refresh no es válido o la sesión terminó' },
    403: { description: 'Origen no permitido' },
    503: { description: 'El servicio de sesión no está disponible' },
  },
});
registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.logout}`,
  description: sessionOriginDescription,
  security: [{ refreshCookie: [] }, {}],
  responses: {
    204: {
      description: 'Sesión cerrada y cookie eliminada',
      headers: { 'Set-Cookie': { schema: { type: 'string' } } },
    },
    401: { description: 'La cookie de sesión es inválida' },
    403: { description: 'Origen no permitido' },
  },
});

const generator = new OpenApiGeneratorV31(registry.definitions);

export const openApiDocument = generator.generateDocument({
  openapi: '3.1.0',
  info: { title: 'Cartio API', version: '1.0.0' },
});
