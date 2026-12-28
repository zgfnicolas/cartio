'use client';

import { Check, ChevronDown, List, Map as MapIcon, Store, UtensilsCrossed } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { MerchantsDirectory } from '@/components/merchants/merchants-directory';
import { SectionBand } from '@/components/ui/section-band';
import { DEFAULT_MERCHANT_CATEGORIES } from '@/lib/merchant-labels';
import { useMerchantCategoryLeaders } from '@/lib/merchants/use-merchant-category-leaders';
import type { MenuItemCatalogFilters } from '@/lib/menu/use-menu-items-catalog';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { MenuItemShowcaseSection } from './menu-item-showcase-section';

type DiscoveryMode = 'merchants' | 'menuItems';
type MerchantView = 'list' | 'map';

/**
 * Centro unificado de exploración en `/`: permite elegir **Comercios** (con desplegable para
 * alternar entre vista en lista y mapa) o **Platos** (con filtros estandarizados).
 * Sincroniza `?mode=platos` y `?view=map` en la URL preservando los demás filtros.
 */
export function DiscoveryHubSection() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const mode: DiscoveryMode = searchParams.get('mode') === 'platos' ? 'menuItems' : 'merchants';
  const view: MerchantView = searchParams.get('view') === 'map' ? 'map' : 'list';
  const [menuFilters, setMenuFilters] = useState<MenuItemCatalogFilters>({ sort: 'score' });
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const dropdownId = useId();
  const dropdownContainerRef = useRef<HTMLDivElement | null>(null);
  const merchantsButtonRef = useRef<HTMLButtonElement | null>(null);
  const listOptionRef = useRef<HTMLButtonElement | null>(null);
  const mapOptionRef = useRef<HTMLButtonElement | null>(null);

  const categoryLeadersQuery = useMerchantCategoryLeaders();
  const categories =
    categoryLeadersQuery.data && categoryLeadersQuery.data.categories.length > 0
      ? categoryLeadersQuery.data.categories.map(({ slug, name }) => ({ slug, name }))
      : DEFAULT_MERCHANT_CATEGORIES;

  const navigateWithParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const serialized = params.toString();
      router.push(serialized ? `${routes.home}?${serialized}` : routes.home, { scroll: false });
    },
    [router, searchParams],
  );

  const handleSelectMerchantView = useCallback(
    (nextView: MerchantView) => {
      setDropdownOpen(false);
      if (mode === 'merchants' && view === nextView) return;
      navigateWithParams((params) => {
        params.delete('mode');
        if (nextView === 'map') {
          params.set('view', 'map');
        } else {
          params.delete('view');
        }
      });
    },
    [mode, navigateWithParams, view],
  );

  const handleSelectMenuItems = useCallback(() => {
    setDropdownOpen(false);
    if (mode === 'menuItems') return;
    navigateWithParams((params) => {
      params.set('mode', 'platos');
    });
  }, [mode, navigateWithParams]);

  // Cierra el desplegable al hacer clic o mover el foco afuera del contenedor.
  useEffect(() => {
    if (!dropdownOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!dropdownContainerRef.current?.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (!dropdownContainerRef.current?.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDropdownOpen(false);
        merchantsButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdownOpen]);

  const handleMerchantsTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setDropdownOpen(true);
      requestAnimationFrame(() => listOptionRef.current?.focus());
    }
  };

  const handleOptionKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    current: MerchantView,
  ) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const target = current === 'list' ? mapOptionRef.current : listOptionRef.current;
      target?.focus();
    }
  };

  const isMerchantsActive = mode === 'merchants';
  const listActive = isMerchantsActive && view === 'list';
  const mapActive = isMerchantsActive && view === 'map';

  return (
    <SectionBand
      id="explorar"
      tone="cream"
      tabIndex={-1}
      className="scroll-mt-18 border-b-2 border-ink"
    >
      {/* Anclas de compatibilidad para enlaces directos */}
      <div id="comercios" aria-hidden="true" className="scroll-mt-20" />
      <div id="platos" aria-hidden="true" className="scroll-mt-20" />

      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-4 border-b-2 border-ink pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-balance text-ink sm:text-4xl">
              Explorá tu zona
            </h2>
            <p className="max-w-[56ch] text-sm text-ink-muted sm:text-base">
              Elegí si querés recorrer comercios en lista o mapa, o buscar platos puntuales con
              precio real.
            </p>
          </div>

          <div
            role="group"
            aria-label="Tipo de búsqueda"
            className="flex w-full rounded-md border-2 border-ink bg-paper sm:w-auto sm:min-w-72"
          >
            <div ref={dropdownContainerRef} className="relative flex flex-1">
              <button
                ref={merchantsButtonRef}
                type="button"
                aria-expanded={dropdownOpen}
                aria-controls={dropdownId}
                onClick={() => setDropdownOpen((open) => !open)}
                onKeyDown={handleMerchantsTriggerKeyDown}
                className={cn(
                  'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-l-[10px] px-3 py-2 font-sans text-sm font-semibold whitespace-nowrap transition-colors focus-visible:relative focus-visible:z-10',
                  isMerchantsActive ? 'bg-ink text-paper' : 'bg-paper text-ink hover:bg-sunken',
                )}
              >
                <Store aria-hidden="true" className="size-4 shrink-0" />
                <span>Comercios</span>
                {isMerchantsActive && (
                  <>
                    {' '}
                    <span className="text-xs font-medium text-paper/80">
                      · {view === 'map' ? 'Mapa' : 'Lista'}
                    </span>
                  </>
                )}
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    'size-4 shrink-0 transition-transform duration-150',
                    dropdownOpen && 'rotate-180',
                  )}
                />
              </button>

              {dropdownOpen && (
                <div
                  id={dropdownId}
                  className="absolute top-[calc(100%+0.375rem)] left-0 z-30 flex min-w-52 flex-col gap-1 rounded-md border-2 border-ink bg-paper p-1.5 text-ink shadow-md"
                >
                  <button
                    ref={listOptionRef}
                    type="button"
                    aria-pressed={listActive}
                    onClick={() => handleSelectMerchantView('list')}
                    onKeyDown={(event) => handleOptionKeyDown(event, 'list')}
                    className={cn(
                      'inline-flex min-h-11 w-full items-center gap-2 rounded-sm px-3 py-2 text-left font-sans text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue',
                      listActive ? 'bg-ink text-paper' : 'bg-paper text-ink hover:bg-sunken',
                    )}
                  >
                    <List aria-hidden="true" className="size-4 shrink-0" />
                    <span className="flex-1">Ver en lista</span>
                    {listActive && <Check aria-hidden="true" className="size-4 shrink-0" />}
                  </button>

                  <button
                    ref={mapOptionRef}
                    type="button"
                    aria-pressed={mapActive}
                    onClick={() => handleSelectMerchantView('map')}
                    onKeyDown={(event) => handleOptionKeyDown(event, 'map')}
                    className={cn(
                      'inline-flex min-h-11 w-full items-center gap-2 rounded-sm px-3 py-2 text-left font-sans text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue',
                      mapActive ? 'bg-ink text-paper' : 'bg-paper text-ink hover:bg-sunken',
                    )}
                  >
                    <MapIcon aria-hidden="true" className="size-4 shrink-0" />
                    <span className="flex-1">Ver en mapa</span>
                    {mapActive && <Check aria-hidden="true" className="size-4 shrink-0" />}
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              aria-pressed={mode === 'menuItems'}
              onClick={handleSelectMenuItems}
              className={cn(
                'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-r-[10px] border-l-2 border-ink px-3 py-2 font-sans text-sm font-semibold whitespace-nowrap transition-colors focus-visible:relative focus-visible:z-10',
                mode === 'menuItems' ? 'bg-ink text-paper' : 'bg-paper text-ink hover:bg-sunken',
              )}
            >
              <UtensilsCrossed aria-hidden="true" className="size-4 shrink-0" />
              <span>Platos</span>
            </button>
          </div>
        </header>

        {mode === 'merchants' ? (
          <MerchantsDirectory headingLevel={2} embedded categories={categories} />
        ) : (
          <MenuItemShowcaseSection
            embedded
            categories={categories}
            filters={menuFilters}
            onFiltersChange={setMenuFilters}
          />
        )}
      </div>
    </SectionBand>
  );
}
