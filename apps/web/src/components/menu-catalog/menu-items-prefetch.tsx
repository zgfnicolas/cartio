import { HydrationBoundary } from '@tanstack/react-query';

import { prefetchMenuItems } from '@/lib/menu/prefetch-menu-items';
import type { PageSearchParams } from '@/lib/merchants/prefetch-merchants';

import { MenuItemsCatalog } from './menu-items-catalog';

/** Server Component de `/platos` (#446, ADR 0014): la primera página viene en el HTML. */
export async function MenuItemsPrefetch({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  const state = await prefetchMenuItems(await searchParams);
  return (
    <HydrationBoundary state={state}>
      <MenuItemsCatalog />
    </HydrationBoundary>
  );
}
