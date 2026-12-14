'use client';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useSession } from '@/lib/auth/session-provider';
import { useFavorites } from '@/lib/favorites/use-favorites';

/** La ficha sigue siendo navegable si falla únicamente la consulta privada. */
export function FavoritesReadError() {
  const { status } = useSession();
  const favorites = useFavorites();
  if (status !== 'authenticated' || !favorites.isError) return null;
  // Un admin no tiene favoritos: no es una falla recuperable ni algo que deba reintentar.
  if (favorites.error instanceof ApiError && favorites.error.status === 403) return null;

  return (
    <Card role="alert" className="items-start gap-2">
      <p className="font-display font-bold">No pudimos cargar tus favoritos</p>
      <p className="text-sm text-ink-muted">
        {favorites.error instanceof ApiError
          ? favorites.error.message
          : errorMessage('internal_error', 500)}
      </p>
      <Button variant="secondary" onClick={() => void favorites.refetch()}>
        Reintentar favoritos
      </Button>
    </Card>
  );
}
