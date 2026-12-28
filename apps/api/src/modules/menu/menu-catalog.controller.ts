import { publicMenuItemCatalogResponseSchema, type MenuItemCatalogQuery } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { InvalidMenuCatalogCursorError } from './menu-catalog.rules.ts';
import type { MenuCatalogService } from './menu-catalog.service.ts';

function toApiError(error: unknown): never {
  if (error instanceof InvalidMenuCatalogCursorError) {
    throw new ApiError(400, 'invalid_cursor', 'El cursor de paginación es inválido');
  }
  throw error;
}

export function createMenuCatalogController(service: MenuCatalogService) {
  return {
    async list(query: MenuItemCatalogQuery, res: Response, publicMaxAgeSeconds?: number) {
      const page = await service.list(query).catch(toApiError);
      if (publicMaxAgeSeconds !== undefined) {
        res.setHeader('Cache-Control', `public, max-age=${publicMaxAgeSeconds}`);
      }
      res.status(200).json(publicMenuItemCatalogResponseSchema.parse(page));
    },
  };
}
