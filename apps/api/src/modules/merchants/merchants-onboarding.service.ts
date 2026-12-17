import {
  ONBOARDING_REQUEST_ACCEPTED_MESSAGE,
  type MerchantOnboardingRequest,
  type MerchantOnboardingResponse,
} from '@cartio/shared';
import type { Mailer } from '../../lib/mail/mailer.ts';
import { renderMail } from '../../lib/mail/templates.ts';

export class MerchantOnboardingError extends Error {
  readonly code = 'onboarding_unavailable' as const;

  constructor() {
    super('onboarding_unavailable');
  }
}

type OnboardingLogger = {
  info(
    fields: {
      event: 'merchant.onboarding_requested';
      typeSlug: MerchantOnboardingRequest['typeSlug'];
    },
    message: string,
  ): void;
};

export type MerchantOnboardingServiceDeps = {
  mailer: Pick<Mailer, 'sendInBackground'>;
  webOrigin: string;
  adminContactEmail: string | undefined;
  logger: OnboardingLogger;
};

export function createMerchantOnboardingService({
  mailer,
  webOrigin,
  adminContactEmail,
  logger,
}: MerchantOnboardingServiceDeps) {
  return {
    submit(input: MerchantOnboardingRequest): MerchantOnboardingResponse {
      if (!adminContactEmail) {
        throw new MerchantOnboardingError();
      }
      const mail = renderMail(
        {
          kind: 'merchant_onboarding_request',
          to: adminContactEmail,
          ...input,
        },
        webOrigin,
      );
      mailer.sendInBackground(mail);
      // RNF-09: no se registran datos personales (email, nombre, teléfono, dirección ni notas) en logs.
      logger.info(
        { event: 'merchant.onboarding_requested', typeSlug: input.typeSlug },
        'Se recibió una solicitud para sumar un comercio',
      );
      return { message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE };
    },
  };
}

export type MerchantOnboardingService = ReturnType<typeof createMerchantOnboardingService>;
