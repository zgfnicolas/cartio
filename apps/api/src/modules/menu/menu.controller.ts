import {
  managedMenuResponseSchema,
  menuCategorySummaryResponseSchema,
  menuItemPhotoResponseSchema,
  menuItemResponseSchema,
  menuResponseSchema,
  photoUploadResponseSchema,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  InvalidMenuPhotoPathError,
  MenuConflictError,
  MenuNotFoundError,
  type MenuService,
} from './menu.service.ts';

function toApiError(error: unknown): never {
  if (error instanceof MenuNotFoundError) {
    throw new ApiError(404, 'not_found', 'No encontramos este comercio o recurso del menú');
  }
  if (error instanceof MenuConflictError) {
    throw new ApiError(409, 'menu_category_conflict', 'Ya existe una categoría con ese nombre');
  }
  if (error instanceof InvalidMenuPhotoPathError) {
    throw new ApiError(
      400,
      'invalid_image_path',
      'La ruta no corresponde a la foto de este producto',
    );
  }
  throw error;
}

export function createMenuController(service: MenuService) {
  return {
    async getPublicMenu(slug: string, res: Response) {
      const menu = await service.getPublicMenu(slug).catch(toApiError);
      res.status(200).json(menuResponseSchema.parse(menu));
    },

    async getManagedMenu(userId: string | undefined, merchantId: string, res: Response) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const menu = await service.getManagedMenu(userId, merchantId).catch(toApiError);
      res.status(200).json(managedMenuResponseSchema.parse(menu));
    },

    async createCategory(
      userId: string | undefined,
      merchantId: string,
      input: Parameters<MenuService['createCategory']>[2],
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const category = await service.createCategory(userId, merchantId, input).catch(toApiError);
      res.status(201).json(menuCategorySummaryResponseSchema.parse(category));
    },

    async updateCategory(
      userId: string | undefined,
      merchantId: string,
      categoryId: string,
      input: Parameters<MenuService['updateCategory']>[3],
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const category = await service
        .updateCategory(userId, merchantId, categoryId, input)
        .catch(toApiError);
      res.status(200).json(menuCategorySummaryResponseSchema.parse(category));
    },

    async reorderCategories(
      userId: string | undefined,
      merchantId: string,
      categoryIds: readonly string[],
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      await service.reorderCategories(userId, merchantId, categoryIds).catch(toApiError);
      res.sendStatus(204);
    },

    async createItem(
      userId: string | undefined,
      merchantId: string,
      input: Parameters<MenuService['createItem']>[2],
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const item = await service.createItem(userId, merchantId, input).catch(toApiError);
      res.status(201).json(menuItemResponseSchema.parse(item));
    },

    async updateItem(
      userId: string | undefined,
      merchantId: string,
      itemId: string,
      input: Parameters<MenuService['updateItem']>[3],
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const item = await service.updateItem(userId, merchantId, itemId, input).catch(toApiError);
      res.status(200).json(menuItemResponseSchema.parse(item));
    },

    async reorderItems(
      userId: string | undefined,
      merchantId: string,
      categoryId: string,
      itemIds: readonly string[],
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      await service.reorderItems(userId, merchantId, categoryId, itemIds).catch(toApiError);
      res.sendStatus(204);
    },

    async setAvailability(
      userId: string | undefined,
      merchantId: string,
      itemId: string,
      available: boolean,
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const item = await service
        .setAvailability(userId, merchantId, itemId, available)
        .catch(toApiError);
      res.status(200).json(menuItemResponseSchema.parse(item));
    },

    async archiveItem(
      userId: string | undefined,
      merchantId: string,
      itemId: string,
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      await service.archiveItem(userId, merchantId, itemId).catch(toApiError);
      res.sendStatus(204);
    },

    async createItemPhotoUpload(
      userId: string | undefined,
      merchantId: string,
      itemId: string,
      contentType: Parameters<MenuService['createItemPhotoUpload']>[3],
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const upload = await service
        .createItemPhotoUpload(userId, merchantId, itemId, contentType)
        .catch(toApiError);
      res.status(201).json(photoUploadResponseSchema.parse(upload));
    },

    async confirmItemPhoto(
      userId: string | undefined,
      merchantId: string,
      itemId: string,
      path: string,
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const photo = await service
        .confirmItemPhoto(userId, merchantId, itemId, path)
        .catch(toApiError);
      res.status(200).json(menuItemPhotoResponseSchema.parse(photo));
    },
  };
}
