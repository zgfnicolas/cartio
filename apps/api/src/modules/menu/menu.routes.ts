import {
  confirmPhotoRequestSchema,
  createMenuCategoryRequestSchema,
  createMenuItemRequestSchema,
  merchantSlugSchema,
  photoUploadRequestSchema,
  reorderMenuCategoriesRequestSchema,
  reorderMenuItemsRequestSchema,
  setMenuItemAvailabilityRequestSchema,
  updateMenuCategoryRequestSchema,
  updateMenuItemRequestSchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createMenuController } from './menu.controller.ts';
import { menuPaths } from './menu.paths.ts';
import type { MenuService } from './menu.service.ts';

export { menuPaths } from './menu.paths.ts';

const merchantIdSchema = z.uuid();
const resourceIdSchema = z.uuid();

export function createMenuRouter(
  service: MenuService,
  authenticate: RequestHandler,
  findMembership: FindMembership,
) {
  const router = Router();
  const controller = createMenuController(service);
  const ownerOnly = [authenticate, requireMembership(['owner'], findMembership), requireVerified()];

  router.get(menuPaths.publicMenu, async (req, res) => {
    const slug = merchantSlugSchema.parse(req.params.slug);
    await controller.getPublicMenu(slug, res);
  });

  router.get(menuPaths.managedMenu, ...ownerOnly, async (req, res) => {
    const merchantId = merchantIdSchema.parse(req.params.merchantId);
    await controller.getManagedMenu(req.user?.id, merchantId, res);
  });

  router.post(menuPaths.categories, ...ownerOnly, async (req, res) => {
    await controller.createCategory(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      createMenuCategoryRequestSchema.parse(req.body),
      res,
    );
  });

  router.patch(menuPaths.category, ...ownerOnly, async (req, res) => {
    await controller.updateCategory(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      resourceIdSchema.parse(req.params.categoryId),
      updateMenuCategoryRequestSchema.parse(req.body),
      res,
    );
  });

  router.put(menuPaths.categoryOrder, ...ownerOnly, async (req, res) => {
    const { categoryIds } = reorderMenuCategoriesRequestSchema.parse(req.body);
    await controller.reorderCategories(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      categoryIds,
      res,
    );
  });

  router.post(menuPaths.items, ...ownerOnly, async (req, res) => {
    await controller.createItem(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      createMenuItemRequestSchema.parse(req.body),
      res,
    );
  });

  router.patch(menuPaths.item, ...ownerOnly, async (req, res) => {
    await controller.updateItem(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      resourceIdSchema.parse(req.params.itemId),
      updateMenuItemRequestSchema.parse(req.body),
      res,
    );
  });

  router.put(menuPaths.itemOrder, ...ownerOnly, async (req, res) => {
    const { itemIds } = reorderMenuItemsRequestSchema.parse(req.body);
    await controller.reorderItems(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      resourceIdSchema.parse(req.params.categoryId),
      itemIds,
      res,
    );
  });

  router.patch(menuPaths.availability, ...ownerOnly, async (req, res) => {
    const { available } = setMenuItemAvailabilityRequestSchema.parse(req.body);
    await controller.setAvailability(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      resourceIdSchema.parse(req.params.itemId),
      available,
      res,
    );
  });

  router.post(menuPaths.archive, ...ownerOnly, async (req, res) => {
    await controller.archiveItem(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      resourceIdSchema.parse(req.params.itemId),
      res,
    );
  });

  router.post(menuPaths.itemPhotoUpload, ...ownerOnly, async (req, res) => {
    const { contentType } = photoUploadRequestSchema.parse(req.body);
    await controller.createItemPhotoUpload(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      resourceIdSchema.parse(req.params.itemId),
      contentType,
      res,
    );
  });

  router.put(menuPaths.itemPhoto, ...ownerOnly, async (req, res) => {
    const { path } = confirmPhotoRequestSchema.parse(req.body);
    await controller.confirmItemPhoto(
      req.user?.id,
      merchantIdSchema.parse(req.params.merchantId),
      resourceIdSchema.parse(req.params.itemId),
      path,
      res,
    );
  });

  return router;
}
