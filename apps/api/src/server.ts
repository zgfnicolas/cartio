import { createServer } from 'node:http';
import { createApp } from './app.ts';
import { loadEnv, type Env } from './config/env.ts';
import { createDb } from './db/client.ts';
import { pingDatabase } from './db/ping.ts';
import { logger } from './logger.ts';
import { createAccessTokenService } from './lib/access-token.ts';
import { loadMailConfig, type MailConfig } from './lib/mail/mail-config.ts';
import { createMailer } from './lib/mail/mailer.ts';
import { createMailTransport } from './lib/mail/transports.ts';
import { createImageStorage } from './lib/storage/storage.ts';
import { loadStorageConfig, type StorageConfig } from './lib/storage/storage-config.ts';
import { requireAuth } from './middlewares/authentication.ts';
import {
  createEmbeddingTaskQueue,
  passageEmbedder,
} from './modules/assistant/assistant-embeddings.ts';
import { reconcileMissingEmbeddings } from './modules/assistant/assistant-embeddings-reconcile.ts';
import { backfillReviewRedaction } from './modules/reviews/reviews-redaction-backfill.ts';
import { createReviewsRedactionRepository } from './modules/reviews/reviews-redaction.repository.ts';
import { runEmbeddingsStartup } from './modules/assistant/assistant-embeddings-startup.ts';
import { createAssistantController } from './modules/assistant/assistant.controller.ts';
import { createAssistantCatalogRepository } from './modules/assistant/assistant-catalog.repository.ts';
import { createAssistantCatalogService } from './modules/assistant/assistant-catalog.service.ts';
import { createAssistantEntityLinkingRepository } from './modules/assistant/assistant-entity-linking.repository.ts';
import { createAssistantPlanCacheRepository } from './modules/assistant/assistant-plan-cache.repository.ts';
import { createAssistantPlanCacheService } from './modules/assistant/assistant-plan-cache.service.ts';
import { createAssistantQueryUnderstandingService } from './modules/assistant/assistant-query-understanding.service.ts';
import { createAssistantProviderChainService } from './modules/assistant/assistant-provider-chain.service.ts';
import { createAssistantProviderStateRepository } from './modules/assistant/assistant-provider-state.repository.ts';
import { createProviderLanguageModel } from './modules/assistant/assistant-providers.registry.ts';
import { AssistantLoopError } from './modules/assistant/assistant-loop.errors.ts';
import { createAssistantLoopService } from './modules/assistant/assistant-loop.service.ts';
import { createAssistantQuotaRepository } from './modules/assistant/assistant-quota.repository.ts';
import { createAssistantQuotaService } from './modules/assistant/assistant-quota.service.ts';
import { createAssistantRouter } from './modules/assistant/assistant.routes.ts';
import { createAssistantService } from './modules/assistant/assistant.service.ts';
import { createAssistantCatalogNamesRepository } from './modules/assistant/assistant-catalog-names.repository.ts';
import { createCachedCatalogNames } from './modules/assistant/assistant-redaction.ts';
import { createAssistantContextService } from './modules/assistant/assistant-context.service.ts';
import { createAssistantMemoryFactsService } from './modules/assistant/assistant-memory-facts.service.ts';
import { createAssistantMemoryRepository } from './modules/assistant/assistant-memory.repository.ts';
import { createAssistantMemoryService } from './modules/assistant/assistant-memory.service.ts';
import { createAssistantSearchService } from './modules/assistant/assistant-search.service.ts';
import { createAssistantTools } from './modules/assistant/assistant-tools.ts';
import {
  createAdminMerchantRepository,
  createAdminMerchantTransaction,
} from './modules/admin/admin-merchants.repository.ts';
import { createAdminMerchantRouter } from './modules/admin/admin-merchants.routes.ts';
import { createAdminMerchantService } from './modules/admin/admin-merchants.service.ts';
import {
  createDeactivationRepository,
  createDeactivationTransaction,
} from './modules/auth/auth-deactivation.repository.ts';
import { createPasswordRepository } from './modules/auth/auth-password.repository.ts';
import { createPasswordRouter } from './modules/auth/auth-password.routes.ts';
import { createPasswordService } from './modules/auth/auth-password.service.ts';
import { createDeactivationRouter } from './modules/auth/auth-deactivation.routes.ts';
import { createAccountSessionsRepository } from './modules/auth/auth-account-sessions.repository.ts';
import { createAccountSessionsRouter } from './modules/auth/auth-account-sessions.routes.ts';
import { createAccountSessionsService } from './modules/auth/auth-account-sessions.service.ts';
import { createDeactivationService } from './modules/auth/auth-deactivation.service.ts';
import { createProfileRepository } from './modules/auth/auth-profile.repository.ts';
import { createProfileRouter } from './modules/auth/auth-profile.routes.ts';
import { createMerchantMembershipsRepository } from './modules/merchants/merchants-memberships.repository.ts';
import { createMerchantMembershipsRouter } from './modules/merchants/merchants-memberships.routes.ts';
import { createMerchantMembershipsService } from './modules/merchants/merchants-memberships.service.ts';
import { createProfileService } from './modules/auth/auth-profile.service.ts';
import { createAccountRateLimits } from './modules/auth/auth-rate-limits.ts';
import {
  createAuthRepository,
  createOwnerAccountTransaction,
} from './modules/auth/auth.repository.ts';
import { createAuthSessionsRepository } from './modules/auth/auth-sessions.repository.ts';
import { createAuthSessionsService } from './modules/auth/auth-sessions.service.ts';
import {
  authUnavailable,
  createAuthRouter,
  createAuthSessionsRouter,
} from './modules/auth/auth.routes.ts';
import { createAuthService, createOwnerAccountService } from './modules/auth/auth.service.ts';
import { createMerchantFavoritesRepository } from './modules/merchants/merchants-favorites.repository.ts';
import { createMerchantFavoritesRouter } from './modules/merchants/merchants-favorites.routes.ts';
import { createMerchantFavoritesService } from './modules/merchants/merchants-favorites.service.ts';
import { createMerchantImagesService } from './modules/merchants/merchants-images.service.ts';
import { createMerchantCategoryLeadersRepository } from './modules/merchants/merchants-category-leaders.repository.ts';
import { createMerchantCategoryLeadersRouter } from './modules/merchants/merchants-category-leaders.routes.ts';
import { createMerchantCategoryLeadersService } from './modules/merchants/merchants-category-leaders.service.ts';
import { createMerchantListingRepository } from './modules/merchants/merchants-listing.repository.ts';
import { createMerchantListingRouter } from './modules/merchants/merchants-listing.routes.ts';
import { createMerchantListingService } from './modules/merchants/merchants-listing.service.ts';
import { createMerchantMapRepository } from './modules/merchants/merchants-map.repository.ts';
import { createMerchantMapRouter } from './modules/merchants/merchants-map.routes.ts';
import { createMerchantMapService } from './modules/merchants/merchants-map.service.ts';
import { createMerchantAnalyticsRepository } from './modules/merchants/merchants-analytics.repository.ts';
import { createMerchantAnalyticsService } from './modules/merchants/merchants-analytics.service.ts';
import { createMerchantMetricsRepository } from './modules/merchants/merchants-metrics.repository.ts';
import { createMerchantMetricsRouter } from './modules/merchants/merchants-metrics.routes.ts';
import { createMerchantMetricsService } from './modules/merchants/merchants-metrics.service.ts';
import { createMerchantNearbyRepository } from './modules/merchants/merchants-nearby.repository.ts';
import { createMerchantNearbyRouter } from './modules/merchants/merchants-nearby.routes.ts';
import { createMerchantNearbyService } from './modules/merchants/merchants-nearby.service.ts';
import { createMerchantOnboardingRouter } from './modules/merchants/merchants-onboarding.routes.ts';
import { createMerchantOnboardingService } from './modules/merchants/merchants-onboarding.service.ts';
import { createMerchantStaffTransaction } from './modules/merchants/merchants-staff.repository.ts';
import { createMerchantStaffRouter } from './modules/merchants/merchants-staff.routes.ts';
import { createMerchantStaffService } from './modules/merchants/merchants-staff.service.ts';
import {
  createMerchantRepository,
  lockOwnedMerchant,
} from './modules/merchants/merchants.repository.ts';
import { createRewardRepository } from './modules/redemptions/redemptions-rewards.repository.ts';
import { createRewardRouter } from './modules/redemptions/redemptions-rewards.routes.ts';
import { createRewardService } from './modules/redemptions/redemptions-rewards.service.ts';
import { createStampCardsRepository } from './modules/redemptions/redemptions-cards.repository.ts';
import { createStampCardsRouter } from './modules/redemptions/redemptions-cards.routes.ts';
import { createStampCardsService } from './modules/redemptions/redemptions-cards.service.ts';
import { createRedemptionCancellationRepository } from './modules/redemptions/redemptions-cancellation.repository.ts';
import { createRedemptionCancellationService } from './modules/redemptions/redemptions-cancellation.service.ts';
import { createRedemptionsAssistantRepository } from './modules/redemptions/redemptions-assistant.repository.ts';
import { createRedemptionsAssistantService } from './modules/redemptions/redemptions-assistant.service.ts';
import { createCashierRedemptionRepository } from './modules/redemptions/redemptions-cashier.repository.ts';
import { createCashierRedemptionsRouter } from './modules/redemptions/redemptions-cashier.routes.ts';
import { createCashierRedemptionService } from './modules/redemptions/redemptions-cashier.service.ts';
import { createRedemptionRepository } from './modules/redemptions/redemptions.repository.ts';
import { createCustomerRedemptionsRouter } from './modules/redemptions/redemptions.routes.ts';
import { createRedemptionService } from './modules/redemptions/redemptions.service.ts';
import { createMerchantRouter } from './modules/merchants/merchants.routes.ts';
import { createMerchantService } from './modules/merchants/merchants.service.ts';
import { createStampProgramRepository } from './modules/stamps/stamps-program.repository.ts';
import { createStampProgramRouter } from './modules/stamps/stamps-program.routes.ts';
import { createStampProgramService } from './modules/stamps/stamps-program.service.ts';
import { createMenuRepository } from './modules/menu/menu.repository.ts';
import { createMenuRouter } from './modules/menu/menu.routes.ts';
import { createMenuService } from './modules/menu/menu.service.ts';
import { createHomeRouter } from './modules/home/home.routes.ts';
import { createHomeService } from './modules/home/home.service.ts';
import { createMenuHighlightsRepository } from './modules/menu/menu-highlights.repository.ts';
import { createMenuHighlightsService } from './modules/menu/menu-highlights.service.ts';
import { createMerchantHighlightsRepository } from './modules/merchants/merchants-highlights.repository.ts';
import { createMerchantHighlightsService } from './modules/merchants/merchants-highlights.service.ts';
import { createMenuCatalogRepository } from './modules/menu/menu-catalog.repository.ts';
import { createMenuCatalogRouter } from './modules/menu/menu-catalog.routes.ts';
import { createMenuCatalogService } from './modules/menu/menu-catalog.service.ts';
import { createMenuAssistantRepository } from './modules/menu/menu-assistant.repository.ts';
import { createMenuAssistantService } from './modules/menu/menu-assistant.service.ts';
import { createMerchantAssistantRepository } from './modules/merchants/merchants-assistant.repository.ts';
import { createMerchantAssistantService } from './modules/merchants/merchants-assistant.service.ts';
import { createPublicReviewsRepository } from './modules/reviews/reviews-public.repository.ts';
import { createPublicReviewsRouter } from './modules/reviews/reviews-public.routes.ts';
import {
  createManagedReviewsService,
  createPublicReviewsService,
} from './modules/reviews/reviews-public.service.ts';
import { createReviewPhotosRepository } from './modules/reviews/reviews-photos.repository.ts';
import { createReviewFlagsRouter } from './modules/reviews/reviews-flags.routes.ts';
import { createReviewFlagsService } from './modules/reviews/reviews-flags.service.ts';
import { createReviewFlagsRepository } from './modules/reviews/reviews-flags.repository.ts';
import { createReviewModerationRouter } from './modules/reviews/reviews-moderation.routes.ts';
import { createReviewModerationService } from './modules/reviews/reviews-moderation.service.ts';
import { createReviewModerationRepository } from './modules/reviews/reviews-moderation.repository.ts';
import { createReviewPhotosRouter } from './modules/reviews/reviews-photos.routes.ts';
import { createReviewPhotosService } from './modules/reviews/reviews-photos.service.ts';
import { createReviewRepliesRepository } from './modules/reviews/reviews-replies.repository.ts';
import { createReviewRepliesRouter } from './modules/reviews/reviews-replies.routes.ts';
import { createReviewRepliesService } from './modules/reviews/reviews-replies.service.ts';
import { createReviewsRepository } from './modules/reviews/reviews.repository.ts';
import { createReviewsRouter } from './modules/reviews/reviews.routes.ts';
import { createReviewsService } from './modules/reviews/reviews.service.ts';
import { createReviewsAssistantRepository } from './modules/reviews/reviews-assistant.repository.ts';
import { createReviewsAssistantService } from './modules/reviews/reviews-assistant.service.ts';
import { createCheckoutRepository } from './modules/stamps/stamps-checkout.repository.ts';
import {
  createCheckoutRouter,
  createCustomerQrRouter,
} from './modules/stamps/stamps-checkout.routes.ts';
import { createCheckoutService } from './modules/stamps/stamps-checkout.service.ts';
import { createCheckoutQrTokens } from './modules/stamps/stamps-qr-token.ts';
import { createVisitReviewFlagRepository } from './modules/reviews/reviews-visit-flag.repository.ts';
import { createVisitReviewFlagService } from './modules/reviews/reviews-visit-flag.service.ts';
import { createVisitVoidTransaction } from './modules/stamps/stamps-void.repository.ts';
import { createVisitVoidRouter } from './modules/stamps/stamps-void.routes.ts';
import { createVisitVoidService } from './modules/stamps/stamps-void.service.ts';
import { createVisitHistoryRepository } from './modules/stamps/stamps-history.repository.ts';
import {
  createCustomerVisitHistoryRouter,
  createMerchantVisitHistoryRouter,
} from './modules/stamps/stamps-history.routes.ts';
import { createVisitHistoryService } from './modules/stamps/stamps-history.service.ts';

