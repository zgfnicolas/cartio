'use client';

import { CatalogSwitch } from '@/components/menu-catalog/catalog-switch';
import { useMerchantCategories } from '@/lib/merchants/use-merchant-categories';

import { MerchantsDirectory } from './merchants-directory';

/** Contenido de `/comercios`: filtros, lista o mapa y "Cerca tuyo". */
export function MerchantsCatalog() {
  const categories = useMerchantCategories();
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6">
      <CatalogSwitch />
      <MerchantsDirectory categories={categories} />
    </div>
  );
}
