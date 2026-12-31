import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  assistantMemoryIdParamsSchema,
  assistantMemoryListResponseSchema,
  assistantMemorySettingsRequestSchema,
  assistantQueryRequestSchema,
  checkoutPreviewResponseSchema,
  checkoutQrRequestSchema,
  checkoutVisitResponseSchema,
  customerQrResponseSchema,
  customerVisitHistoryResponseSchema,
  merchantQrResponseSchema,
  merchantQrScanRequestSchema,
  merchantQrStatusSchema,
  merchantVisitHistoryResponseSchema,
  visitHistoryQuerySchema,
  visitIdempotencyKeySchema,
  voidVisitRequestSchema,
  voidVisitResponseSchema,
  addMerchantStaffRequestSchema,
  adminMerchantDetailSchema,
  adminMerchantListQuerySchema,
  adminMerchantListResponseSchema,
  createMerchantRequestSchema,
  createMerchantResponseSchema,
  cashierPendingRedemptionsResponseSchema,
  cashierRedemptionCodeRequestSchema,
  cashierRedemptionDeliverResponseSchema,
  cashierRedemptionPreviewResponseSchema,
  createMenuCategoryRequestSchema,
  createMenuItemRequestSchema,
  createRedemptionRequestSchema,
  createReviewRequestSchema,
  ownReviewListQuerySchema,
  ownReviewListResponseSchema,
  ownReviewResponseSchema,
  reviewVisitContextParamsSchema,
  reviewVisitContextResponseSchema,
  createRewardRequestSchema,
  customerRedemptionsListResponseSchema,
  customerRedemptionsQuerySchema,
  redemptionIdempotencyKeySchema,
  redemptionItemParamsSchema,
  redemptionResponseSchema,
  changePasswordRequestSchema,
  confirmPhotoRequestSchema,
  deactivateAccountRequestSchema,
  demoLoginRequestSchema,
  favoriteListResponseSchema,
  favoriteMerchantParamsSchema,
  forgotPasswordRequestSchema,
  forgotPasswordResponseSchema,
  healthResponseSchema,
  loginRequestSchema,
  managedMenuResponseSchema,
  menuCategorySummaryResponseSchema,
  merchantImageKindSchema,
  merchantImagesResponseSchema,
  merchantListQuerySchema,
  merchantListResponseSchema,
  merchantMapQuerySchema,
  merchantMapResponseSchema,
  merchantAnalyticsCustomersResponseSchema,
  merchantAnalyticsDiagnosisResponseSchema,
  merchantAnalyticsExportQuerySchema,
  merchantAnalyticsLoyaltyResponseSchema,
  merchantAnalyticsOperationsResponseSchema,
  merchantAnalyticsOverviewResponseSchema,
  merchantAnalyticsQuerySchema,
  homeHighlightsQuerySchema,
  homeHighlightsResponseSchema,
  merchantCategoryLeadersResponseSchema,
  merchantMetricsParamsSchema,
  merchantMetricsResponseSchema,
  merchantOkrTargetsResponseSchema,
  upsertMerchantOkrTargetsRequestSchema,
  merchantOnboardingRequestSchema,
  merchantOnboardingResponseSchema,
  nearbyMerchantsRequestSchema,
  nearbyMerchantsResponseSchema,
  stampProgramParamsSchema,
  stampCardsQuerySchema,
  stampCardsResponseSchema,
  stampProgramResponseSchema,
  updateStampProgramRequestSchema,
  merchantProfileResponseSchema,
  merchantSlugSchema,
  merchantStaffListResponseSchema,
  merchantStaffMemberSchema,
  merchantVisitHistoryQuerySchema,
  merchantMembershipsQuerySchema,
  merchantMembershipsResponseSchema,
  menuItemPhotoResponseSchema,
  menuItemResponseSchema,
  menuResponseSchema,
  menuItemCatalogQuerySchema,
  publicMenuItemCatalogResponseSchema,
  photoUploadRequestSchema,
  photoUploadResponseSchema,
  reviewPhotoItemParamsSchema,
  reviewPhotoParamsSchema,
  reviewPhotoResponseSchema,
  profileResponseSchema,
  publicReviewListQuerySchema,
  managedReviewListQuerySchema,
  managedReviewListResponseSchema,
  publicReviewListResponseSchema,
  registerRequestSchema,
  registerResponseSchema,
  reorderMenuCategoriesRequestSchema,
  reorderMenuItemsRequestSchema,
  replaceOpeningHoursRequestSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  reviewParamsSchema,
  reviewReplyRequestSchema,
  reviewReplyResponseSchema,
  acceptReviewFlagResponseSchema,
  adminReviewFlagListQuerySchema,
  adminModerationQuerySchema,
  adminModerationResponseSchema,
  adminReviewFlagListResponseSchema,
  createReviewFlagRequestSchema,
  hideReviewRequestSchema,
  rejectReviewFlagResponseSchema,
  reviewFlagItemParamsSchema,
  reviewFlagResponseSchema,
  reviewResponseSchema,
  rewardResponseSchema,
  managedRewardsResponseSchema,
  updateReviewRequestSchema,
  sessionResponseSchema,
  setMenuItemAvailabilityRequestSchema,
  transferMerchantRequestSchema,
  updateAdminMerchantRequestSchema,
  updateProfileRequestSchema,
  updateRewardRequestSchema,
  updateMerchantProfileRequestSchema,
  updateMenuCategoryRequestSchema,
  updateMenuItemRequestSchema,
  verifyEmailRequestSchema,
  verifyEmailResponseSchema,
  userSessionListResponseSchema,
  userSessionParamsSchema,
} from '@cartio/shared';
import { REFRESH_COOKIE_NAME } from './modules/auth/auth-cookie.ts';
import { profilePaths } from './modules/auth/auth-profile.routes.ts';
import { merchantMembershipsPath } from './modules/merchants/merchants-memberships.routes.ts';
import { emptyCashierRedemptionQuerySchema } from './modules/redemptions/redemptions-cashier.routes.ts';
import { stampCardsPath } from './modules/redemptions/redemptions-cards.routes.ts';
import {
  customerRedemptionPaths,
  emptyRedemptionQuerySchema,
} from './modules/redemptions/redemptions.routes.ts';
import { passwordPaths } from './modules/auth/auth-password.routes.ts';
import { deactivateAccountPath } from './modules/auth/auth-deactivation.routes.ts';
import { accountSessionPaths } from './modules/auth/auth-account-sessions.routes.ts';
import { authPaths } from './modules/auth/auth.routes.ts';
import { adminMerchantPaths } from './modules/admin/admin-merchants.routes.ts';
import { reviewModerationPaths } from './modules/reviews/reviews-moderation.routes.ts';
import { favoritePaths } from './modules/merchants/merchants-favorites.routes.ts';
import {
  emptyCategoryLeadersQuerySchema,
  merchantCategoryLeadersPaths,
} from './modules/merchants/merchants-category-leaders.routes.ts';
import { merchantListingPaths } from './modules/merchants/merchants-listing.routes.ts';
import { merchantMapPaths } from './modules/merchants/merchants-map.routes.ts';
import { merchantMetricsPaths } from './modules/merchants/merchants-metrics.routes.ts';
import { merchantNearbyPaths } from './modules/merchants/merchants-nearby.routes.ts';
import { merchantOnboardingPaths } from './modules/merchants/merchants-onboarding.routes.ts';
import { stampProgramPaths } from './modules/stamps/stamps-program.routes.ts';
import { checkoutPaths } from './modules/stamps/stamps-checkout.routes.ts';
import { visitHistoryPaths } from './modules/stamps/stamps-history.routes.ts';
import { visitVoidPath } from './modules/stamps/stamps-void.routes.ts';
import { merchantPaths } from './modules/merchants/merchants.routes.ts';
import { homePaths } from './modules/home/home.routes.ts';
import { menuCatalogPaths } from './modules/menu/menu-catalog.routes.ts';
import {
  rewardItemParamsSchema,
  rewardPaths,
  rewardQuerySchema,
} from './modules/redemptions/redemptions-rewards.routes.ts';
import { publicReviewPaths } from './modules/reviews/reviews-public.routes.ts';
import { reviewPhotoPaths } from './modules/reviews/reviews-photos.routes.ts';
import { reviewReplyPaths } from './modules/reviews/reviews-replies.routes.ts';
import { reviewPaths } from './modules/reviews/reviews.routes.ts';
import { assistantPaths } from './modules/assistant/assistant.paths.ts';

const registry = new OpenAPIRegistry();
const profileUnauthorized = { description: 'Iniciá sesión para continuar' };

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

const retryAfterHeader = {
  description: 'Segundos hasta poder volver a intentar',
  schema: { type: 'integer' as const },
};

const rateLimitResponse = {
  description: 'Se alcanzó el límite de pedidos',
  headers: { 'Retry-After': retryAfterHeader },
};

registry.registerPath({
  method: 'post',
  path: `${assistantPaths.base}${assistantPaths.queries}`,
  description:
    'Consulta el asistente sin historial. El resultado validado se transmite como eventos SSE (RN-30, RN-31).',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: assistantQueryRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Eventos del asistente como Server-Sent Events',
      headers: {
        'Cache-Control': {
          description: 'El stream no se almacena ni transforma',
          schema: { type: 'string' as const },
        },
        'X-Accel-Buffering': {
          description: 'Desactiva el buffering del proxy',
          schema: { type: 'string' as const, enum: ['no'] },
        },
      },
      content: {
        'text/event-stream': {
          schema: z.string(),
          example:
            'id: d4d4d4d4-d4d4-4d4d-8d4d-d4d4d4d4d4d4\nevent: status\ndata: {"phase":"searching"}\n\n',
        },
      },
    },
    400: { description: 'La pregunta o la ubicación no son válidas' },
    401: profileUnauthorized,
    403: { description: 'Se requiere un Cliente con email verificado' },
    409: {
      description: 'Ya hay una consulta del asistente en curso',
      headers: { 'Retry-After': retryAfterHeader },
    },
    429: rateLimitResponse,
    502: { description: 'El proveedor devolvió una respuesta inválida' },
    503: {
      description: 'El proveedor de IA no está disponible o la API se está reiniciando',
      headers: { 'Retry-After': retryAfterHeader },
    },
    504: { description: 'Se agotó el tiempo de la consulta' },
  },
});

