// Claves de TanStack Query del catálogo de platos, también para la precarga del servidor.

import type { MenuItemCatalogFilters } from './filters';

export const menuItemCatalogKeys = {
  all: ['menu-items-catalog'] as const,
  list: (filters: MenuItemCatalogFilters) => ['menu-items-catalog', filters] as const,
};
