import { merchantOnboardingRequestSchema } from '@cartio/shared';
import { Router, type Request } from 'express';
import {
  createMerchantOnboardingController,
  type MerchantOnboardingControllerDeps,
} from './merchants-onboarding.controller.ts';

export const merchantOnboardingPaths = {
  base: '/api/v1/merchants',
  submit: '/onboarding-requests',
} as const;

const clientIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? '';

export function createMerchantOnboardingRouter(deps: MerchantOnboardingControllerDeps): Router {
  const router = Router();
  const controller = createMerchantOnboardingController(deps);

  // docs/roles.md: enviar una solicitud para sumar un comercio es público, también sin sesión (#291).
  router.post(merchantOnboardingPaths.submit, (req, res) => {
    const input = merchantOnboardingRequestSchema.parse(req.body);
    controller.submit(input, clientIp(req), res);
  });

  return router;
}
