'use client';

import { DEFAULT_MERCHANT_CATEGORIES, type MerchantTypeOption } from '@/lib/merchant-labels';

import { useMerchantCategoryLeaders } from './use-merchant-category-leaders';

/** Tipos de comercio para los filtros: los de la base, con respaldo fijo mientras no llegan. */
export function useMerchantCategories(): readonly MerchantTypeOption[] {
  const { data } = useMerchantCategoryLeaders();
  return data && data.categories.length > 0
    ? data.categories.map(({ slug, name }) => ({ slug, name }))
    : DEFAULT_MERCHANT_CATEGORIES;
}
