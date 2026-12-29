'use client';

import {
  reviewReplyRequestSchema,
  type ManagedReviewListQuery,
  type PublicReview,
  type ReviewReplyRequest,
} from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { FormAlert } from '@/components/auth/form-alert';
import { MerchantReviewCard } from '@/components/merchant-profile/merchant-review-card';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import {
  managedReviewKey,
  useManagedReviews,
  useOwnerReply,
} from '@/lib/owner/use-managed-reviews';
import { accessDenied } from '@/lib/owner/access-denied';
import { ApiError } from '@/lib/api/api-error';

type Filter = ManagedReviewListQuery['filter'];

function focusNotice(element: HTMLParagraphElement | null) {
  element?.focus();
}

export function OwnerReviews({ merchantId }: { merchantId: string }) {
  const [filter, setFilter] = useState<Filter>('unanswered');
  const [notice, setNotice] = useState('');
  const [recovery, setRecovery] = useState<{ reviewId: string; body: string }>();
  const filterButtons = useRef<Partial<Record<Filter, HTMLButtonElement | null>>>({});
  const cache = useQueryClient();
  const list = useManagedReviews(merchantId, filter);
  const showData = !accessDenied(list.error);
  const pages = showData ? list.data?.pages : undefined;
  const counts = pages?.[0]?.counts;
  const reviews = [
    ...new Map(
      pages?.flatMap(({ items }) => items.map((review) => [review.id, review] as const)),
    ).values(),
  ];

  return (
    <>
      <PageHeader
        title="Reseñas"
        description="Una respuesta por reseña, de hasta 1000 caracteres. Solo el dueño responde."
      />
      <div role="group" aria-label="Filtrar reseñas" className="flex flex-wrap gap-2">
        {(['unanswered', 'all'] as const).map((value) => (
          <Button
            key={value}
            ref={(button) => {
              filterButtons.current[value] = button;
            }}
            variant={filter === value ? 'blue' : 'secondary'}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {value === 'unanswered' ? 'Sin responder' : 'Todas'}
            {counts && ` · ${counts[value]}`}
          </Button>
        ))}
      </div>
      <p role="status" className={notice ? 'text-success' : 'sr-only'}>
        {notice}
      </p>
      {recovery && showData && (
        <div className="flex flex-col items-start gap-2 rounded-md border-2 border-ink bg-sunken p-3">
          <p role="alert" tabIndex={-1} ref={focusNotice}>
            Esta reseña ya tiene una respuesta. Conservamos tu borrador para que revises la
            respuesta en «Todas». Si elegís editarla, vas a encontrar tu borrador en el formulario.
          </p>
          <label className="w-full">
            Borrador conservado
            <textarea
              readOnly
              value={recovery.body}
              rows={2}
              className="min-h-11 w-full rounded-sm border-2 border-ink bg-paper px-3 py-2.5 font-sans text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-invalid:border-error disabled:bg-sunken disabled:text-ink-muted"
            />
          </label>
          <Button
            variant="secondary"
            onClick={() => {
              filterButtons.current[filter]?.focus();
              setRecovery(undefined);
            }}
          >
            Descartar borrador
          </Button>
        </div>
      )}
      {list.isPending && (
        <div role="status" aria-busy="true" className="flex flex-col gap-3">
          <span className="sr-only">Cargando reseñas…</span>
          <Skeleton className="h-32 w-full rounded-md" />
          <Skeleton className="h-32 w-full rounded-md" />
        </div>
      )}
      {list.isError && (
        <div className="flex flex-col items-start gap-2">
          <FormAlert error={list.error} />
          <Button variant="secondary" onClick={() => void list.refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {pages && reviews.length === 0 && (
        <EmptyState
          icon="0"
          title={counts?.all === 0 ? 'Todavía no hay reseñas.' : 'No hay reseñas sin responder.'}
        />
      )}
      {reviews.map((review) => (
        <MerchantReviewCard
          key={review.id}
          review={review}
          ownerReplyActions={
            <OwnerReplyActions
              merchantId={merchantId}
              review={review}
              recoveredBody={recovery?.reviewId === review.id ? recovery.body : undefined}
              announce={(message, kind) => {
                setNotice(message);
                if (recovery?.reviewId === review.id) setRecovery(undefined);
                if (kind === 'create' && filter === 'unanswered')
                  filterButtons.current[filter]?.focus();
              }}
              onConflict={(body) => {
                setNotice('');
                setRecovery({ reviewId: review.id, body });
                setFilter('all');
                void cache.invalidateQueries({ queryKey: managedReviewKey(merchantId) });
              }}
            />
          }
        />
      ))}
      {pages && list.hasNextPage && (
        <Button
          className="self-start"
          variant="secondary"
          loading={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          Ver más reseñas
        </Button>
      )}
    </>
  );
}

function OwnerReplyActions({
  merchantId,
  review,
  announce,
  recoveredBody,
  onConflict,
}: {
  merchantId: string;
  review: PublicReview;
  announce: (message: string, kind: 'create' | 'edit' | 'delete') => void;
  recoveredBody: string | undefined;
  onConflict: (body: string) => void;
}) {
  const mutation = useOwnerReply(merchantId, review.id);
  const fieldId = useId();
  const [mode, setMode] = useState<'idle' | 'create' | 'edit' | 'delete'>('idle');
  const replyButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const restoreReplyFocus = useRef(false);
  const form = useForm<ReviewReplyRequest>({
    resolver: zodResolver(reviewReplyRequestSchema),
    defaultValues: { body: '' },
  });
  const { register, reset, setFocus, control, handleSubmit, formState } = form;
  const draft = useWatch({ control, name: 'body' });
  const length = [...draft.trim()].length;
  const isEditing = mode === 'create' || mode === 'edit';
  const fieldError =
    formState.errors.body &&
    (length > 1000 ? 'La respuesta supera los 1000 caracteres.' : formState.errors.body.message);

  useEffect(() => {
    if (isEditing) setFocus('body');
    else if (restoreReplyFocus.current) {
      restoreReplyFocus.current = false;
      replyButton.current?.focus();
    }
  }, [isEditing, setFocus]);

  function open(next: typeof mode) {
    if (mutation.isPending) return;
    mutation.reset();
    if (isEditing && next === 'idle') restoreReplyFocus.current = true;
    setMode(next);
    reset({ body: recoveredBody ?? review.reply?.body ?? '' });
  }

  async function submit(body: ReviewReplyRequest) {
    if (mutation.isPending || (mode !== 'create' && mode !== 'edit')) return;
    try {
      await mutation.mutateAsync({ kind: mode, body });
      restoreReplyFocus.current = true;
      setMode('idle');
      announce(mode === 'create' ? 'Publicaste tu respuesta.' : 'Guardaste la respuesta.', mode);
    } catch (error) {
      if (
        mode === 'create' &&
        error instanceof ApiError &&
        error.code === 'review_reply_already_exists'
      ) {
        mutation.reset();
        setMode('idle');
        onConflict(draft);
      }
    }
  }

  async function remove() {
    if (mutation.isPending) return;
    try {
      await mutation.mutateAsync({ kind: 'delete' });
      setMode('idle');
      announce('Borraste tu respuesta.', 'delete');
    } catch {
      // El diálogo queda abierto para informar el error y permitir reintentar.
    }
  }

  return (
    <>
      {isEditing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => void handleSubmit(submit)(event)}
        >
          <FormAlert error={mutation.error} />
          <label htmlFor={fieldId} className="font-semibold">
            Tu respuesta
          </label>
          <textarea
            id={fieldId}
            rows={4}
            disabled={mutation.isPending}
            className="min-h-11 w-full rounded-sm border-2 border-ink bg-paper px-3 py-2.5 font-sans text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-invalid:border-error disabled:bg-sunken disabled:text-ink-muted"
            aria-invalid={Boolean(fieldError)}
            aria-describedby={`${fieldId}-help ${fieldId}-count${fieldError ? ` ${fieldId}-error` : ''}`}
            {...register('body')}
          />
          <div className="flex flex-wrap justify-between gap-2 text-sm text-ink-muted">
            <p id={`${fieldId}-help`}>Se ve debajo de la reseña, con el nombre del comercio.</p>
            <p id={`${fieldId}-count`}>{length} / 1000</p>
          </div>
          {fieldError && (
            <p id={`${fieldId}-error`} role="alert" className="text-error">
              {fieldError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={mutation.isPending} onClick={() => open('idle')}>
              Cancelar
            </Button>
            <Button type="submit" loading={mutation.isPending}>
              {mode === 'create' ? 'Publicar respuesta' : 'Guardar respuesta'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button
            ref={replyButton}
            variant="secondary"
            onClick={() => open(review.reply ? 'edit' : 'create')}
          >
            {review.reply ? 'Editar respuesta' : 'Responder'}
          </Button>
          {review.reply && (
            <Button ref={deleteButton} variant="destructive" onClick={() => open('delete')}>
              Borrar respuesta
            </Button>
          )}
        </div>
      )}
      <Dialog
        open={mode === 'delete'}
        onOpenChange={(isOpen) => {
          if (!isOpen) open('idle');
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (deleteButton.current ?? replyButton.current)?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>¿Borrar tu respuesta?</DialogTitle>
            <DialogDescription>
              La reseña volverá a aparecer entre las que están sin responder.
            </DialogDescription>
          </DialogHeader>
          <FormAlert error={mode === 'delete' ? mutation.error : null} />
          <DialogFooter>
            <Button variant="secondary" disabled={mutation.isPending} onClick={() => open('idle')}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              loading={mutation.isPending}
              onClick={() => void remove()}
            >
              Confirmar borrado
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
