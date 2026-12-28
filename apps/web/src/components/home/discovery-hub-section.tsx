'use client';

import { Store, UtensilsCrossed } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';

import { MerchantsDirectory } from '@/components/merchants/merchants-directory';
import { SectionBand } from '@/components/ui/section-band';
import {
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
  SegmentedTabsTrigger,
} from '@/components/ui/segmented-control';
import { DEFAULT_MERCHANT_CATEGORIES } from '@/lib/merchant-labels';
import { useMerchantCategoryLeaders } from '@/lib/merchants/use-merchant-category-leaders';
import type { MenuItemCatalogFilters } from '@/lib/menu/use-menu-items-catalog';
import { routes } from '@/lib/routes';

import { MenuItemShowcaseSection } from './menu-item-showcase-section';

type DiscoveryMode = 'merchants' | 'menuItems';

/**
 * Centro unificado de exploración en `/`: permite al usuario elegir si quiere buscar por
 * **Comercios** (manteniendo la vista Lista/Mapa y sus filtros) o por **Platos** (con filtros
 * estandarizados para platos). Sincroniza `?mode=platos` en la URL sin perder `?view=map`.
 */
export function DiscoveryHubSection() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const mode: DiscoveryMode = searchParams.get('mode') === 'platos' ? 'menuItems' : 'merchants';
  const [menuFilters, setMenuFilters] = useState<MenuItemCatalogFilters>({ sort: 'score' });
  const categoryLeadersQuery = useMerchantCategoryLeaders();
  const categories =
    categoryLeadersQuery.data && categoryLeadersQuery.data.categories.length > 0
      ? categoryLeadersQuery.data.categories.map(({ slug, name }) => ({ slug, name }))
      : DEFAULT_MERCHANT_CATEGORIES;

  const handleModeChange = useCallback(
    (next: string) => {
      const nextMode: DiscoveryMode = next === 'menuItems' ? 'menuItems' : 'merchants';
      if (nextMode === mode) return;
      const params = new URLSearchParams(searchParams.toString());
      if (nextMode === 'menuItems') {
        params.set('mode', 'platos');
      } else {
        params.delete('mode');
      }
      const serialized = params.toString();
      router.push(serialized ? `${routes.home}?${serialized}` : routes.home, { scroll: false });
    },
    [mode, router, searchParams],
  );

  return (
    <SectionBand id="explorar" tone="cream" className="scroll-mt-18 border-b-2 border-ink">
      {/* Anclas de compatibilidad para enlaces directos */}
      <div id="comercios" aria-hidden="true" className="scroll-mt-20" />
      <div id="platos" aria-hidden="true" className="scroll-mt-20" />

      <SegmentedTabs value={mode} onValueChange={handleModeChange} className="flex flex-col gap-6">
        <header className="flex flex-col gap-4 border-b-2 border-ink pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-balance text-ink sm:text-4xl">
              Explorá tu barrio
            </h2>
            <p className="max-w-[56ch] text-sm text-ink-muted sm:text-base">
              Elegí si querés recorrer comercios en lista o mapa, o buscar platos puntuales con
              precio real.
            </p>
          </div>

          <SegmentedTabsList aria-label="Tipo de búsqueda" className="w-full sm:w-auto sm:min-w-64">
            <SegmentedTabsTrigger value="merchants">
              <Store aria-hidden="true" className="size-4" />
              Comercios
            </SegmentedTabsTrigger>
            <SegmentedTabsTrigger value="menuItems">
              <UtensilsCrossed aria-hidden="true" className="size-4" />
              Platos
            </SegmentedTabsTrigger>
          </SegmentedTabsList>
        </header>

        <SegmentedTabsContent value="merchants">
          <MerchantsDirectory headingLevel={2} embedded categories={categories} />
        </SegmentedTabsContent>

        <SegmentedTabsContent value="menuItems">
          <MenuItemShowcaseSection
            embedded
            categories={categories}
            filters={menuFilters}
            onFiltersChange={setMenuFilters}
          />
        </SegmentedTabsContent>
      </SegmentedTabs>
    </SectionBand>
  );
}
