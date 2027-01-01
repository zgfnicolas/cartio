'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useMemo } from 'react';

import { MenuItemShowcaseSection } from '@/components/home/menu-item-showcase-section';
import {
  parseMenuItemFilters,
  serializeMenuItemFilters,
  type MenuItemCatalogFilters,
} from '@/lib/menu/filters';
import { useMerchantCategories } from '@/lib/merchants/use-merchant-categories';
import { routes } from '@/lib/routes';

import { CatalogSwitch } from './catalog-switch';

/** Contenido de `/platos`: los filtros viven en la URL, así se comparten y sobreviven a recargar. */
export function MenuItemsCatalog() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const categories = useMerchantCategories();
  const filters = useMemo(() => parseMenuItemFilters(searchParams), [searchParams]);

  const handleFiltersChange = (next: MenuItemCatalogFilters) => {
    const query = serializeMenuItemFilters(next).toString();
    router.push(query ? `${routes.menuItems}?${query}` : routes.menuItems, { scroll: false });
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6">
      <CatalogSwitch />
      <MenuItemShowcaseSection
        filters={filters}
        onFiltersChange={handleFiltersChange}
        categories={categories}
      />
    </div>
  );
}
