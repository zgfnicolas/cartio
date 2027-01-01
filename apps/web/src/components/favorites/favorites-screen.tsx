'use client';

import { Heart } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef } from 'react';

import { MerchantCard } from '@/components/merchants/merchant-card';
import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import { ScreenHeader } from '@/components/navigation/screen-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useFavorites } from '@/lib/favorites/use-favorites';
import { routes } from '@/lib/routes';

import { FavoriteButton } from './favorite-button';

/** Lista privada de comercios favoritos del cliente. */
export function FavoritesScreen() {
  const favorites = useFavorites();
  const items = favorites.data?.items ?? [];
  const listRef = useRef<HTMLUListElement>(null);
  const emptyActionRef = useRef<HTMLAnchorElement>(null);
  const previousCount = useRef<number | null>(null);

  // Al quitar una tarjeta, el botón que tenía el foco desaparece. El foco no puede caer al
  // `body`: sigue en la primera acción de la lista o, si no queda ninguna, en la salida del vacío.
  useEffect(() => {
    const previous = previousCount.current;
    previousCount.current = items.length;
    if (previous === null || items.length >= previous) return;
    if (document.activeElement !== document.body) return;
    const next = listRef.current?.querySelector('a, button') ?? emptyActionRef.current;
    if (next instanceof HTMLElement) next.focus();
  }, [items.length]);

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <ScreenHeader backHref={routes.home} title="Favoritos" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-ink-muted">Los comercios que guardaste para volver a visitarlos.</p>
          {items.length > 0 && (
            <span className="inline-flex items-center rounded-sm border-2 border-ink bg-paper px-2.5 py-0.5 font-mono text-xs font-bold text-ink tabular-nums">
              {items.length} {items.length === 1 ? 'comercio guardado' : 'comercios guardados'}
            </span>
          )}
        </div>
      </div>

      {favorites.isPending ? (
        <MerchantListSkeleton />
      ) : favorites.isError ? (
        <Card role="alert" className="items-start gap-3">
          <p className="font-display text-lg font-bold">No pudimos cargar tus favoritos</p>
          <p className="text-sm text-ink-muted">
            {favorites.error instanceof ApiError
              ? favorites.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button variant="secondary" onClick={() => void favorites.refetch()}>
            Reintentar
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Heart />}
          title="Todavía no guardaste comercios"
          action={
            <Button asChild>
              <Link ref={emptyActionRef} href={routes.merchants}>
                Explorar comercios
              </Link>
            </Button>
          }
        >
          Tocá el corazón en un comercio para tenerlo a mano acá.
        </EmptyState>
      ) : (
        <ul ref={listRef} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((merchant, index) => (
            <li key={merchant.id}>
              <MerchantCard
                merchant={merchant}
                priority={index < 2}
                favoriteAction={<FavoriteButton merchant={merchant} />}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
