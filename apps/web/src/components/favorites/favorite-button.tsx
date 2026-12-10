'use client';

import type { MerchantCard, MerchantProfileResponse } from '@cartio/shared';
import { useIsMutating, useMutationState } from '@tanstack/react-query';
import { Check, Heart } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useSession } from '@/lib/auth/session-provider';
import { favoriteKeys, useFavorites, useToggleFavorite } from '@/lib/favorites/use-favorites';
import { loginPath } from '@/lib/routes';
import { cn } from '@/lib/utils';

export type FavoriteButtonProps = {
  merchant: MerchantCard | MerchantProfileResponse;
  className?: string;
};

export function FavoriteButton({ merchant, className }: FavoriteButtonProps) {
  const router = useRouter();
  const { status } = useSession();
  const favorites = useFavorites();
  const mutation = useToggleFavorite(merchant);
  const mutationKey = [...favoriteKeys.mutations, merchant.id];
  const pending = useIsMutating({ mutationKey }) > 0;
  // En `/favoritos` la tarjeta se desmonta al quitarla en optimista. El estado del botón nuevo
  // saldría vacío al restaurarla, así que el error se lee de la caché de mutaciones, que sobrevive
  // a ese desmontaje; el último intento manda, y un reintento exitoso lo reemplaza.
  const mutationStates = useMutationState({
    filters: { mutationKey },
    select: (entry) => entry.state,
  });
  const latestMutation = mutationStates.at(-1);
  const mutationError = latestMutation?.status === 'error' ? latestMutation.error : null;
  const selected = favorites.data?.items.some((item) => item.id === merchant.id) ?? false;
  const icon = (
    <span aria-hidden="true" className="relative">
      <Heart />
      {selected && <Check className="absolute -right-1 -bottom-1 size-3! rounded-full bg-paper" />}
    </span>
  );

  if (status === 'checking' || (status === 'authenticated' && favorites.isPending)) {
    return <Skeleton className={cn('size-11 border-2 border-ink', className)} />;
  }

  if (status === 'visitor') {
    return (
      <Button
        variant="secondary"
        aria-label={`Ingresá para marcar ${merchant.name} como favorito`}
        className={cn('size-11 p-0', className)}
        onClick={() => {
          const { pathname, search } = window.location;
          router.push(loginPath(`${pathname}${search}`));
        }}
      >
        {icon}
      </Button>
    );
  }

  if (favorites.isError) {
    // El rol admin no puede usar favoritos (RN-27). La API sigue siendo la autoridad; acá solo se
    // retira un control que para ese rol nunca puede funcionar.
    if (favorites.error instanceof ApiError && favorites.error.status === 403) return null;
    return (
      <Button
        variant="secondary"
        disabled
        aria-label={`Favorito de ${merchant.name} no disponible`}
        className={cn('size-11 p-0', className)}
      >
        {icon}
      </Button>
    );
  }

  const retry = () => mutation.mutate(!selected);

  return (
    <div className={cn('flex flex-col items-end gap-2', className)}>
      <Button
        variant="secondary"
        aria-label={`Favorito de ${merchant.name}`}
        aria-pressed={selected}
        loading={pending}
        className={cn('size-11 p-0', selected && 'bg-blue-soft')}
        onClick={retry}
      >
        {icon}
      </Button>
      {mutationError !== null && (
        <div
          role="alert"
          className="flex max-w-56 flex-col gap-2 rounded-sm border-2 border-error bg-paper p-2 text-sm text-error shadow-md"
        >
          <p>
            No pudimos cambiar el favorito.{' '}
            {mutationError instanceof ApiError
              ? mutationError.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button variant="secondary" onClick={retry}>
            Reintentar
          </Button>
        </div>
      )}
    </div>
  );
}
