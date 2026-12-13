'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { createReviewFlagRequestSchema } from '@cartio/shared';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';

import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetFooter,
  BottomSheetHeader,
  BottomSheetTitle,
} from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { ApiError } from '@/lib/api/api-error';
import { useReviewFlag } from '@/lib/reviews/use-review-flag';

type ReviewFlagForm = z.infer<typeof createReviewFlagRequestSchema>;

function reportErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'flag_already_exists') return 'Ya denunciaste esta reseña';
    if (error.code === 'rate_limited') {
      return 'Llegaste al límite de 10 denuncias por día, probá más tarde';
    }
    return error.message;
  }
  return 'Algo salió mal. Probá de nuevo';
}

export function ReviewFlagSheet({
  reviewId,
  authorName,
}: {
  reviewId: string;
  authorName: string;
}) {
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const flag = useReviewFlag(reviewId);
  const form = useForm<ReviewFlagForm>({
    resolver: zodResolver(createReviewFlagRequestSchema),
    defaultValues: { reason: '' },
  });

  const reason = useWatch({ control: form.control, name: 'reason' });
  const errorMessage = flag.isError ? reportErrorMessage(flag.error) : undefined;

  function close(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setSubmitted(false);
      flag.reset();
      form.reset();
    }
  }

  async function onSubmit(input: ReviewFlagForm) {
    try {
      await flag.mutateAsync(input);
      setSubmitted(true);
    } catch {
      // El error queda en la mutación para mostrar el mensaje específico sin borrar el motivo.
    }
  }

  return (
    <>
      <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
        Denunciar
      </Button>
      <BottomSheet open={open} onOpenChange={close}>
        <BottomSheetContent>
          <BottomSheetHeader>
            <BottomSheetTitle>Denunciar reseña</BottomSheetTitle>
          </BottomSheetHeader>
          <BottomSheetDescription>
            Reseña de {authorName} · Una denuncia por persona y reseña. La revisa el administrador.
          </BottomSheetDescription>
          {submitted ? (
            <>
              <BottomSheetBody>
                <p role="status" className="text-sm">
                  Recibimos tu denuncia. No te vamos a mandar un mail con el resultado.
                </p>
              </BottomSheetBody>
              <BottomSheetFooter>
                <Button onClick={() => close(false)}>Listo</Button>
              </BottomSheetFooter>
            </>
          ) : (
            <form onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}>
              <BottomSheetBody>
                <Field error={form.formState.errors.reason?.message}>
                  <FieldLabel htmlFor="review-flag-reason">Motivo *</FieldLabel>
                  <textarea
                    {...form.register('reason')}
                    id="review-flag-reason"
                    aria-describedby={`review-flag-reason-description${form.formState.errors.reason ? ' review-flag-reason-error' : ''}`}
                    rows={5}
                    aria-invalid={Boolean(form.formState.errors.reason)}
                    className="min-h-28 rounded border-2 border-ink bg-paper p-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    placeholder="Contanos qué tiene de malo esta reseña"
                  />
                  <p
                    id="review-flag-reason-description"
                    className="font-sans text-sm text-ink-muted"
                  >
                    {[...reason].length} de 500 caracteres
                  </p>
                  {form.formState.errors.reason?.message && (
                    <p
                      id="review-flag-reason-error"
                      role="alert"
                      className="font-sans text-sm text-error"
                    >
                      {form.formState.errors.reason.message}
                    </p>
                  )}
                </Field>
                <p className="text-sm text-ink-muted">
                  Las respuestas del comercio no se pueden denunciar.
                </p>
                {errorMessage && (
                  <p role="alert" className="text-sm text-error">
                    {errorMessage}
                  </p>
                )}
              </BottomSheetBody>
              <BottomSheetFooter>
                <Button variant="secondary" onClick={() => close(false)}>
                  Cancelar
                </Button>
                <Button type="submit" loading={flag.isPending}>
                  Enviar denuncia
                </Button>
              </BottomSheetFooter>
            </form>
          )}
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}
