'use client';

import {
  confirmPhotoRequestSchema,
  createMenuCategoryRequestSchema,
  createMenuItemRequestSchema,
  imageContentTypeSchema,
  managedMenuResponseSchema,
  menuCategorySummaryResponseSchema,
  menuItemPhotoResponseSchema,
  menuItemResponseSchema,
  photoUploadRequestSchema,
  photoUploadResponseSchema,
  reorderMenuCategoriesRequestSchema,
  reorderMenuItemsRequestSchema,
  setMenuItemAvailabilityRequestSchema,
  updateMenuCategoryRequestSchema,
  updateMenuItemRequestSchema,
  type CreateMenuItemRequest,
} from '@cartio/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { uploadToSignedUrl } from '@/lib/images/upload-to-signed-url';

export function useOwnerMenu(merchantId: string) {
  const client = useSessionApiClient();
  const cache = useQueryClient();
  const path = `/merchants/${encodeURIComponent(merchantId)}/menu`;
  const queryKey = ['owner-menu', merchantId];
  const menu = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      client.get(`${path}/management`, { auth: true, response: managedMenuResponseSchema, signal }),
  });

  return {
    menu,
    refresh: () => cache.invalidateQueries({ queryKey }),
    saveCategory(name: string, id?: string) {
      const body = { name };
      const response = menuCategorySummaryResponseSchema;
      return id
        ? client.patch(`${path}/categories/${id}`, {
            auth: true,
            body,
            request: updateMenuCategoryRequestSchema,
            response,
          })
        : client.post(`${path}/categories`, {
            auth: true,
            body,
            request: createMenuCategoryRequestSchema,
            response,
          });
    },
    orderCategories(categoryIds: string[]) {
      return client.put(`${path}/categories/order`, {
        auth: true,
        request: reorderMenuCategoriesRequestSchema,
        body: { categoryIds },
      });
    },
    saveItem(body: CreateMenuItemRequest, id?: string) {
      const response = menuItemResponseSchema;
      return id
        ? client.patch(`${path}/items/${id}`, {
            auth: true,
            body,
            request: updateMenuItemRequestSchema,
            response,
          })
        : client.post(`${path}/items`, {
            auth: true,
            body,
            request: createMenuItemRequestSchema,
            response,
          });
    },
    orderItems(categoryId: string, itemIds: string[]) {
      return client.put(`${path}/categories/${categoryId}/items/order`, {
        auth: true,
        request: reorderMenuItemsRequestSchema,
        body: { itemIds },
      });
    },
    setAvailability(id: string, available: boolean) {
      return client.patch(`${path}/items/${id}/availability`, {
        auth: true,
        request: setMenuItemAvailabilityRequestSchema,
        body: { available },
        response: menuItemResponseSchema,
      });
    },
    async archive(id: string) {
      await client.post(`${path}/items/${id}/archive`, { auth: true });
      await cache.invalidateQueries({ queryKey: ['owner-rewards', merchantId] });
    },
    async uploadPhoto(id: string, file: File) {
      const contentType = imageContentTypeSchema.parse(file.type);
      const photoPath = `${path}/items/${id}/photo`;
      const target = await client.post(`${photoPath}/upload-url`, {
        auth: true,
        request: photoUploadRequestSchema,
        body: { contentType },
        response: photoUploadResponseSchema,
      });
      await uploadToSignedUrl({ uploadUrl: target.uploadUrl, blob: file, contentType });
      return client.put(photoPath, {
        auth: true,
        request: confirmPhotoRequestSchema,
        body: { path: target.path },
        response: menuItemPhotoResponseSchema,
      });
    },
  };
}
