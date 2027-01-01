'use client';

import {
  acceptReviewFlagResponseSchema,
  hideReviewRequestSchema,
  rejectReviewFlagResponseSchema,
} from '@cartio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { ApiError } from '@/lib/api/api-error';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { merchantProfileKeys } from '@/lib/merchant-profile/use-merchant-profile';
import { homeKeys } from '@/lib/home/home-keys';
import { menuItemCatalogKeys } from '@/lib/menu/menu-item-keys';
import { merchantKeys } from '@/lib/merchants/use-merchants-list';

export const moderationKey = ['admin-review-moderation'] as const;
type Action =
  { kind: 'accept' | 'reject'; flagId: string } | { kind: 'hide' | 'restore'; reviewId: string };

const labels = {
  accept: 'Aceptar y ocultar',
  reject: 'Rechazar',
  hide: 'Ocultar reseña',
  restore: 'Restaurar',
};
const descriptions = {
  accept: 'Se resolverán todas las denuncias abiertas y se ocultará la reseña con sus fotos.',
  reject: 'Se resolverán todas las denuncias abiertas y la reseña conservará su estado.',
  hide: 'La reseña y sus fotos dejarán de verse en la ficha pública.',
  restore: 'La reseña volverá a publicarse y a contar para la puntuación.',
};
const notices = {
  accept: 'Denuncias aceptadas.',
  reject: 'Denuncias rechazadas.',
  hide: 'Reseña ocultada.',
  restore: 'Reseña restaurada.',
};
const conflicts: Record<string, string> = {
  flag_already_resolved: 'Estas denuncias ya se resolvieron.',
  review_already_hidden: 'Esta reseña ya está oculta.',
  review_not_hidden: 'Esta reseña ya no está oculta.',
  review_not_restorable: 'No se puede restaurar una reseña cuya visita está anulada.',
};

export function ReviewModerationAction({
  action,
  subject,
  label,
  description,
  onNotice,
}: {
  action: Action;
  subject: string;
  label?: string;
  description?: string;
  onNotice?: (notice: string) => void;
}) {
  const client = useSessionApiClient();
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const refresh = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: moderationKey }),
      cache.invalidateQueries({ queryKey: merchantProfileKeys.all }),
      cache.invalidateQueries({ queryKey: merchantKeys.all }),
      // Un puntaje moderado también cambia los destacados de la portada y el catálogo de platos.
      cache.invalidateQueries({ queryKey: homeKeys.highlights }),
      cache.invalidateQueries({ queryKey: menuItemCatalogKeys.all }),
    ]);
  };
  const mutation = useMutation({
    mutationFn: async () => {
      if (action.kind === 'accept' || action.kind === 'reject') {
        await client.post(
          `/admin/review-flags/${encodeURIComponent(action.flagId)}/${action.kind}`,
          {
            auth: true,
            response:
              action.kind === 'accept'
                ? acceptReviewFlagResponseSchema
                : rejectReviewFlagResponseSchema,
          },
        );
      } else if ('reviewId' in action) {
        const path = `/admin/reviews/${encodeURIComponent(action.reviewId)}/${action.kind}`;
        if (action.kind === 'hide')
          await client.post(path, {
            auth: true,
            request: hideReviewRequestSchema,
            body: { reason: reason.trim() || undefined },
          });
        else await client.post(path, { auth: true });
      }
    },
    onSuccess: async () => {
      setOpen(false);
      onNotice?.(notices[action.kind]);
      await refresh();
    },
    onError: async (failure) => {
      if (failure instanceof ApiError && (failure.status === 409 || failure.status === 404)) {
        const notice = conflicts[failure.code] ?? failure.message;
        if (onNotice) {
          setOpen(false);
          onNotice(notice);
        } else {
          setError(notice);
        }
        await refresh();
      } else {
        setError(failure.message);
      }
    },
  });
  const variant = action.kind === 'hide' || action.kind === 'accept' ? 'destructive' : 'secondary';
  const actionLabel = label ?? labels[action.kind];
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (mutation.isPending) return;
        if (next) {
          setReason('');
          setError('');
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={variant} aria-label={`${actionLabel} · ${subject}`}>
          {actionLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>
          {actionLabel} · {subject}
        </DialogTitle>
        <DialogDescription>{description ?? descriptions[action.kind]}</DialogDescription>
        {action.kind === 'hide' && (
          <label>
            Motivo (opcional)
            <textarea
              className="block w-full rounded-md border-2 border-ink p-2"
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <DialogClose asChild>
            <Button variant="secondary" disabled={mutation.isPending}>
              Cancelar
            </Button>
          </DialogClose>
          <Button variant={variant} loading={mutation.isPending} onClick={() => mutation.mutate()}>
            Confirmar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