const memoriesPath = `${assistantPaths.base}${assistantPaths.memories}`;
const memoryProblems = {
  401: profileUnauthorized,
  403: { description: 'Se requiere un Cliente' },
  429: rateLimitResponse,
};

registry.registerPath({
  method: 'get',
  path: memoriesPath,
  description:
    'Preferencias que el asistente recordó del Cliente y si la memoria está activada (RN-43). Sin caché.',
  security: [{ bearerToken: [] }],
  responses: {
    200: {
      description: 'Estado de la memoria y preferencias vigentes',
      content: { 'application/json': { schema: assistantMemoryListResponseSchema } },
    },
    ...memoryProblems,
  },
});

registry.registerPath({
  method: 'put',
  path: `${assistantPaths.base}${assistantPaths.memorySettings}`,
  description:
    'Activa o apaga la memoria (apagada por defecto). Apagarla borra todas las preferencias guardadas (RN-43).',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: assistantMemorySettingsRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Estado nuevo de la memoria',
      content: { 'application/json': { schema: assistantMemoryListResponseSchema } },
    },
    400: { description: 'El cuerpo no es válido' },
    ...memoryProblems,
  },
});

registry.registerPath({
  method: 'delete',
  path: `${assistantPaths.base}/memories/{memoryId}`,
  description: 'Borra una preferencia del Cliente. Una ajena o inexistente responde 404 (RN-43).',
  security: [{ bearerToken: [] }],
  request: { params: assistantMemoryIdParamsSchema },
  responses: {
    204: { description: 'La preferencia se borró' },
    400: { description: 'El id no es válido' },
    404: { description: 'No hay una preferencia tuya con ese id' },
    ...memoryProblems,
  },
});

registry.registerPath({
  method: 'delete',
  path: memoriesPath,
  description: 'Borra todas las preferencias del Cliente sin apagar la memoria (RN-43).',
  security: [{ bearerToken: [] }],
  responses: { 204: { description: 'Las preferencias se borraron' }, ...memoryProblems },
});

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
  method: 'get',
  path: `${reviewPaths.base}/mine`,
  description:
    'Lista paginada de reseñas propias activas, incluidas las ocultas por moderación (RN-13, RN-16).',
  security: [{ bearerToken: [] }],
  request: { query: ownReviewListQuerySchema },
  responses: {
    200: {
      description: 'Reseñas propias',
      content: { 'application/json': { schema: ownReviewListResponseSchema } },
    },
    400: { description: 'El cursor de paginación no es válido' },
    401: profileUnauthorized,
  },
});

