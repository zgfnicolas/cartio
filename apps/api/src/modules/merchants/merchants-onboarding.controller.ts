import { merchantOnboardingResponseSchema, type MerchantOnboardingRequest } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  MerchantOnboardingError,
  type MerchantOnboardingService,
} from './merchants-onboarding.service.ts';

export type MerchantOnboardingControllerDeps = {
  service: MerchantOnboardingService;
  consumeRateLimit: (ip: string) => void;
};

export function createMerchantOnboardingController({
  service,
  consumeRateLimit,
}: MerchantOnboardingControllerDeps) {
  return {
    submit(input: MerchantOnboardingRequest, ip: string, res: Response) {
      consumeRateLimit(ip);
      try {
        const body = merchantOnboardingResponseSchema.parse(service.submit(input));
        res.status(202).json(body);
      } catch (error) {
        if (error instanceof MerchantOnboardingError) {
          throw new ApiError(
            503,
            error.code,
            'El formulario para sumar comercios no está disponible en este momento',
          );
        }
        throw error;
      }
    },
  };
}
