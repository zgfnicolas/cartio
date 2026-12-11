'use client';

import type { MerchantCard, MerchantProfileResponse } from '@cartio/shared';
import { useIsMutating, useMutationState } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import type { ComponentProps, MouseEvent } from 'react';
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
  /** `icon`: el corazón solo, en la tarjeta. `labeled`: Secundario "Favorito", en la ficha. */
  appearance?: 'icon' | 'labeled';
};

export function FavoriteButton({ merchant, className, appearance = 'icon' }: FavoriteButtonProps) {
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

  if (status === 'checking' || (status === 'authenticated' && favorites.isPending)) {
    return (
      <Skeleton
        className={cn(appearance === 'labeled' ? 'h-11 w-32' : 'size-11 rounded-full', className)}
      />
    );
  }

  if (status === 'visitor') {
    return (
      <HeartButton
        appearance={appearance}
        selected={false}
        aria-label={`Ingresá para marcar ${merchant.name} como favorito`}
        className={className}
        onClick={() => {
          const { pathname, search } = window.location;
          router.push(loginPath(`${pathname}${search}`));
        }}
      />
    );
  }

  if (favorites.isError) {
    // El rol admin no puede usar favoritos (RN-27). La API sigue siendo la autoridad; acá solo se
    // retira un control que para ese rol nunca puede funcionar.
    if (favorites.error instanceof ApiError && favorites.error.status === 403) return null;
    return (
      <HeartButton
        appearance={appearance}
        selected={false}
        disabled
        aria-label={`Favorito de ${merchant.name} no disponible`}
        className={className}
      />
    );
  }

  const retry = () => mutation.mutate(!selected);

  return (
    <div className={cn('flex flex-col items-end gap-2', className)}>
      <HeartButton
        appearance={appearance}
        selected={selected}
        aria-label={`Favorito de ${merchant.name}`}
        aria-pressed={selected}
        loading={pending}
        onClick={retry}
      />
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

type HeartButtonProps = ComponentProps<'button'> & {
  selected: boolean;
  loading?: boolean;
  appearance: 'icon' | 'labeled';
};

function blockClick(event: MouseEvent<HTMLButtonElement>) {
  event.preventDefault();
}

// Corazón de docs/screens.md › Tarjeta de comercio: de trazo `ink` sin marcar y relleno `orange`
// marcado (docs/design.md › Íconos), con 44 px de área. El estado lo dice `aria-pressed`, no el
// color. Mientras guarda queda `aria-busy` sin perder el foco, como el botón con `loading`.
function HeartButton({
  selected,
  loading = false,
  appearance,
  className,
  onClick,
  ...props
}: HeartButtonProps) {
  const heart = (
    <Heart aria-hidden="true" className={cn('size-6', selected ? 'fill-orange' : 'fill-paper')} />
  );

  if (appearance === 'labeled') {
    return (
      <Button
        variant="secondary"
        {...props}
        loading={loading}
        onClick={onClick}
        className={cn('[&_svg]:size-5', className)}
      >
        {heart}
        Favorito
      </Button>
    );
  }

  return (
    <button
      type="button"
      {...props}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={loading ? blockClick : onClick}
      className={cn(
        'inline-flex size-11 items-center justify-center rounded-full text-ink',
        'motion-safe:transition-transform motion-safe:duration-120 active:scale-90 motion-reduce:active:scale-100',
        'disabled:text-ink-muted',
        className,
      )}
    >
      {heart}
    </button>
  );
}