registry.registerPath({
  method: 'get',
  path: `${reviewPaths.base}/visits/{visitId}/context`,
  description:
    'Devuelve el contexto mínimo de una visita propia para iniciar una reseña verificada (RN-10 a RN-12).',
  security: [{ bearerToken: [] }],
  request: { params: reviewVisitContextParamsSchema },
  responses: {
    200: {
      description: 'Contexto de la visita',
      content: { 'application/json': { schema: reviewVisitContextResponseSchema } },
    },
    401: profileUnauthorized,
    404: { description: 'No encontramos esta visita' },
    409: { description: 'La visita está anulada, venció o ya tiene reseña' },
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
    200: {
      description:
        'Contraseña definida, email verificado y sesiones anteriores revocadas. Devuelve el email para iniciar sesión.',
      content: { 'application/json': { schema: verifyEmailResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados o el enlace de verificación' },
  },
});

registry.registerPath({
  method: 'post',
  path: `${authPaths.base}${authPaths.resendVerification}`,
  description:
    'Pide otro enlace para un email sin verificar. Responde igual exista o no la cuenta.',
  security: [],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: resendVerificationRequestSchema } },
    },
  },
  responses: {
    202: {
      description: 'Pedido de verificación recibido',
      content: { 'application/json': { schema: registerResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    429: rateLimitResponse,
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
  description:
    'Access token emitido, refresh enviado en una cookie segura (`Path=/api/v1/auth`) y cookie indicadora de sesión sin secretos (`__Host-cartio-session`, `Path=/`, `SameSite=Lax`) que usa el `proxy.ts` de la web para proteger las rutas con sesión (ADR 0014)',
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
  path: `${authPaths.base}${authPaths.demoLogin}`,
  description:
    'Inicia sesión en un clic con una de las cuentas del seed de demo cuando DEMO_MODE=true.',
  security: [],
  request: {
    body: { required: true, content: { 'application/json': { schema: demoLoginRequestSchema } } },
  },
  responses: {
    200: sessionSuccess,
    400: { description: 'Revisá los datos enviados' },
    404: { description: 'El modo demo está desactivado en este entorno' },
    429: rateLimitResponse,
    503: { description: 'La cuenta o el servicio de sesión no están disponibles' },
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
      description: 'Sesión cerrada y cookies de refresh e indicadora eliminadas',
      headers: { 'Set-Cookie': { schema: { type: 'string' } } },
    },
    401: { description: 'La cookie de sesión es inválida' },
    403: { description: 'Origen no permitido' },
  },
});

// Perfil (#40): todos los roles con sesión, también sin el email verificado (RN-22).
const profilePath = profilePaths.base;
registry.registerPath({
  method: 'get',
  path: `${profilePath}${merchantMembershipsPath}`,
  description: 'Lista los comercios a los que pertenece el operador verificado, con su estado.',
  security: [{ bearerToken: [] }],
  request: { query: merchantMembershipsQuerySchema },
  responses: {
    200: {
      description: 'Membresías propias',
      content: { 'application/json': { schema: merchantMembershipsResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    403: { description: 'Solo los clientes verificados pueden consultar sus membresías' },
    503: { description: 'El servicio de sesión no está disponible' },
  },
});
const photoPath = `${profilePaths.base}${profilePaths.photo}`;
const profileSuccess = {
  description: 'Perfil del usuario con sesión; photoUrl es la URL pública de la foto o null',
  content: { 'application/json': { schema: profileResponseSchema } },
};
const sessionsUnavailable = { description: 'El servicio de sesión no está disponible' };

registry.registerPath({
  method: 'get',
  path: `${profilePaths.base}${stampCardsPath}`,
  description:
    'Devuelve los cartones propios, el saldo vigente y el faltante por recompensa. La ruta no admite parámetros de consulta.',
  security: [{ bearerToken: [] }],
  request: { query: stampCardsQuerySchema },
  responses: {
    200: {
      description: 'Cartones del cliente, incluidos los de comercios desactivados',
      content: { 'application/json': { schema: stampCardsResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    403: { description: 'Solo los clientes pueden consultar sus cartones' },
    503: sessionsUnavailable,
  },
});

const customerRedemptionItemPath = `${profilePaths.base}/redemptions/{redemptionId}`;

registry.registerPath({
  method: 'post',
  path: `${profilePaths.base}${customerRedemptionPaths.collection}`,
  description:
    'Pide un canje de una recompensa activa, emite un código de 6 dígitos válido por 15 min y guarda el costo vigente (RN-07). Acepta Idempotency-Key y limita a 5 pedidos por hora (RNF-08).',
  security: [{ bearerToken: [] }],
  request: {
    query: emptyRedemptionQuerySchema,
    headers: z.object({ 'Idempotency-Key': redemptionIdempotencyKeySchema.optional() }),
    body: {
      required: true,
      content: { 'application/json': { schema: createRedemptionRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Canje pendiente creado',
      headers: {
        Location: {
          description: 'Ruta del canje creado',
          schema: { type: 'string' },
        },
      },
      content: { 'application/json': { schema: redemptionResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    403: {
      description: 'Solo clientes verificados no miembros del comercio pueden pedir un canje',
    },
    404: { description: 'No encontramos esta recompensa' },
    409: {
      description:
        'Saldo insuficiente, comercio desactivado, recompensa inactiva o ya existe un canje pendiente en ese comercio',
    },
    422: { description: 'La clave de idempotencia ya se usó con otros datos' },
    429: rateLimitResponse,
    503: {
      description:
        'El servicio de sesión no está disponible o no se pudo generar un código de canje único',
    },
  },
});

registry.registerPath({
  method: 'get',
  path: `${profilePaths.base}${customerRedemptionPaths.collection}`,
  description:
    'Lista los canjes propios del cliente paginados por cursor, aplicando vencimientos al leer (RN-07).',
  security: [{ bearerToken: [] }],
  request: { query: customerRedemptionsQuerySchema },
  responses: {
    200: {
      description: 'Canjes del cliente ordenados del más reciente al más antiguo',
      content: { 'application/json': { schema: customerRedemptionsListResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados o el cursor de paginación' },
    401: profileUnauthorized,
    403: { description: 'Solo los clientes pueden consultar sus canjes' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: customerRedemptionItemPath,
  description:
    'Consulta el estado actual de un canje propio, aplicando su vencimiento al leer si pasaron los 15 min (RN-07).',
  security: [{ bearerToken: [] }],
  request: { params: redemptionItemParamsSchema, query: emptyRedemptionQuerySchema },
  responses: {
    200: {
      description: 'Detalle del canje',
      content: { 'application/json': { schema: redemptionResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    403: { description: 'Solo los clientes pueden consultar sus canjes' },
    404: { description: 'No encontramos este canje' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${customerRedemptionItemPath}/cancel`,
  description:
    'Cancela un canje pendiente propio sin descontar sellos. Si ya venció, confirma el estado expired y responde 409 (RN-07).',
  security: [{ bearerToken: [] }],
  request: { params: redemptionItemParamsSchema, query: emptyRedemptionQuerySchema },
  responses: {
    200: {
      description: 'Canje cancelado',
      content: { 'application/json': { schema: redemptionResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    403: { description: 'Solo clientes verificados pueden cancelar un canje' },
    404: { description: 'No encontramos este canje' },
    409: { description: 'El canje ya venció, ya fue entregado o ya estaba cancelado' },
    503: sessionsUnavailable,
  },
});
const storageUnavailable = {
  description: 'El almacenamiento de imágenes no está configurado o no responde',
};

registry.registerPath({
  method: 'get',
  path: profilePath,
  security: [{ bearerToken: [] }],
  responses: { 200: profileSuccess, 401: profileUnauthorized, 503: sessionsUnavailable },
});
registry.registerPath({
  method: 'patch',
  path: profilePath,
  description: 'Cambia el nombre. El email no se puede editar (RN-22).',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: updateProfileRequestSchema } },
    },
  },
  responses: {
    200: profileSuccess,
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    503: sessionsUnavailable,
  },
});
registry.registerPath({
  method: 'post',
  path: `${profilePaths.base}${profilePaths.photoUploadUrl}`,
  description:
    'Firma la subida de la foto a una ruta que elige la API (RN-17). El celular sube el archivo a uploadUrl y después confirma la ruta con PUT /api/v1/me/photo.',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: photoUploadRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Subida firmada',
      content: { 'application/json': { schema: photoUploadResponseSchema } },
    },
    400: { description: 'La imagen tiene que ser JPG, PNG o WebP' },
    401: profileUnauthorized,
    429: rateLimitResponse,
    503: storageUnavailable,
  },
});
registry.registerPath({
  method: 'put',
  path: photoPath,
  description:
    'Confirma la foto subida: la API valida que la ruta sea suya y que el archivo sea JPG, PNG o WebP de 2 MB como máximo (RN-17), y borra la foto anterior.',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: confirmPhotoRequestSchema } },
    },
  },
  responses: {
    200: profileSuccess,
    400: { description: 'La ruta no es una subida propia o la imagen no es válida' },
    401: profileUnauthorized,
    503: storageUnavailable,
  },
});
registry.registerPath({
  method: 'delete',
  path: photoPath,
  description: 'Quita la foto de perfil y borra el archivo.',
  security: [{ bearerToken: [] }],
  responses: {
    204: { description: 'Foto quitada' },
    401: profileUnauthorized,
  },
});

registry.registerPath({
  method: 'post',
  path: `${profilePaths.base}${deactivateAccountPath}`,
  description: 'Da de baja la cuenta del cliente con sesión. La operación es irreversible (RN-23).',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: deactivateAccountRequestSchema } },
    },
  },
  responses: {
    204: { description: 'Cuenta dada de baja y sesiones revocadas' },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    403: { description: 'La contraseña es incorrecta o el rol no permite la baja' },
    409: { description: 'Primero tienen que transferir tu comercio' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${profilePaths.base}${passwordPaths.change}`,
  description:
    'Cambia la contraseña con la actual como prueba, para todos los roles con sesión (RN-46). Puede cerrar las otras sesiones y manda un aviso por mail.',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: changePasswordRequestSchema } },
    },
  },
  responses: {
    204: { description: 'Contraseña cambiada' },
    400: { description: 'Revisá los datos o elegí una contraseña distinta de la actual' },
    401: profileUnauthorized,
    403: {
      description:
        'La contraseña actual es incorrecta o es una cuenta de demo (`demo_account_locked`)',
    },
    429: rateLimitResponse,
    503: sessionsUnavailable,
  },
});

// Sesiones propias (#382): todos los roles con sesión, también sin el email verificado (RN-22).
registry.registerPath({
  method: 'get',
  path: `${profilePaths.base}${accountSessionPaths.collection}`,
  description:
    'Sesiones propias activas y las últimas 10 cerradas o vencidas. En una cuenta de demo, solo la actual.',
  security: [{ bearerToken: [] }],
  responses: {
    200: {
      description: 'Sesiones propias',
      content: { 'application/json': { schema: userSessionListResponseSchema } },
    },
    401: profileUnauthorized,
    503: sessionsUnavailable,
  },
});
registry.registerPath({
  method: 'delete',
  path: `${profilePaths.base}${accountSessionPaths.collection}/{sessionId}`,
  description: 'Cierra una sesión propia. Su access token deja de servir en el próximo pedido.',
  security: [{ bearerToken: [] }],
  request: { params: userSessionParamsSchema },
  responses: {
    204: { description: 'Sesión cerrada' },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    404: { description: 'La sesión no existe, es de otro usuario o ya no está activa' },
    503: sessionsUnavailable,
  },
});
registry.registerPath({
  method: 'post',
  path: `${profilePaths.base}${accountSessionPaths.revokeOthers}`,
  description: 'Cierra todas las sesiones propias menos la actual.',
  security: [{ bearerToken: [] }],
  responses: {
    204: { description: 'Las demás sesiones quedaron cerradas' },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    403: { description: 'La cuenta de demo la comparten varias personas' },
    503: sessionsUnavailable,
  },
});

// Favoritos (#67): solo clientes, también sin verificar el email (RN-22), siempre con no-store.
const favoriteItemPath = `${favoritePaths.base}/{merchantId}`;
const customerForbidden = { description: 'Solo los clientes pueden operar favoritos' };

registry.registerPath({
  method: 'get',
  path: favoritePaths.base,
  description:
    'Lista los comercios favoritos activos del cliente con sesión (HU-22, RN-22, RN-24). Nunca se cachea.',
  security: [{ bearerToken: [] }],
  responses: {
    200: {
      description: 'Listado de comercios favoritos activos',
      content: { 'application/json': { schema: favoriteListResponseSchema } },
    },
    401: profileUnauthorized,
    403: customerForbidden,
    503: sessionsUnavailable,
  },
});
registry.registerPath({
  method: 'put',
  path: favoriteItemPath,
  description:
    'Marca un comercio activo como favorito (HU-22, RN-22, RN-24). Idempotente: marcar dos veces no falla.',
  security: [{ bearerToken: [] }],
  request: { params: favoriteMerchantParamsSchema },
  responses: {
    204: { description: 'Comercio marcado como favorito' },
    400: { description: 'Revisá el identificador del comercio' },
    401: profileUnauthorized,
    403: customerForbidden,
    404: { description: 'No encontramos este comercio' },
    503: sessionsUnavailable,
  },
});
registry.registerPath({
  method: 'delete',
  path: favoriteItemPath,
  description:
    'Desmarca un comercio de los favoritos del cliente (HU-22, RN-22). Idempotente: si no estaba marcado igual responde 204.',
  security: [{ bearerToken: [] }],
  request: { params: favoriteMerchantParamsSchema },
  responses: {
    204: { description: 'Comercio quitado de favoritos' },
    400: { description: 'Revisá el identificador del comercio' },
    401: profileUnauthorized,
    403: customerForbidden,
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${adminMerchantPaths.base}${adminMerchantPaths.merchants}`,
  description:
    'Publica un comercio, asigna su dueño y crea su programa inicial de sellos (RN-20). Solo administradores.',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: createMerchantRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Comercio publicado',
      content: { 'application/json': { schema: createMerchantResponseSchema } },
    },
    400: { description: 'Revisá los datos, el tipo de comercio y los horarios' },
    401: { description: 'Iniciá sesión para continuar' },
    403: { description: 'La cuenta no tiene permisos de administrador' },
    409: { description: 'La cuenta del dueño o el identificador del comercio no está disponible' },
    503: sessionsUnavailable,
  },
});

const adminMerchantIdParams = z.object({
  merchantId: z.uuid().describe('UUID del comercio a administrar'),
});
const adminForbidden = { description: 'La cuenta no tiene permisos de administrador' };
const adminMerchantDetailContent = {
  'application/json': { schema: adminMerchantDetailSchema },
};

registry.registerPath({
  method: 'get',
  path: `${adminMerchantPaths.base}${adminMerchantPaths.merchants}`,
  description:
    'Lista comercios para administración, incluidos los desactivados (HU-26). Busca por nombre, slug o dirección; los contadores por estado corresponden a la búsqueda completa, sin aplicar el estado ni el cursor.',
  security: [{ bearerToken: [] }],
  request: { query: adminMerchantListQuerySchema },
  responses: {
    200: {
      description: 'Listado paginado de comercios',
      content: { 'application/json': { schema: adminMerchantListResponseSchema } },
    },
    400: { description: 'Revisá los filtros o el cursor de paginación' },
    401: profileUnauthorized,
    403: adminForbidden,
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: `${adminMerchantPaths.base}/merchants/{merchantId}`,
  description: 'Obtiene el detalle administrativo de cualquier comercio, activo o desactivado.',
  security: [{ bearerToken: [] }],
  request: { params: adminMerchantIdParams },
  responses: {
    200: {
      description: 'Detalle administrativo del comercio',
      content: adminMerchantDetailContent,
    },
    400: { description: 'Revisá el identificador del comercio' },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos este comercio' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'patch',
  path: `${adminMerchantPaths.base}/merchants/{merchantId}`,
  description: 'Edita los datos o los horarios de cualquier comercio. Solo administradores.',
  security: [{ bearerToken: [] }],
  request: {
    params: adminMerchantIdParams,
    body: {
      required: true,
      content: { 'application/json': { schema: updateAdminMerchantRequestSchema } },
    },
  },
  responses: {
    200: { description: 'Comercio actualizado', content: adminMerchantDetailContent },
    400: { description: 'Revisá los datos, el tipo de comercio o los horarios' },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos este comercio' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${adminMerchantPaths.base}/merchants/{merchantId}/transfer`,
  description:
    'Transfiere la propiedad del comercio a otro usuario verificado que no sea administrador (HU-26, RN-20, RN-27).',
  security: [{ bearerToken: [] }],
  request: {
    params: adminMerchantIdParams,
    body: {
      required: true,
      content: { 'application/json': { schema: transferMerchantRequestSchema } },
    },
  },
  responses: {
    200: { description: 'Propiedad transferida', content: adminMerchantDetailContent },
    400: { description: 'Revisá los datos enviados' },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos este comercio' },
    409: {
      description:
        'La cuenta destino no está disponible, es administradora o ya es dueña del comercio',
    },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${adminMerchantPaths.base}/merchants/{merchantId}/deactivate`,
  description:
    'Desactiva el comercio y cancela sus canjes pendientes (HU-26, RN-24). Solo administradores.',
  security: [{ bearerToken: [] }],
  request: { params: adminMerchantIdParams },
  responses: {
    200: { description: 'Comercio desactivado', content: adminMerchantDetailContent },
    400: { description: 'Revisá el identificador del comercio' },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos este comercio' },
    409: { description: 'El comercio ya está desactivado' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${adminMerchantPaths.base}/merchants/{merchantId}/reactivate`,
  description: 'Reactiva un comercio desactivado (HU-26, RN-24). Solo administradores.',
  security: [{ bearerToken: [] }],
  request: { params: adminMerchantIdParams },
  responses: {
    200: { description: 'Comercio reactivado', content: adminMerchantDetailContent },
    400: { description: 'Revisá el identificador del comercio' },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos este comercio' },
    409: { description: 'El comercio ya está activo' },
    503: sessionsUnavailable,
  },
});

// OpenAPI comparte la plantilla del recurso. Cada método documenta su propio identificador.
const merchantProfilePath = `${merchantPaths.base}/{merchant}`;
registry.registerPath({
  method: 'post',
  path: `${merchantOnboardingPaths.base}${merchantOnboardingPaths.submit}`,
  description:
    'Recibe una solicitud pública para sumar un comercio y la envía por correo al equipo administrador para su alta desde /admin/comercios/nuevo (RNF-08, RNF-09).',
  security: [],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: merchantOnboardingRequestSchema } },
    },
  },
  responses: {
    202: {
      description: 'Solicitud aceptada y encolada para envío por correo',
      content: { 'application/json': { schema: merchantOnboardingResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados' },
    429: rateLimitResponse,
    503: { description: 'El formulario no está disponible porque falta ADMIN_CONTACT_EMAIL' },
  },
});
registry.registerPath({
  method: 'get',
  path: merchantListingPaths.base,
  description:
    'Lista los comercios activos ordenados por Puntaje ajustado (RN-15), con desempate por id. Filtros combinables: búsqueda por texto (`q`, sobre nombre y dirección, insensible a tildes y mayúsculas), tipo, abierto ahora en hora de Argentina (RN-40, RN-41), Puntuación mínima que deja afuera a los "Nuevo" (RN-14), rango de precio y etiquetas de producto (un mismo producto con todas). Las listas van separadas por coma. Paginación por cursor. Público (60 pedidos/min por IP): sin sesión responde con Cache-Control public, max-age=60; con sesión, no-store.',
  request: { query: merchantListQuerySchema },
  responses: {
    200: {
      description: 'Página de comercios activos',
      content: { 'application/json': { schema: merchantListResponseSchema } },
    },
    400: { description: 'Revisá los filtros o el cursor de paginación' },
    429: rateLimitResponse,
  },
});

registry.registerPath({
  method: 'get',
  path: `${merchantMapPaths.base}${merchantMapPaths.map}`,
  description:
    'Devuelve los comercios activos dentro del rectángulo visible del mapa (HU-03) usando el operador espacial && sobre location. Admite los mismos filtros combinables que el listado público (incluido `q`) y un tope de 1° por lado. Público (60 pedidos/min por IP): sin sesión responde con Cache-Control public, max-age=60; con sesión, no-store.',
  security: [],
  request: { query: merchantMapQuerySchema },
  responses: {
    200: {
      description: 'Comercios activos dentro del viewport solicitado',
      content: { 'application/json': { schema: merchantMapResponseSchema } },
    },
    400: { description: 'Revisá el rectángulo, los filtros o el límite' },
    429: rateLimitResponse,
  },
});

registry.registerPath({
  method: 'post',
  path: `${merchantNearbyPaths.base}${merchantNearbyPaths.nearby}`,
  description:
    'Busca comercios activos cercanos a la ubicación del usuario (HU-02), ordenados por distancia en metros mediante KNN sobre location::geography. Recibe la ubicación redondeada a ~100 m en el cuerpo y admite los mismos filtros combinables que el listado público (incluido `q`). Público (60 pedidos/min por IP): siempre responde con Cache-Control no-store y nunca guarda ni loguea la ubicación.',
  security: [],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: nearbyMerchantsRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Página de comercios activos ordenados por cercanía',
      content: { 'application/json': { schema: nearbyMerchantsResponseSchema } },
    },
    400: { description: 'Revisá la ubicación, los filtros o el cursor de paginación' },
    429: rateLimitResponse,
  },
});

const merchantProfileContent = { 'application/json': { schema: merchantProfileResponseSchema } };
const merchantNotFoundResponse = { description: 'No encontramos este comercio' };

registry.registerPath({
  method: 'get',
  path: `${merchantPaths.base}/{merchantId}/owner-profile`,
  description: 'Ficha del comercio activo para su dueño verificado.',
  security: [{ bearerToken: [] }],
  request: { params: z.object({ merchantId: z.uuid() }) },
  responses: {
    200: { description: 'Perfil del comercio', content: merchantProfileContent },
    401: { description: 'Iniciá sesión para continuar' },
    403: { description: 'La cuenta no puede consultar este perfil' },
    404: merchantNotFoundResponse,
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: merchantProfilePath,
  security: [],
  request: {
    params: z.object({ merchant: merchantSlugSchema.describe('Slug público del comercio') }),
  },
  responses: {
    200: {
      description: 'Ficha pública del comercio activo con logo, portada y Puntuación',
      content: merchantProfileContent,
    },
    404: merchantNotFoundResponse,
  },
});

registry.registerPath({
  method: 'patch',
  path: merchantProfilePath,
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchant: z.uuid().describe('UUID del comercio del dueño') }),
    body: {
      required: true,
      content: { 'application/json': { schema: updateMerchantProfileRequestSchema } },
    },
  },
  responses: {
    200: { description: 'Perfil del comercio actualizado', content: merchantProfileContent },
    400: { description: 'Revisá los datos enviados' },
    401: { description: 'Iniciá sesión para continuar' },
    403: { description: 'La membresía o el estado de verificación no permite editar' },
    404: merchantNotFoundResponse,
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'put',
  path: `${merchantPaths.base}/{merchantId}/hours`,
  description:
    'Reemplaza la semana completa de horarios del comercio (RN-41). Franjas nocturnas y de 24 h; se rechazan las superpuestas, también con la nocturna del día anterior. Una lista vacía deja al comercio siempre cerrado.',
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: replaceOpeningHoursRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Perfil del comercio con los horarios actualizados',
      content: merchantProfileContent,
    },
    400: { description: 'Revisá los datos enviados: hay franjas inválidas o superpuestas' },
    401: profileUnauthorized,
    403: { description: 'Se requiere ser dueño del comercio y tener el email verificado' },
    404: merchantNotFoundResponse,
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: `${merchantMetricsPaths.base}/{merchantId}/metrics`,
  description:
    'Devuelve las métricas de los últimos 30 días en hora de Argentina (HU-19, RN-14, RN-40): visitas por día sin anuladas, canjes entregados y promedio de reseñas del período junto a la Puntuación acumulada. Solo el dueño verificado.',
  security: [{ bearerToken: [] }],
  request: {
    params: merchantMetricsParamsSchema,
  },
  responses: {
    200: {
      description: 'Métricas de los últimos 30 días del comercio',
      content: { 'application/json': { schema: merchantMetricsResponseSchema } },
    },
    400: { description: 'Revisá el identificador del comercio' },
    401: profileUnauthorized,
    403: { description: 'Se requiere ser dueño del comercio y tener el email verificado' },
    404: merchantNotFoundResponse,
    503: sessionsUnavailable,
  },
});

const analyticsOwnerErrors = {
  400: { description: 'Revisá los parámetros o filtros de la consulta' },
  401: profileUnauthorized,
  403: { description: 'Se requiere ser dueño del comercio y tener el email verificado' },
  404: merchantNotFoundResponse,
  503: sessionsUnavailable,
} as const;

for (const endpoint of [
  {
    suffix: 'overview',
    description:
      'Resumen ejecutivo del comercio sobre la base OLTP: KPIs comparados contra período anterior, OKRs, guardrails, serie temporal y detección robusta de días atípicos.',
    schema: merchantAnalyticsOverviewResponseSchema,
  },
  {
    suffix: 'operations',
    description:
      'Analítica operativa y horaria del comercio: matriz 7x24 en hora de Argentina cruzada con opening_hours, horarios pico y ociosos, métodos QR, desempeño de caja y visitas anuladas.',
    schema: merchantAnalyticsOperationsResponseSchema,
  },
  {
    suffix: 'customers',
    description:
      'Retención y clientes del comercio con privacidad estricta: nuevos vs recurrentes, segmentos RFM, cohortes mensuales y ranking anónimo de clientes más frecuentes.',
    schema: merchantAnalyticsCustomersResponseSchema,
  },
  {
    suffix: 'loyalty',
    description:
      'Salud del programa de sellos y recompensas: emitidos, canjeados, vencidos, por vencer en 30 días, embudo de canjes y ranking de recompensas con valor estimado de menú.',
    schema: merchantAnalyticsLoyaltyResponseSchema,
  },
  {
    suffix: 'diagnosis',
    description:
      'Diagnóstico de experiencia y menú: 5 aspectos, impacto del tiempo de espera, momentos/modalidades/ocasiones, gasto por persona, platos destacados o en alerta y tasa de respuesta del dueño.',
    schema: merchantAnalyticsDiagnosisResponseSchema,
  },
] as const) {
  registry.registerPath({
    method: 'get',
    path: `${merchantMetricsPaths.base}/{merchantId}/metrics/${endpoint.suffix}`,
    description: endpoint.description,
    security: [{ bearerToken: [] }],
    request: {
      params: merchantMetricsParamsSchema,
      query: merchantAnalyticsQuerySchema,
    },
    responses: {
      200: {
        description: `Analítica de ${endpoint.suffix} del comercio`,
        content: { 'application/json': { schema: endpoint.schema } },
        headers: { 'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } } },
      },
      429: { description: 'Demasiados pedidos en poco tiempo' },
      ...analyticsOwnerErrors,
    },
  });
}

registry.registerPath({
  method: 'get',
  path: `${merchantMetricsPaths.base}/{merchantId}/metrics/goals`,
  description: 'Lista las metas OKR del comercio (guardadas o sugeridas por defecto).',
  security: [{ bearerToken: [] }],
  request: { params: merchantMetricsParamsSchema },
  responses: {
    200: {
      description: 'Metas OKR del comercio',
      content: { 'application/json': { schema: merchantOkrTargetsResponseSchema } },
      headers: { 'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } } },
    },
    429: { description: 'Demasiados pedidos en poco tiempo' },
    ...analyticsOwnerErrors,
  },
});

registry.registerPath({
  method: 'put',
  path: `${merchantMetricsPaths.base}/{merchantId}/metrics/goals`,
  description: 'Guarda o actualiza metas OKR personalizadas del comercio.',
  security: [{ bearerToken: [] }],
  request: {
    params: merchantMetricsParamsSchema,
    body: { content: { 'application/json': { schema: upsertMerchantOkrTargetsRequestSchema } } },
  },
  responses: {
    200: {
      description: 'Metas OKR actualizadas',
      content: { 'application/json': { schema: merchantOkrTargetsResponseSchema } },
      headers: { 'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } } },
    },
    429: { description: 'Demasiados pedidos en poco tiempo' },
    ...analyticsOwnerErrors,
  },
});

registry.registerPath({
  method: 'get',
  path: `${merchantMetricsPaths.base}/{merchantId}/metrics/export`,
  description:
    'Exporta la sección analítica filtrada del comercio en formato CSV (con protección CSV Injection) o JSON.',
  security: [{ bearerToken: [] }],
  request: {
    params: merchantMetricsParamsSchema,
    query: merchantAnalyticsExportQuerySchema,
  },
  responses: {
    200: {
      description: 'Archivo CSV o JSON descargable',
      content: {
        'text/csv': { schema: { type: 'string' } },
        'application/json': { schema: { type: 'object' } },
      },
      headers: {
        'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
        'Content-Disposition': { schema: { type: 'string' } },
      },
    },
    429: { description: 'Demasiadas descargas en poco tiempo' },
    ...analyticsOwnerErrors,
  },
});

const stampProgramPath = `${stampProgramPaths.base}/{merchantId}/stamp-program`;
const rewardCollectionPath = `${merchantPaths.base}${rewardPaths.collection.replace(':merchantId', '{merchantId}')}`;
const rewardItemPath = `${merchantPaths.base}${rewardPaths.item.replace(':merchantId', '{merchantId}').replace(':rewardId', '{rewardId}')}`;
const rewardContent = { 'application/json': { schema: rewardResponseSchema } };
const rewardOwnerErrors = {
  400: { description: 'Revisá los datos de la recompensa' },
  401: profileUnauthorized,
  403: { description: 'Solo el dueño con email verificado puede gestionar recompensas' },
  404: { description: 'No encontramos el comercio, el producto del menú o la recompensa' },
  503: sessionsUnavailable,
};

registry.registerPath({
  method: 'get',
  path: rewardCollectionPath,
  description: 'Lista las recompensas activas y desactivadas del comercio para su dueño.',
  security: [{ bearerToken: [] }],
  request: { params: rewardItemParamsSchema.pick({ merchantId: true }), query: rewardQuerySchema },
  responses: {
    200: {
      description: 'Recompensas del comercio',
      content: { 'application/json': { schema: managedRewardsResponseSchema } },
      headers: { 'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } } },
    },
    ...rewardOwnerErrors,
  },
});

registry.registerPath({
  method: 'post',
  path: rewardCollectionPath,
  description:
    'Crea una recompensa del comercio activo. Usa el nombre del producto si cumple el mínimo de 2 caracteres.',
  security: [{ bearerToken: [] }],
  request: {
    params: rewardItemParamsSchema.pick({ merchantId: true }),
    query: rewardQuerySchema,
    body: {
      required: true,
      content: { 'application/json': { schema: createRewardRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Recompensa creada',
      content: rewardContent,
      headers: { Location: { description: 'Ruta de la recompensa', schema: { type: 'string' } } },
    },
    ...rewardOwnerErrors,
  },
});

registry.registerPath({
  method: 'patch',
  path: rewardItemPath,
  description:
    'Edita los datos o el estado de una recompensa. Solo se activa si el producto no está archivado.',
  security: [{ bearerToken: [] }],
  request: {
    params: rewardItemParamsSchema,
    query: rewardQuerySchema,
    body: {
      required: true,
      content: { 'application/json': { schema: updateRewardRequestSchema } },
    },
  },
  responses: {
    200: { description: 'Recompensa actualizada', content: rewardContent },
    ...rewardOwnerErrors,
  },
});

registry.registerPath({
  method: 'delete',
  path: rewardItemPath,
  description: 'Desactiva una recompensa y conserva sus canjes pendientes.',
  security: [{ bearerToken: [] }],
  request: { params: rewardItemParamsSchema, query: rewardQuerySchema },
  responses: { 204: { description: 'Recompensa desactivada' }, ...rewardOwnerErrors },
});

const cashierRedemptionParams = rewardItemParamsSchema.pick({ merchantId: true });
const cashierRedemptionBasePath = `${merchantPaths.base}/{merchantId}/redemptions`;
const cashierPendingErrors = {
  400: { description: 'Revisá los datos enviados' },
  401: profileUnauthorized,
  403: { description: 'Se requiere email verificado' },
  404: merchantNotFoundResponse,
  503: sessionsUnavailable,
};
const cashierCodeErrors = {
  400: { description: 'Revisá los datos enviados' },
  401: profileUnauthorized,
  403: { description: 'Se requiere email verificado o no se permite operar sobre canjes propios' },
  404: { description: 'No encontramos este comercio o el código es inválido o vencido' },
  503: sessionsUnavailable,
};

registry.registerPath({
  method: 'get',
  path: `${cashierRedemptionBasePath}/pending`,
  description:
    'Lista los canjes pendientes del comercio en Modo caja solo para consulta (sin código de 6 dígitos), aplicando vencimientos al leer (RN-07).',
  security: [{ bearerToken: [] }],
  request: { params: cashierRedemptionParams, query: emptyCashierRedemptionQuerySchema },
  responses: {
    200: {
      description: 'Canjes pendientes vigentes ordenados por vencimiento próximo',
      content: { 'application/json': { schema: cashierPendingRedemptionsResponseSchema } },
    },
    ...cashierPendingErrors,
  },
});

registry.registerPath({
  method: 'post',
  path: `${cashierRedemptionBasePath}/preview`,
  description:
    'Busca un canje pendiente del comercio por su código de 6 dígitos y devuelve la recompensa y el nombre de pila del cliente antes de entregar (HU-14, RN-07, RN-08).',
  security: [{ bearerToken: [] }],
  request: {
    params: cashierRedemptionParams,
    query: emptyCashierRedemptionQuerySchema,
    body: {
      required: true,
      content: { 'application/json': { schema: cashierRedemptionCodeRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Canje pendiente encontrado',
      content: { 'application/json': { schema: cashierRedemptionPreviewResponseSchema } },
    },
    ...cashierCodeErrors,
  },
});

registry.registerPath({
  method: 'post',
  path: `${cashierRedemptionBasePath}/deliver`,
  description:
    'Entrega un canje en Modo caja con transición atómica pending → delivered y descuento FOR UPDATE de los N sellos que vencen antes (RN-07, RN-08, RN-09). Acepta Idempotency-Key.',
  security: [{ bearerToken: [] }],
  request: {
    params: cashierRedemptionParams,
    query: emptyCashierRedemptionQuerySchema,
    headers: z.object({ 'Idempotency-Key': redemptionIdempotencyKeySchema.optional() }),
    body: {
      required: true,
      content: { 'application/json': { schema: cashierRedemptionCodeRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Canje entregado y sellos descontados',
      content: { 'application/json': { schema: cashierRedemptionDeliverResponseSchema } },
    },
    ...cashierCodeErrors,
    409: {
      description:
        'Canje ya entregado, cancelado, vencido o sin saldo suficiente (en cuyo caso queda vencido)',
    },
    422: { description: 'La clave de idempotencia ya se usó con otros datos' },
  },
});

const stampProgramContent = { 'application/json': { schema: stampProgramResponseSchema } };
const stampProgramErrors = {
  401: profileUnauthorized,
  403: { description: 'Se requiere ser dueño del comercio y tener el email verificado' },
  404: merchantNotFoundResponse,
  503: sessionsUnavailable,
};

registry.registerPath({
  method: 'get',
  path: stampProgramPath,
  description:
    'Devuelve el vencimiento de los sellos del comercio (RN-06). Si nunca se cambió, son 180 días y updatedAt es null. Solo el dueño verificado.',
  security: [{ bearerToken: [] }],
  request: { params: stampProgramParamsSchema },
  responses: {
    200: { description: 'Vencimiento vigente de los sellos', content: stampProgramContent },
    400: { description: 'Revisá el identificador del comercio' },
    ...stampProgramErrors,
  },
});

registry.registerPath({
  method: 'put',
  path: stampProgramPath,
  description:
    'Cambia el vencimiento de los sellos del comercio, entre 30 y 365 días (RN-06). Vale solo para los sellos nuevos: los existentes conservan su vencimiento. Solo el dueño verificado de un comercio activo.',
  security: [{ bearerToken: [] }],
  request: {
    params: stampProgramParamsSchema,
    body: { content: { 'application/json': { schema: updateStampProgramRequestSchema } } },
  },
  responses: {
    200: { description: 'Vencimiento actualizado', content: stampProgramContent },
    400: { description: 'Revisá los datos enviados: el plazo va de 30 a 365 días' },
    ...stampProgramErrors,
  },
});

const checkoutVisitPath = `${merchantPaths.base}${checkoutPaths.confirm.replace(':merchantId', '{merchantId}')}`;
const checkoutParams = z.object({ merchantId: z.uuid() });
const checkoutBody = {
  required: true,
  content: { 'application/json': { schema: checkoutQrRequestSchema } },
};
const checkoutErrors = {
  400: { description: 'Revisá los datos. El QR puede ser inválido o estar vencido' },
  401: profileUnauthorized,
  403: { description: 'La cuenta no tiene permiso para esta acción' },
  404: merchantNotFoundResponse,
  409: { description: 'El QR ya se usó o el cliente ya sumó un sello en el día de negocio' },
  503: { description: 'El servicio de QR no está disponible' },
};

registry.registerPath({
  method: 'post',
  path: `${profilePaths.base}${checkoutPaths.customerQr}`,
  description:
    'Emite el QR de un cliente verificado. Vence a los 60 s y se puede renovar cada 30 s (RN-03).',
  security: [{ bearerToken: [] }],
  responses: {
    201: {
      description: 'QR firmado',
      content: { 'application/json': { schema: customerQrResponseSchema } },
    },
    401: checkoutErrors[401],
    403: checkoutErrors[403],
    503: checkoutErrors[503],
  },
});

registry.registerPath({
  method: 'post',
  path: `${merchantPaths.base}${checkoutPaths.preview.replace(':merchantId', '{merchantId}')}`,
  description:
    'Valida el QR para la caja y muestra solo el nombre de pila. El token queda disponible para confirmar.',
  security: [{ bearerToken: [] }],
  request: { params: checkoutParams, body: checkoutBody },
  responses: {
    ...checkoutErrors,
    200: {
      description: 'Vista previa de la visita',
      content: { 'application/json': { schema: checkoutPreviewResponseSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: checkoutVisitPath,
  description: 'Confirma la visita y suma un sello en una transacción (RN-01, RN-02, RN-03).',
  security: [{ bearerToken: [] }],
  request: {
    params: checkoutParams,
    headers: z.object({ 'Idempotency-Key': visitIdempotencyKeySchema.optional() }),
    body: checkoutBody,
  },
  responses: {
    ...checkoutErrors,
    201: {
      description: 'Visita registrada con un sello o respuesta del primer pedido',
      content: { 'application/json': { schema: checkoutVisitResponseSchema } },
    },
    422: { description: 'La misma clave de idempotencia se usó con otro cuerpo' },
  },
});

registry.registerPath({
  method: 'post',
  path: `${merchantPaths.base}${checkoutPaths.merchantQr.replace(':merchantId', '{merchantId}')}`,
  description:
    'Emite un QR del comercio para su caja. Vence a los 60 s y admite renovación cada 30 s.',
  security: [{ bearerToken: [] }],
  request: { params: checkoutParams },
  responses: {
    201: {
      description: 'QR del comercio e identificador para consultar el estado',
      content: { 'application/json': { schema: merchantQrResponseSchema } },
    },
    400: checkoutErrors[400],
    401: checkoutErrors[401],
    403: checkoutErrors[403],
    404: checkoutErrors[404],
    503: checkoutErrors[503],
  },
});

registry.registerPath({
  method: 'get',
  path: `${merchantPaths.base}/{merchantId}/qr/{jti}`,
  description:
    'La caja que emitió el QR puede consultar su estado cada 2 s y ver el nombre de pila cuando se usa.',
  security: [{ bearerToken: [] }],
  request: { params: checkoutParams.extend({ jti: z.uuid() }) },
  responses: {
    200: {
      description: 'Estado del QR de la caja',
      content: { 'application/json': { schema: merchantQrStatusSchema } },
    },
    400: checkoutErrors[400],
    401: checkoutErrors[401],
    403: checkoutErrors[403],
    404: { description: 'No encontramos este comercio o este QR' },
    503: checkoutErrors[503],
  },
});

registry.registerPath({
  method: 'post',
  path: `${merchantPaths.base}${checkoutPaths.scanMerchantQr.replace(':merchantId', '{merchantId}')}`,
  description:
    'Registra la visita si el cliente tiene una precisión de 100 m o mejor y está a 150 m o menos (RN-04). La ubicación solo se usa para la geocerca.',
  security: [{ bearerToken: [] }],
  request: {
    params: checkoutParams,
    headers: z.object({ 'Idempotency-Key': visitIdempotencyKeySchema.optional() }),
    body: {
      required: true,
      content: { 'application/json': { schema: merchantQrScanRequestSchema } },
    },
  },
  responses: {
    ...checkoutErrors,
    201: {
      description: 'Visita registrada con un sello o respuesta original',
      content: { 'application/json': { schema: checkoutVisitResponseSchema } },
    },
    400: { description: 'Revisá el QR, las coordenadas o la precisión de ubicación' },
    403: { description: 'La cuenta no tiene permiso o está fuera de la geocerca' },
    422: { description: 'La misma clave de idempotencia se usó con otro cuerpo' },
    429: rateLimitResponse,
  },
});

registry.registerPath({
  method: 'post',
  path: `${merchantPaths.base}${visitVoidPath.replace(/:([A-Za-z]+)/g, '{$1}')}`,
  description:
    'El dueño verificado anula una visita de las últimas 24 h con un motivo (RN-25). La visita sigue ocupando su día (RN-02).',
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid(), visitId: z.uuid() }),
    body: { required: true, content: { 'application/json': { schema: voidVisitRequestSchema } } },
  },
  responses: {
    200: {
      description: 'Visita y sello anulados',
      content: { 'application/json': { schema: voidVisitResponseSchema } },
    },
    400: { description: 'Revisá el identificador o el motivo' },
    401: profileUnauthorized,
    403: { description: 'Solo el dueño verificado puede anular visitas' },
    404: { description: 'No encontramos el comercio o la visita' },
    409: { description: 'La visita está anulada, fuera de plazo o su sello no está disponible' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: `${profilePaths.base}${visitHistoryPaths.customer}`,
  description: 'Lista las visitas propias del cliente, incluidas las anuladas (RN-25).',
  security: [{ bearerToken: [] }],
  request: { query: visitHistoryQuerySchema },
  responses: {
    200: {
      description: 'Historial del cliente ordenado de la visita más reciente a la más antigua',
      content: { 'application/json': { schema: customerVisitHistoryResponseSchema } },
    },
    400: { description: 'Revisá el límite o el cursor de paginación' },
    401: profileUnauthorized,
    403: { description: 'Solo los clientes pueden consultar su historial' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: `${merchantPaths.base}${visitHistoryPaths.merchant.replace(':merchantId', '{merchantId}')}`,
  description:
    'Lista las visitas del comercio activo, incluidas las anuladas, para su dueño, con cliente, método, empleado, reseña y estado del sello. Con window=24h, solo las que se pueden anular (RN-25).',
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid() }),
    query: merchantVisitHistoryQuerySchema,
  },
  responses: {
    200: {
      description: 'Historial del comercio ordenado de la visita más reciente a la más antigua',
      content: { 'application/json': { schema: merchantVisitHistoryResponseSchema } },
    },
    400: { description: 'Revisá el identificador, el límite o el cursor de paginación' },
    401: profileUnauthorized,
    403: { description: 'Solo el dueño puede consultar el historial del comercio' },
    404: { description: 'No encontramos este comercio' },
    503: sessionsUnavailable,
  },
});

const merchantStaffPath = `${merchantPaths.base}/{merchantId}/staff`;
const merchantStaffParams = z.object({ merchantId: z.uuid() });
const merchantStaffErrors = {
  400: { description: 'Revisá los datos enviados' },
  401: profileUnauthorized,
  403: { description: 'Solo el dueño con email verificado puede gestionar empleados' },
  503: sessionsUnavailable,
};

registry.registerPath({
  method: 'get',
  path: merchantStaffPath,
  description:
    'Lista el equipo del comercio del dueño (RN-21) y las búsquedas por email que le quedan en la hora (RNF-08).',
  security: [{ bearerToken: [] }],
  request: { params: merchantStaffParams },
  responses: {
    ...merchantStaffErrors,
    200: {
      description: 'Empleados del comercio',
      content: { 'application/json': { schema: merchantStaffListResponseSchema } },
    },
    404: merchantNotFoundResponse,
  },
});

registry.registerPath({
  method: 'post',
  path: merchantStaffPath,
  description:
    'Agrega como empleado a un cliente activo con email verificado (RN-21). El dueño dispone de 20 búsquedas por hora (RNF-08).',
  security: [{ bearerToken: [] }],
  request: {
    params: merchantStaffParams,
    body: {
      required: true,
      content: { 'application/json': { schema: addMerchantStaffRequestSchema } },
    },
  },
  responses: {
    ...merchantStaffErrors,
    201: {
      description: 'Empleado agregado',
      content: { 'application/json': { schema: merchantStaffMemberSchema } },
    },
    404: {
      description: 'No encontramos este comercio o no hay una cuenta verificada con ese email',
    },
    409: { description: 'La cuenta ya es miembro del comercio' },
    429: rateLimitResponse,
  },
});

registry.registerPath({
  method: 'delete',
  path: `${merchantStaffPath}/{userId}`,
  description:
    'Quita la membresía de empleado de este comercio. La revocación rige desde el siguiente pedido (RN-21).',
  security: [{ bearerToken: [] }],
  request: { params: merchantStaffParams.extend({ userId: z.uuid() }) },
  responses: {
    ...merchantStaffErrors,
    204: { description: 'Empleado quitado' },
    404: { description: 'No encontramos este comercio o este empleado' },
  },
});

const merchantImagePath = `${merchantPaths.base}/{merchantId}/images/{kind}`;
const merchantImageParams = z.object({ merchantId: z.uuid(), kind: merchantImageKindSchema });
const merchantImageErrors = {
  401: profileUnauthorized,
  403: { description: 'Se requiere ser dueño del comercio y tener el email verificado' },
  404: merchantNotFoundResponse,
  503: storageUnavailable,
};

registry.registerPath({
  method: 'post',
  path: `${merchantImagePath}/upload-url`,
  description: 'El dueño solicita una subida firmada para el logo o la portada (RN-17).',
  security: [{ bearerToken: [] }],
  request: {
    params: merchantImageParams,
    body: { required: true, content: { 'application/json': { schema: photoUploadRequestSchema } } },
  },
  responses: {
    ...merchantImageErrors,
    201: {
      description: 'Subida firmada',
      content: { 'application/json': { schema: photoUploadResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados y el formato de la imagen' },
    429: rateLimitResponse,
  },
});

registry.registerPath({
  method: 'put',
  path: merchantImagePath,
  description:
    'Confirma la ruta firmada del logo o la portada. La API acepta JPG, PNG y WebP de hasta 2 MB (RN-17).',
  security: [{ bearerToken: [] }],
  request: {
    params: merchantImageParams,
    body: {
      required: true,
      content: { 'application/json': { schema: confirmPhotoRequestSchema } },
    },
  },
  responses: {
    ...merchantImageErrors,
    200: {
      description: 'Imágenes públicas del comercio actualizadas',
      content: { 'application/json': { schema: merchantImagesResponseSchema } },
    },
    400: { description: 'La ruta no corresponde a la imagen o el archivo incumple RN-17' },
  },
});

const menuApiPath = (path: string) => `/api/v1/merchants${path.replace(/:([A-Za-z]+)/g, '{$1}')}`;
const menuAuthErrors = {
  401: profileUnauthorized,
  403: { description: 'Se requiere ser dueño del comercio y tener el email verificado' },
  404: merchantNotFoundResponse,
};
const menuResponses = {
  400: { description: 'Revisá los datos enviados' },
  409: { description: 'Ya existe una categoría con ese nombre' },
  503: sessionsUnavailable,
};

registry.registerPath({
  method: 'get',
  path: menuApiPath('/:slug/menu'),
  security: [],
  request: { params: z.object({ slug: merchantSlugSchema }) },
  responses: {
    200: {
      description: 'Menú público del comercio activo',
      content: { 'application/json': { schema: menuResponseSchema } },
    },
    404: merchantNotFoundResponse,
  },
});
registry.registerPath({
  method: 'get',
  path: menuApiPath('/:merchantId/menu/management'),
  security: [{ bearerToken: [] }],
  request: { params: z.object({ merchantId: z.uuid() }) },
  responses: {
    ...menuAuthErrors,
    200: {
      description: 'Menú de gestión, incluidos los productos archivados',
      content: { 'application/json': { schema: managedMenuResponseSchema } },
    },
  },
});
registry.registerPath({
  method: 'post',
  path: menuApiPath('/:merchantId/menu/categories'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: createMenuCategoryRequestSchema } },
    },
  },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    201: {
      description: 'Categoría creada',
      content: { 'application/json': { schema: menuCategorySummaryResponseSchema } },
    },
  },
});
registry.registerPath({
  method: 'patch',
  path: menuApiPath('/:merchantId/menu/categories/:categoryId'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid(), categoryId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: updateMenuCategoryRequestSchema } },
    },
  },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    200: {
      description: 'Categoría actualizada',
      content: { 'application/json': { schema: menuCategorySummaryResponseSchema } },
    },
  },
});
registry.registerPath({
  method: 'put',
  path: menuApiPath('/:merchantId/menu/categories/order'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: reorderMenuCategoriesRequestSchema } },
    },
  },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    204: { description: 'Categorías reordenadas' },
  },
});
registry.registerPath({
  method: 'post',
  path: menuApiPath('/:merchantId/menu/items'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: createMenuItemRequestSchema } },
    },
  },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    201: {
      description: 'Producto creado',
      content: { 'application/json': { schema: menuItemResponseSchema } },
    },
  },
});
registry.registerPath({
  method: 'patch',
  path: menuApiPath('/:merchantId/menu/items/:itemId'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid(), itemId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: updateMenuItemRequestSchema } },
    },
  },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    200: {
      description: 'Producto actualizado',
      content: { 'application/json': { schema: menuItemResponseSchema } },
    },
  },
});
registry.registerPath({
  method: 'put',
  path: menuApiPath('/:merchantId/menu/categories/:categoryId/items/order'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid(), categoryId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: reorderMenuItemsRequestSchema } },
    },
  },
  responses: { ...menuAuthErrors, ...menuResponses, 204: { description: 'Productos reordenados' } },
});
registry.registerPath({
  method: 'patch',
  path: menuApiPath('/:merchantId/menu/items/:itemId/availability'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid(), itemId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: setMenuItemAvailabilityRequestSchema } },
    },
  },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    200: {
      description: 'Disponibilidad actualizada',
      content: { 'application/json': { schema: menuItemResponseSchema } },
    },
  },
});
registry.registerPath({
  method: 'post',
  path: menuApiPath('/:merchantId/menu/items/:itemId/archive'),
  security: [{ bearerToken: [] }],
  request: { params: z.object({ merchantId: z.uuid(), itemId: z.uuid() }) },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    204: { description: 'Producto archivado; sus recompensas quedan inactivas (RN-26)' },
  },
});
registry.registerPath({
  method: 'post',
  path: menuApiPath('/:merchantId/menu/items/:itemId/photo/upload-url'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid(), itemId: z.uuid() }),
    body: { required: true, content: { 'application/json': { schema: photoUploadRequestSchema } } },
  },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    201: {
      description: 'Subida de la foto firmada',
      content: { 'application/json': { schema: photoUploadResponseSchema } },
    },
  },
});
registry.registerPath({
  method: 'put',
  path: menuApiPath('/:merchantId/menu/items/:itemId/photo'),
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid(), itemId: z.uuid() }),
    body: {
      required: true,
      content: { 'application/json': { schema: confirmPhotoRequestSchema } },
    },
  },
  responses: {
    ...menuAuthErrors,
    ...menuResponses,
    200: {
      description: 'Foto del producto confirmada',
      content: { 'application/json': { schema: menuItemPhotoResponseSchema } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: `${publicReviewPaths.base}/{slug}/reviews`,
  description:
    'Lista las reseñas publicadas y no borradas de un comercio activo, de la más nueva a la más vieja, con el nombre de pila del autor (o "Usuario dado de baja", RN-23), sus productos, fotos y respuesta del dueño. Paginación por cursor. Público: sin sesión responde con Cache-Control public, max-age=60; con sesión, no-store.',
  security: [],
  request: {
    params: z.object({ slug: merchantSlugSchema.describe('Slug público del comercio') }),
    query: publicReviewListQuerySchema,
  },
  responses: {
    200: {
      description: 'Página de reseñas publicadas del comercio',
      content: { 'application/json': { schema: publicReviewListResponseSchema } },
    },
    400: { description: 'Revisá los parámetros de consulta o el cursor de paginación' },
    404: merchantNotFoundResponse,
  },
});

registry.registerPath({
  method: 'get',
  path: `${publicReviewPaths.base}/{merchantId}/reviews/management`,
  description:
    'Lista reseñas publicadas y sus totales para el dueño verificado de un comercio activo (HU-18).',
  security: [{ bearerToken: [] }],
  request: {
    params: z.object({ merchantId: z.uuid() }),
    query: managedReviewListQuerySchema,
  },
  responses: {
    200: {
      description: 'Página privada de reseñas y totales por filtro',
      headers: { 'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } } },
      content: { 'application/json': { schema: managedReviewListResponseSchema } },
    },
    400: { description: 'Identificador, filtro o cursor inválido' },
    401: { description: 'Iniciá sesión' },
    403: { description: 'Se requiere dueño con email verificado' },
    404: merchantNotFoundResponse,
  },
});

registry.registerPath({
  method: 'post',
  path: reviewPaths.base,
  description:
    'Publica una reseña sobre una visita verificada, no anulada, de menos de 7 días y sin reseña previa (HU-10, RN-08, RN-10 a RN-12, RN-14). Actualiza la Puntuación del comercio y de cada producto del menú reseñado en la misma transacción.',
  security: [{ bearerToken: [] }],
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: createReviewRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Reseña publicada',
      headers: {
        Location: {
          description: 'Ruta de la reseña creada',
          schema: { type: 'string' },
        },
      },
      content: { 'application/json': { schema: reviewResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados o los productos reseñados' },
    401: profileUnauthorized,
    403: {
      description: 'Se requiere un cliente verificado y no ser miembro del comercio reseñado',
    },
    404: { description: 'No encontramos esta visita' },
    409: {
      description:
        'El comercio está desactivado, la visita fue anulada, venció el plazo de 7 días o ya tiene reseña',
    },
    503: sessionsUnavailable,
  },
});

const reviewPhotosPath = `${reviewPhotoPaths.base}/{reviewId}/photos`;
const reviewPhotoErrors = {
  401: profileUnauthorized,
  403: { description: 'Solo clientes con el email verificado' },
  404: { description: 'No encontramos esta reseña entre las tuyas' },
  409: {
    description:
      'La reseña ya tiene 3 fotos o no se puede editar: pasaron 48 h, está oculta o fue borrada',
  },
};

registry.registerPath({
  method: 'post',
  path: `${reviewPhotosPath}/upload-url`,
  description:
    'Firma la subida de una foto de la reseña propia a una ruta que elige la API (RN-17). Solo dentro de las 48 h de edición (RN-13) y con menos de 3 fotos. Gasta una de las 20 subidas diarias (RNF-08).',
  security: [{ bearerToken: [] }],
  request: {
    params: reviewPhotoParamsSchema,
    body: { required: true, content: { 'application/json': { schema: photoUploadRequestSchema } } },
  },
  responses: {
    201: {
      description: 'Subida firmada',
      content: { 'application/json': { schema: photoUploadResponseSchema } },
    },
    400: { description: 'La imagen tiene que ser JPG, PNG o WebP' },
    ...reviewPhotoErrors,
    429: rateLimitResponse,
    503: storageUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: reviewPhotosPath,
  description:
    'Confirma la foto subida: la ruta tiene que ser de esta reseña y el archivo JPG, PNG o WebP de 2 MB como máximo (RN-17). Ocupa el primer lugar libre de los tres. Confirmar dos veces la misma ruta devuelve la foto ya guardada.',
  security: [{ bearerToken: [] }],
  request: {
    params: reviewPhotoParamsSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: confirmPhotoRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Foto agregada',
      content: { 'application/json': { schema: reviewPhotoResponseSchema } },
    },
    200: {
      description: 'La foto ya estaba agregada',
      content: { 'application/json': { schema: reviewPhotoResponseSchema } },
    },
    400: { description: 'La ruta no es de esta reseña o la imagen no es válida' },
    ...reviewPhotoErrors,
    503: storageUnavailable,
  },
});

registry.registerPath({
  method: 'delete',
  path: `${reviewPhotosPath}/{photoId}`,
  description:
    'Quita una foto de la reseña propia dentro de las 48 h de edición y borra el archivo del bucket (RN-13, RN-17).',
  security: [{ bearerToken: [] }],
  request: { params: reviewPhotoItemParamsSchema },
  responses: {
    204: { description: 'Foto quitada' },
    ...reviewPhotoErrors,
  },
});

registry.registerPath({
  method: 'patch',
  path: `${reviewPaths.base}/{reviewId}`,
  description:
    'Edita la reseña propia durante las 48 h siguientes a publicarla, si no está oculta ni borrada (RN-13). Cambia todo menos la visita: los campos opcionales con null se borran y items reemplaza la lista completa. Recalcula la Puntuación del comercio y de los productos (RN-14).',
  security: [{ bearerToken: [] }],
  request: {
    params: reviewParamsSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: updateReviewRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Reseña editada',
      content: { 'application/json': { schema: reviewResponseSchema } },
    },
    400: { description: 'Revisá los datos enviados o los productos reseñados' },
    401: profileUnauthorized,
    403: {
      description: 'Se requiere un cliente verificado y no ser miembro del comercio reseñado',
    },
    404: { description: 'No encontramos esta reseña entre las tuyas' },
    409: {
      description:
        'Pasaron las 48 h de edición, la reseña está oculta o borrada, o el comercio está desactivado',
    },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'delete',
  path: `${reviewPaths.base}/{reviewId}`,
  description:
    'Borra la reseña propia en cualquier momento (RN-13). Es un borrado lógico: deja de verse y de contar en la Puntuación (RN-14), sus fotos se borran del bucket (RN-17) y la visita sigue ocupada (RN-11).',
  security: [{ bearerToken: [] }],
  request: { params: reviewParamsSchema },
  responses: {
    204: { description: 'Reseña borrada' },
    401: profileUnauthorized,
    403: { description: 'Se requiere un cliente verificado' },
    404: { description: 'No encontramos esta reseña entre las tuyas, o ya estaba borrada' },
    503: sessionsUnavailable,
  },
});

const reviewReplyPath = `${reviewReplyPaths.base}/{reviewId}/reply`;

registry.registerPath({
  method: 'post',
  path: reviewReplyPath,
  description:
    'Crea la respuesta pública del dueño a una reseña publicada de su comercio, de hasta 1000 caracteres (RN-18). Solo una por reseña; los empleados no pueden responder.',
  security: [{ bearerToken: [] }],
  request: {
    params: reviewParamsSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: reviewReplyRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Respuesta creada',
      content: { 'application/json': { schema: reviewReplyResponseSchema } },
    },
    400: { description: 'Revisá el texto de la respuesta' },
    401: profileUnauthorized,
    403: { description: 'Solo el dueño verificado del comercio puede responder reseñas' },
    404: { description: 'No encontramos esta reseña o el comercio está desactivado' },
    409: { description: 'La reseña ya tiene una respuesta o está oculta' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'patch',
  path: reviewReplyPath,
  description:
    'Edita la respuesta del dueño a una reseña publicada de su comercio, sin límite de tiempo (RN-18).',
  security: [{ bearerToken: [] }],
  request: {
    params: reviewParamsSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: reviewReplyRequestSchema } },
    },
  },
  responses: {
    200: {
      description: 'Respuesta editada',
      content: { 'application/json': { schema: reviewReplyResponseSchema } },
    },
    400: { description: 'Revisá el texto de la respuesta' },
    401: profileUnauthorized,
    403: { description: 'Solo el dueño verificado del comercio puede editar la respuesta' },
    404: { description: 'No encontramos esta reseña o todavía no tiene una respuesta' },
    409: { description: 'La reseña está oculta' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'delete',
  path: reviewReplyPath,
  description:
    'Borra la respuesta del dueño en cualquier momento; después puede volver a responder (RN-18).',
  security: [{ bearerToken: [] }],
  request: { params: reviewParamsSchema },
  responses: {
    204: { description: 'Respuesta borrada' },
    401: profileUnauthorized,
    403: { description: 'Solo el dueño verificado del comercio puede borrar la respuesta' },
    404: { description: 'No encontramos esta reseña o todavía no tiene una respuesta' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${reviewPaths.base}/{reviewId}/flags`,
  description:
    'Denuncia una reseña publicada con un motivo (RN-16). Una denuncia por persona y reseña, hasta 10 por día. El administrador no denuncia (RN-27).',
  security: [{ bearerToken: [] }],
  request: {
    params: reviewParamsSchema,
    body: {
      required: true,
      content: { 'application/json': { schema: createReviewFlagRequestSchema } },
    },
  },
  responses: {
    201: {
      description: 'Denuncia registrada',
      content: { 'application/json': { schema: reviewFlagResponseSchema } },
    },
    400: { description: 'Revisá el motivo de la denuncia' },
    401: profileUnauthorized,
    403: { description: 'Se requiere un cliente verificado; el administrador no denuncia' },
    404: { description: 'No encontramos esta reseña' },
    409: { description: 'Ya denunciaste esta reseña' },
    429: { description: 'Llegaste al límite de 10 denuncias por día' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: `${reviewPaths.base}/{reviewId}`,
  description:
    'Devuelve la reseña propia, incluso si está oculta por moderación (RN-16). Para cualquier otro usuario responde 404.',
  security: [{ bearerToken: [] }],
  request: { params: reviewParamsSchema },
  responses: {
    200: {
      description: 'Reseña propia con su estado de moderación',
      content: { 'application/json': { schema: ownReviewResponseSchema } },
    },
    401: profileUnauthorized,
    403: { description: 'Se requiere un cliente verificado' },
    404: { description: 'No encontramos esta reseña entre las tuyas' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: `${reviewModerationPaths.base}${reviewModerationPaths.flags}`,
  description:
    'Cola de moderación: denuncias abiertas de la más vieja a la más nueva, con la reseña embebida (RN-16). Solo administradores.',
  security: [{ bearerToken: [] }],
  request: { query: adminReviewFlagListQuerySchema },
  responses: {
    200: {
      description: 'Denuncias abiertas',
      content: { 'application/json': { schema: adminReviewFlagListResponseSchema } },
    },
    400: { description: 'El cursor no es válido' },
    401: profileUnauthorized,
    403: adminForbidden,
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: `${reviewModerationPaths.base}${reviewModerationPaths.moderation}`,
  description:
    'Denuncias abiertas agrupadas por reseña o reseñas ocultas. Solo administradores (RN-16).',
  security: [{ bearerToken: [] }],
  request: { query: adminModerationQuerySchema },
  responses: {
    200: {
      description: 'Página y totales de moderación',
      content: { 'application/json': { schema: adminModerationResponseSchema } },
    },
    400: { description: 'La vista o el cursor no son válidos' },
    401: profileUnauthorized,
    403: adminForbidden,
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${reviewModerationPaths.base}/review-flags/{flagId}/accept`,
  description:
    'Acepta la denuncia: oculta la reseña si sigue publicada, la descuenta de la Puntuación (RN-14) y resuelve todas las denuncias abiertas de esa reseña (RN-16).',
  security: [{ bearerToken: [] }],
  request: { params: reviewFlagItemParamsSchema },
  responses: {
    200: {
      description: 'Denuncias resueltas y si la reseña quedó oculta',
      content: { 'application/json': { schema: acceptReviewFlagResponseSchema } },
    },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos esta denuncia' },
    409: { description: 'Esta denuncia ya fue resuelta' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${reviewModerationPaths.base}/review-flags/{flagId}/reject`,
  description:
    'Rechaza la denuncia sin cambiar la reseña y resuelve todas las denuncias abiertas de esa reseña (RN-16).',
  security: [{ bearerToken: [] }],
  request: { params: reviewFlagItemParamsSchema },
  responses: {
    200: {
      description: 'Denuncias resueltas',
      content: { 'application/json': { schema: rejectReviewFlagResponseSchema } },
    },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos esta denuncia' },
    409: { description: 'Esta denuncia ya fue resuelta' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${reviewModerationPaths.base}/reviews/{reviewId}/hide`,
  description:
    'Oculta una reseña publicada sin denuncia y la descuenta de la Puntuación (RN-14, RN-16). Registra review.hidden.',
  security: [{ bearerToken: [] }],
  request: {
    params: reviewParamsSchema,
    body: { content: { 'application/json': { schema: hideReviewRequestSchema } } },
  },
  responses: {
    204: { description: 'Reseña ocultada' },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos esta reseña, o ya estaba borrada' },
    409: { description: 'La reseña ya está oculta' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'post',
  path: `${reviewModerationPaths.base}/reviews/{reviewId}/restore`,
  description:
    'Restaura una reseña oculta y la suma de vuelta a la Puntuación (RN-14, RN-16). No se puede restaurar una reseña de visita anulada ni una borrada. Registra review.restored.',
  security: [{ bearerToken: [] }],
  request: { params: reviewParamsSchema },
  responses: {
    204: { description: 'Reseña restaurada' },
    401: profileUnauthorized,
    403: adminForbidden,
    404: { description: 'No encontramos esta reseña, o ya estaba borrada' },
    409: { description: 'La reseña no está oculta o su visita está anulada' },
    503: sessionsUnavailable,
  },
});

registry.registerPath({
  method: 'get',
  path: menuCatalogPaths.base,
  description:
    'Lista pública de platos disponibles de comercios activos, filtrable por búsqueda, tipo, etiqueta, precio máximo y abierto ahora, ordenada por Puntaje ajustado (RN-15) o precio. Sin datos personales (RN-14, RN-15, RN-24, RN-26, RN-40, RN-41).',
  security: [],
  request: { query: menuItemCatalogQuerySchema },
  responses: {
    200: {
      description: 'Página de platos disponibles con datos de su comercio',
      content: { 'application/json': { schema: publicMenuItemCatalogResponseSchema } },
    },
    400: { description: 'Revisá los filtros o el cursor de paginación' },
    429: rateLimitResponse,
  },
});

registry.registerPath({
  method: 'get',
  path: `${merchantCategoryLeadersPaths.base}${merchantCategoryLeadersPaths.leaders}`,
  description:
    'Categorías de comercios desde merchant_types, ganador abierto ahora de cada categoría y podio top 3 de comercios con sellos canjeados y mejores reseñas positivas. Sin exponer conteos internos (RN-06, RN-07, RN-14, RN-15, RN-24, RN-40, RN-41).',
  security: [],
  request: { query: emptyCategoryLeadersQuerySchema },
  responses: {
    200: {
      description: 'Categorías activas y un comercio ganador abierto por categoría',
      content: { 'application/json': { schema: merchantCategoryLeadersResponseSchema } },
    },
    400: { description: 'Este endpoint no admite parámetros de consulta' },
    429: rateLimitResponse,
  },
});

registry.registerPath({
  method: 'get',
  path: `${homePaths.base}${homePaths.highlights}`,
  description:
    'Destacados de la portada: hasta 10 comercios y 10 platos por Puntaje ajustado, con 2 platos por comercio como máximo (RN-14, RN-15, RN-24, RN-26, RN-41, RN-47).',
  security: [],
  request: { query: homeHighlightsQuerySchema },
  responses: {
    200: {
      description: 'Comercios y platos destacados',
      content: { 'application/json': { schema: homeHighlightsResponseSchema } },
    },
    400: { description: 'Este endpoint no admite parámetros de consulta' },
    429: rateLimitResponse,
  },
});

const generator = new OpenApiGeneratorV31(registry.definitions);

export const openApiDocument = generator.generateDocument({
  openapi: '3.1.0',
  info: { title: 'Cartio API', version: '1.0.0' },
});
