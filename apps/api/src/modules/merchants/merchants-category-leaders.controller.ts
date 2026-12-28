import { merchantCategoryLeadersResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import type { MerchantCategoryLeadersService } from './merchants-category-leaders.service.ts';

export function createMerchantCategoryLeadersController(service: MerchantCategoryLeadersService) {
  return {
    async list(res: Response, publicMaxAgeSeconds?: number) {
      const payload = await service.list();
      if (publicMaxAgeSeconds !== undefined) {
        res.setHeader('Cache-Control', `public, max-age=${publicMaxAgeSeconds}`);
      }
      res.status(200).json(merchantCategoryLeadersResponseSchema.parse(payload));
    },
  };
}
