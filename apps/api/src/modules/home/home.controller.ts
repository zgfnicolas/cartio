import { homeHighlightsResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import type { HomeService } from './home.service.ts';

export function createHomeController(service: HomeService) {
  return {
    async highlights(res: Response, publicMaxAgeSeconds?: number) {
      // Se valida antes del header: un error no puede salir con caché pública.
      const payload = homeHighlightsResponseSchema.parse(await service.getHighlights());
      if (publicMaxAgeSeconds !== undefined) {
        res.setHeader('Cache-Control', `public, max-age=${publicMaxAgeSeconds}`);
      }
      res.status(200).json(payload);
    },
  };
}