let env: Env;
let mailConfig: MailConfig;
let storageConfig: StorageConfig | null;
try {
  env = loadEnv(process.env);
  mailConfig = loadMailConfig(process.env);
  storageConfig = loadStorageConfig(process.env);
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
const authenticate =
  accessTokens &&
  requireAuth({
    verifyAccessToken: (token) => accessTokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
const auth = createAuthRouter({
  service: createAuthService({ repository: authRepository }),
  mailer,
  webOrigin: mailConfig.webOrigin,
  businessTimeZone: env.BUSINESS_TZ,
  rateLimits,
});
auth.use(
  createAuthSessionsRouter({
    service: createAuthSessionsService({
      repository: createAuthSessionsRepository(db),
      signAccessToken: accessTokens && ((principal) => accessTokens.sign(principal)),
      refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
      logger,
      demoMode: env.DEMO_MODE,
    }),
    webOrigin: mailConfig.webOrigin,
    rateLimits,
    demoMode: env.DEMO_MODE,
  }),
);
const storage = createImageStorage(storageConfig);
const merchantRepository = createMerchantRepository(db);
const merchantService = createMerchantService(
  merchantRepository,
  storage,
  undefined,
  env.BUSINESS_TZ,
);
const merchantMetricsService = createMerchantMetricsService({
  repository: createMerchantMetricsRepository(db),
  timeZone: env.BUSINESS_TZ,
});
const merchantAnalyticsService = createMerchantAnalyticsService({
  repository: createMerchantAnalyticsRepository(db),
  timeZone: env.BUSINESS_TZ,
  logger,
});
const favoritesService = createMerchantFavoritesService({
  repository: createMerchantFavoritesRepository(db),
  storage,
  timeZone: env.BUSINESS_TZ,
});
const menuRepository = createMenuRepository(db);
const embeddingQueue = createEmbeddingTaskQueue({
  onTaskError: (key, error) => {
    const separator = key.indexOf(':');
    logger.warn(
      {
        event: 'assistant.embedding_task_failed',
        entity: key.slice(0, separator),
        id: key.slice(separator + 1),
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'Falló la generación de un embedding',
    );
  },
});
const menuService = createMenuService({
  repository: menuRepository,
  withTransaction: (operation) => db.transaction((tx) => operation(createMenuRepository(tx))),
  storage,
  consumePhotoQuota: (userId) => rateLimits.consumePhotoUpload(userId),
  embedding: {
    queue: embeddingQueue,
    embed: (source) => passageEmbedder.embedMenuItem(source),
    logger: {
      warn: (fields) => logger.warn(fields, 'La cola de embeddings está llena'),
    },
  },
});
const reviewsRepository = createReviewsRepository(db);
function enqueueReviewEmbedding(reviewId: string): boolean {
  const enqueued = embeddingQueue.enqueue(`review:${reviewId}`, async () => {
    const source = await reviewsRepository.findReviewEmbeddingSource(reviewId);
    if (!source) return;
    const vector = await passageEmbedder.embedReview(source);
    await reviewsRepository.saveReviewEmbeddingIfCurrent(source, vector);
  });
  if (!enqueued) {
    logger.warn(
      { event: 'assistant.embedding_queue_full', entity: 'review', id: reviewId },
      'La cola de embeddings está llena',
    );
  }
  return enqueued;
}
const reviewsService = createReviewsService({
  repository: reviewsRepository,
  onReviewPublished: (reviewId) => {
    enqueueReviewEmbedding(reviewId);
  },
  onReviewEdited: (reviewId) => {
    enqueueReviewEmbedding(reviewId);
  },
  storage,
  logger,
});
const deactivationRepository = createDeactivationRepository(db);
const checkoutService = createCheckoutService({
  repository: createCheckoutRepository(db),
  tokens: env.QR_TOKEN_SECRET ? createCheckoutQrTokens(env.QR_TOKEN_SECRET) : undefined,
  timeZone: env.BUSINESS_TZ,
  logger,
});
const visitVoidService = createVisitVoidService({
  transaction: (run) =>
    db.transaction((tx) =>
      run({
        visits: createVisitVoidTransaction(tx),
        reviews: createVisitReviewFlagService(createVisitReviewFlagRepository(tx)),
      }),
    ),
  logger,
});
const visitHistoryService = createVisitHistoryService(createVisitHistoryRepository(db));
const menuAssistantService = createMenuAssistantService({
  repository: createMenuAssistantRepository(db),
  embedQuery: (query) => passageEmbedder.embedQuery(query),
});
const merchantAssistantService = createMerchantAssistantService({
  repository: createMerchantAssistantRepository(db),
  timeZone: env.BUSINESS_TZ,
});
const reviewsAssistantService = createReviewsAssistantService({
  repository: createReviewsAssistantRepository(db),
  embedQuery: (query) => passageEmbedder.embedQuery(query),
});
const redemptionsAssistantService = createRedemptionsAssistantService({
  repository: createRedemptionsAssistantRepository(db),
});
const assistantCatalogService = createAssistantCatalogService({
  repository: createAssistantCatalogRepository(db),
});
const assistantSearchService = createAssistantSearchService({
  menu: menuAssistantService,
  merchants: merchantAssistantService,
  reviews: reviewsAssistantService,
  redemptions: redemptionsAssistantService,
  favorites: favoritesService,
  catalog: assistantCatalogService,
});
const assistantTools = createAssistantTools(assistantSearchService, {
  onToolError: (tool, error) =>
    logger.warn(
      {
        event: 'assistant.tool_failed',
        tool,
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'Falló una herramienta del asistente',
    ),
});
// Sin proveedores configurados con clave, el bucle responde "no disponible".
const assistantProviderChain =
  env.ASSISTANT_PROVIDER_CHAIN.length > 0
    ? createAssistantProviderChainService({
        entries: env.ASSISTANT_PROVIDER_CHAIN,
        stateRepository: createAssistantProviderStateRepository(db),
        createModel: (entry) =>
          createProviderLanguageModel(entry, { groqBaseUrl: env.LLM_BASE_URL }),
        logger,
      })
    : null;
const assistantPlanCacheService = createAssistantPlanCacheService({
  repository: createAssistantPlanCacheRepository(db),
  embedQuery: (query) => passageEmbedder.embedQuery(query),
  logger,
});
const assistantQueryUnderstandingService = createAssistantQueryUnderstandingService({
  catalog: assistantCatalogService,
  repository: createAssistantEntityLinkingRepository(db),
  logger,
});
const assistantMemoryService = createAssistantMemoryService({
  repository: createAssistantMemoryRepository(db),
  timeZone: env.BUSINESS_TZ,
  logger,
});
const assistantMemoryFactsService = createAssistantMemoryFactsService({
  repository: createAssistantMemoryRepository(db),
  embedQuery: (text) => passageEmbedder.embedQuery(text),
  timeZone: env.BUSINESS_TZ,
  logger,
});
const assistantService = createAssistantService({
  memory: assistantMemoryService,
  memoryFacts: assistantMemoryFactsService,
  catalogNames: createCachedCatalogNames(() =>
    createAssistantCatalogNamesRepository(db).listNames(),
  ),
  quota: createAssistantQuotaService({
    repository: createAssistantQuotaRepository(db),
    timeZone: env.BUSINESS_TZ,
    dailyTokenLimit: assistantProviderChain ? null : env.ASSISTANT_DAILY_TOKEN_LIMIT,
  }),
  loop: createAssistantLoopService({
    providerChain: assistantProviderChain,
    planCache: assistantPlanCacheService,
    understanding: assistantQueryUnderstandingService,
    tools: assistantTools,
  }),
  context: createAssistantContextService({
    merchants: merchantAssistantService,
    menu: menuAssistantService,
  }),
  logger,
});
const assistantShutdown = new AbortController();
const assistant = createAssistantRouter({
  handleQuery: createAssistantController({
    service: assistantService,
    shutdownSignal: assistantShutdown.signal,
  }),
  authenticate: authenticate ?? authUnavailable,
  memory: { service: assistantMemoryService },
});
const profile = createProfileRouter({
  service: createProfileService({
    repository: createProfileRepository(db),
    storage,
    consumePhotoQuota: (userId) => rateLimits.consumePhotoUpload(userId),
    logger,
    demoMode: env.DEMO_MODE,
  }),
  ...(authenticate && { authenticate }),
});
profile.use(
  createAccountSessionsRouter(
    createAccountSessionsService({
      repository: createAccountSessionsRepository(db),
      demoMode: env.DEMO_MODE,
    }),
    authenticate,
  ),
);
profile.use(
  createPasswordRouter({
    service: createPasswordService({
      repository: createPasswordRepository(db),
      demoMode: env.DEMO_MODE,
    }),
    mailer,
    webOrigin: mailConfig.webOrigin,
    businessTimeZone: env.BUSINESS_TZ,
    rateLimits,
    authenticate,
  }),
);
profile.use(
  createDeactivationRouter(
    createDeactivationService({
      findCredentials: (userId) => deactivationRepository.findCredentials(userId),
      transaction: (operation) =>
        db.transaction((tx) =>
          operation({
            deactivation: createDeactivationTransaction(tx),
            redemptions: createRedemptionCancellationService(
              createRedemptionCancellationRepository(tx),
            ),
          }),
        ),
      storage,
      logger,
    }),
    authenticate,
  ),
);
profile.use(createCustomerQrRouter(checkoutService, authenticate ?? authUnavailable));
profile.use(
  createMerchantMembershipsRouter(
    createMerchantMembershipsService(createMerchantMembershipsRepository(db)),
    authenticate ?? authUnavailable,
  ),
);
profile.use(createCustomerVisitHistoryRouter(visitHistoryService, authenticate ?? authUnavailable));
profile.use(
  createStampCardsRouter(
    createStampCardsService(createStampCardsRepository(db)),
    authenticate ?? authUnavailable,
  ),
);
profile.use(
  createCustomerRedemptionsRouter(
    createRedemptionService({
      repository: createRedemptionRepository(db),
      consumeRedemptionRequest: (customerId) => rateLimits.consumeRedemptionRequest(customerId),
      logger,
    }),
    authenticate ?? authUnavailable,
  ),
);
const admin = createAdminMerchantRouter({
  service: createAdminMerchantService(
    (operation) =>
      db.transaction((transaction) =>
        operation({
          merchants: createAdminMerchantTransaction(transaction),
          owners: createOwnerAccountService(createOwnerAccountTransaction(transaction)),
          redemptions: createRedemptionCancellationService(
            createRedemptionCancellationRepository(transaction),
          ),
        }),
      ),
    {
      repository: createAdminMerchantRepository(db),
      storage,
      logger,
    },
  ),
  mailer,
  webOrigin: mailConfig.webOrigin,
  authenticate: authenticate ?? authUnavailable,
});
const app = createApp({
  env,
  checkDatabase: () => pingDatabase(db),
  auth,
  profile,
  favorites: createMerchantFavoritesRouter(favoritesService, authenticate ?? authUnavailable),
  admin,
  merchantListing: createMerchantListingRouter(
    createMerchantListingService({
      repository: createMerchantListingRepository(db),
      storage,
      timeZone: env.BUSINESS_TZ,
    }),
  ),
  home: createHomeRouter(
    createHomeService({
      merchants: createMerchantHighlightsService({
        repository: createMerchantHighlightsRepository(db),
        storage,
      }),
      menu: createMenuHighlightsService({
        repository: createMenuHighlightsRepository(db),
        storage,
      }),
      timeZone: env.BUSINESS_TZ,
    }),
  ),
  merchantCategoryLeaders: createMerchantCategoryLeadersRouter(
    createMerchantCategoryLeadersService({
      repository: createMerchantCategoryLeadersRepository(db),
      storage,
      timeZone: env.BUSINESS_TZ,
    }),
  ),
  merchantMap: createMerchantMapRouter(
    createMerchantMapService({
      repository: createMerchantMapRepository(db),
      storage,
      timeZone: env.BUSINESS_TZ,
    }),
  ),
  merchantNearby: createMerchantNearbyRouter(
    createMerchantNearbyService({
      repository: createMerchantNearbyRepository(db),
      storage,
      timeZone: env.BUSINESS_TZ,
    }),
  ),
  merchantOnboarding: createMerchantOnboardingRouter({
    service: createMerchantOnboardingService({
      mailer,
      webOrigin: mailConfig.webOrigin,
      adminContactEmail: env.ADMIN_CONTACT_EMAIL,
      logger,
    }),
    consumeRateLimit: (ip) => rateLimits.consumeMerchantOnboardingRequest(ip),
  }),
  merchantMetrics: createMerchantMetricsRouter(
    merchantMetricsService,
    authenticate ?? authUnavailable,
    (userId, merchantId) => merchantService.findMembership(userId, merchantId),
    merchantAnalyticsService,
  ),
  stampProgram: createStampProgramRouter(
    createStampProgramService({ repository: createStampProgramRepository(db) }),
    authenticate ?? authUnavailable,
    (userId, merchantId) => merchantService.findMembership(userId, merchantId),
  ),
  merchants: createMerchantRouter(
    merchantService,
    authenticate ?? authUnavailable,
    createMerchantImagesService({
      repository: merchantRepository,
      storage,
      consumePhotoQuota: (userId) => rateLimits.consumePhotoUpload(userId),
    }),
  ).use(
    createMerchantStaffRouter(
      createMerchantStaffService({
        transaction: (operation) =>
          db.transaction((tx) =>
            operation({
              staff: createMerchantStaffTransaction(tx),
              redemptions: createRedemptionCancellationService(
                createRedemptionCancellationRepository(tx),
              ),
            }),
          ),
        consumeLookupQuota: (ownerId) => rateLimits.consumeStaffLookup(ownerId),
        remainingLookups: (ownerId) => rateLimits.remainingStaffLookups(ownerId),
        logger,
      }),
      authenticate ?? authUnavailable,
      (userId, merchantId) => merchantService.findMembership(userId, merchantId),
    ),
    createCheckoutRouter(
      checkoutService,
      authenticate ?? authUnavailable,
      (userId, merchantId) => merchantService.findMembership(userId, merchantId),
      (customerId) => rateLimits.consumeMerchantQrScan(customerId),
    ),
    createVisitVoidRouter(visitVoidService, authenticate ?? authUnavailable, (userId, merchantId) =>
      merchantService.findMembership(userId, merchantId),
    ),
    createRewardRouter(
      createRewardService(
        (run) =>
          db.transaction((tx) =>
            run({
              rewards: createRewardRepository(tx),
              lockVerifiedOwner: async ({ userId, merchantId }) =>
                Boolean(await lockOwnedMerchant(tx, userId, merchantId)),
            }),
          ),
        createRewardRepository(db).listForOwner,
      ),
      authenticate ?? authUnavailable,
      (userId, merchantId) => merchantService.findMembership(userId, merchantId),
    ),
    createMerchantVisitHistoryRouter(
      visitHistoryService,
      authenticate ?? authUnavailable,
      (userId, merchantId) => merchantService.findMembership(userId, merchantId),
    ),
    createCashierRedemptionsRouter(
      createCashierRedemptionService({
        repository: createCashierRedemptionRepository(db),
        logger,
      }),
      authenticate ?? authUnavailable,
      (userId, merchantId) => merchantService.findMembership(userId, merchantId),
    ),
  ),
  menu: createMenuRouter(menuService, authenticate ?? authUnavailable, (userId, merchantId) =>
    merchantService.findMembership(userId, merchantId),
  ),
  menuCatalog: createMenuCatalogRouter(
    createMenuCatalogService({
      repository: createMenuCatalogRepository(db),
      storage,
      timeZone: env.BUSINESS_TZ,
    }),
  ),
  publicReviews: createPublicReviewsRouter(
    createPublicReviewsService({
      repository: createPublicReviewsRepository(db),
      storage,
    }),
    {
      list: createManagedReviewsService(createPublicReviewsRepository(db), storage),
      authenticate: authenticate ?? authUnavailable,
      findMembership: (userId, merchantId) => merchantService.findMembership(userId, merchantId),
    },
  ),
  reviews: createReviewsRouter(reviewsService, authenticate ?? authUnavailable),
  reviewFlags: createReviewFlagsRouter(
    createReviewFlagsService({ repository: createReviewFlagsRepository(db) }),
    authenticate ?? authUnavailable,
  ),
  reviewModeration: createReviewModerationRouter(
    createReviewModerationService({ repository: createReviewModerationRepository(db), logger }),
    authenticate ?? authUnavailable,
  ),
  reviewPhotos: createReviewPhotosRouter(
    createReviewPhotosService({
      repository: createReviewPhotosRepository(db),
      storage,
      consumePhotoQuota: (userId) => rateLimits.consumePhotoUpload(userId),
      logger,
    }),
    authenticate ?? authUnavailable,
  ),
  reviewReplies: createReviewRepliesRouter(
    createReviewRepliesService({
      repository: createReviewRepliesRepository(db),
    }),
    authenticate ?? authUnavailable,
  ),
  assistant,
});

const server = createServer(app);
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'API escuchando');
  void startBackgroundTasks();
});

/**
 * Tareas de arranque, en segundo plano y en orden (RN-42, #322): primero se anonimizan las reseñas
 * pendientes y después se completan los embeddings, así salen del texto anonimizado. Un fallo se
 * registra y no tumba el proceso; se reintenta en el próximo arranque.
 */
async function startBackgroundTasks() {
  const redactionRepository = createReviewsRedactionRepository(db);
  try {
    await backfillReviewRedaction({
      repository: redactionRepository,
      loadExceptions: (merchantId) => redactionRepository.listExceptions(merchantId),
      logger,
      signal: assistantShutdown.signal,
    });
  } catch (error) {
    logger.warn(
      {
        event: 'reviews.redaction_backfill_failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'Falló la anonimización de reseñas pendientes',
    );
  }
  await preloadEmbeddings();
}

/**
 * Calienta el modelo de embeddings y completa los pendientes, en segundo plano y sin demorar el
 * arranque ni el health check (#266). El apagado corta la reconciliación entre tandas.
 */
function preloadEmbeddings() {
  return runEmbeddingsStartup({
    enabled: env.EMBEDDINGS_PRELOAD,
    preload: () => passageEmbedder.preload(),
    logger,
    reconcile: () =>
      reconcileMissingEmbeddings({
        queue: embeddingQueue,
        logger,
        signal: assistantShutdown.signal,
        entities: [
          {
            entity: 'menu_item',
            listMissingIds: async (limit, afterId) =>
              (await menuRepository.listMenuItemsMissingEmbeddings(limit, afterId)).map(
                ({ id }) => id,
              ),
            enqueue: (itemId) => menuService.enqueueEmbedding(itemId),
          },
          {
            entity: 'review',
            listMissingIds: async (limit, afterId) =>
              (await reviewsRepository.listReviewsMissingEmbeddings(limit, afterId)).map(
                ({ id }) => id,
              ),
            enqueue: enqueueReviewEmbedding,
          },
        ],
      }),
  });
}

let shuttingDown = false;
process.once('SIGTERM', () => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Apagado ordenado iniciado');
  assistantShutdown.abort(new AssistantLoopError('shutting_down'));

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
