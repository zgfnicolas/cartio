// Filtros del catálogo de platos en la URL de `/platos` (#446). Sin `'use client'`: lo usan la
// pantalla y la precarga del servidor, así arman la misma clave de consulta.

import { menuItemCatalogQuerySchema, type MenuItemCatalogSort } from '@cartio/shared';

import type { MenuItemTag, MerchantType } from '../merchant-labels';

export type MenuItemCatalogFilters = {
  q?: string | undefined;
  merchantType?: MerchantType | undefined;
  tag?: MenuItemTag | undefined;
  maxPriceCents?: number | undefined;
  openNow?: boolean | undefined;
  sort?: MenuItemCatalogSort | undefined;
};

/** Platos por página del catálogo: uno grande y ocho compactos. */
export const MENU_ITEM_PAGE_SIZE = 9;

const shape = menuItemCatalogQuerySchema.shape;

/**
 * Lee y valida los filtros desde la URL (entrada externa). Un valor inválido se descarta solo y se
 * conservan los demás, como en los filtros de comercios.
 */
export function parseMenuItemFilters(
  searchParams: Pick<URLSearchParams, 'get'>,
): MenuItemCatalogFilters {
  const filters: MenuItemCatalogFilters = {};
  const read = (name: string) => searchParams.get(name)?.trim() || undefined;

  const q = shape.q.safeParse(read('q'));
  if (q.success && q.data !== undefined) filters.q = q.data;
  const merchantType = shape.merchantType.safeParse(read('merchantType'));
  if (merchantType.success && merchantType.data) filters.merchantType = merchantType.data;
  const tag = shape.tag.safeParse(read('tag'));
  if (tag.success && tag.data) filters.tag = tag.data;
  const rawMaxPrice = read('maxPriceCents');
  if (rawMaxPrice !== undefined) {
    const maxPrice = shape.maxPriceCents.safeParse(rawMaxPrice);
    if (maxPrice.success && maxPrice.data !== undefined) filters.maxPriceCents = maxPrice.data;
  }
  if (read('openNow') === 'true') filters.openNow = true;
  const sort = menuItemCatalogQuerySchema.shape.sort.safeParse(read('sort'));
  filters.sort = sort.success ? sort.data : 'score';

  return filters;
}

/** Query string de los filtros, para la URL y para la API. El orden por puntaje no se escribe. */
export function serializeMenuItemFilters(filters: MenuItemCatalogFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.merchantType) params.set('merchantType', filters.merchantType);
  if (filters.tag) params.set('tag', filters.tag);
  if (filters.maxPriceCents !== undefined) {
    params.set('maxPriceCents', String(filters.maxPriceCents));
  }
  if (filters.openNow) params.set('openNow', 'true');
  if (filters.sort && filters.sort !== 'score') params.set('sort', filters.sort);
  return params;
}

/** Query string de `GET /api/v1/menu-items`, con el tamaño de página y el cursor. */
export function toMenuItemCatalogApiQuery(
  filters: MenuItemCatalogFilters,
  cursor?: string,
): string {
  const params = serializeMenuItemFilters(filters);
  params.set('limit', String(MENU_ITEM_PAGE_SIZE));
  if (cursor) params.set('cursor', cursor);
  return `?${params.toString()}`;
}
