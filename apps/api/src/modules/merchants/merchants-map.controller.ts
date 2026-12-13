import { merchantMapResponseSchema, type MerchantMapQuery } from '@cartio/shared';
import type { Response } from 'express';
import type { MerchantMapService } from './merchants-map.service.ts';

export function createMerchantMapController(service: MerchantMapService) {
  return {
    async findInViewport(query: MerchantMapQuery, res: Response, publicMaxAgeSeconds?: number) {
      const result = await service.findInViewport(query);
      const body = merchantMapResponseSchema.parse(result);
      if (publicMaxAgeSeconds !== undefined) {
        res.setHeader('Cache-Control', `public, max-age=${publicMaxAgeSeconds}`);
      }
      res.status(200).json(body);
    },
  };
}
