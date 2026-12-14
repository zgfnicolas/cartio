'use client';

import { voidVisitRequestSchema, type MerchantVisit } from '@cartio/shared';
import { useState, type FormEvent } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import { Badge } from '@/components/ui/badge';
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
import { Field, FieldError, FieldLabel, useFieldControl } from '@/components/ui/field';
import { Skeleton } from '@/components/ui/skeleton';
import { accessDenied } from '@/lib/owner/access-denied';
import { visitTime } from '@/lib/owner/format-visit-time';
import { useMerchantVisits } from '@/lib/owner/use-merchant-visits';

const columns = ['Hora', 'Cliente', 'Método', 'Estado'] as const;

/** "Visitas de las últimas 24 h" y su anulación (HU-25, `14d-panel-metricas-desktop`). */
export function OwnerRecentVisits({ merchantId }: { merchantId: string }) {
  return (
    <section aria-labelledby="recent-visits" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="recent-visits" className="font-display text-xl font-bold">
          Visitas de las últimas 24 h
        </h2>
        <p className="text-sm text-ink-muted">
          Podés anular una visita dentro de las 24 h, con un motivo.
        </p>
      </div>
      <VisitsTable key={merchantId} merchantId={merchantId} />
    </section>
  );
}

function VisitsTable({ merchantId }: { merchantId: string }) {
  const { list, voidVisit } = useMerchantVisits(merchantId);
  const [selected, setSelected] = useState<MerchantVisit>();
  const [voided, setVoided] = useState<string>();

  if (list.isPending)
    return (
      <div aria-busy="true">
        <span className="sr-only">Cargando visitas…</span>
        <Skeleton className="h-48 w-full" />
      </div>
    );
  if (list.isError && (!list.data || accessDenied(list.error)))
    return (
      <div className="flex flex-col items-start gap-3">
        <FormAlert error={list.error} />
        <Button variant="secondary" onClick={() => void list.refetch()}>
          Reintentar
        </Button>
      </div>
    );

  const visits = list.data.pages.flatMap((page) => page.items);
  const now = new Date();

  function close() {
    setSelected(undefined);
    voidVisit.reset();
  }

  return (
    <>
      <p role="status" className="sr-only">
        {voided && `Anulaste la visita de ${voided}`}
      </p>
      {visits.length === 0 ? (
        <EmptyState icon="0" titleAs="h3" title="No hubo visitas en las últimas 24 h." />
      ) : (
        <div className="overflow-hidden rounded-md border-2 border-ink bg-paper">
          <table className="w-full text-left text-sm max-md:block">
            <caption className="sr-only">Visitas de las últimas 24 h</caption>
            <thead className="border-b-2 border-ink bg-sunken max-md:sr-only">
              <tr>
                {columns.map((column) => (
                  <th key={column} scope="col" className="px-3 py-2.5 font-semibold">
                    {column}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2.5">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody className="max-md:block">
              {visits.map((visit) => (
                <VisitRow
                  key={visit.visitId}
                  visit={visit}
                  now={now}
                  onVoid={() => {
                    setVoided(undefined);
                    setSelected(visit);
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.hasNextPage && (
        <Button
          variant="secondary"
          className="self-center"
          loading={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          Ver más
        </Button>
      )}

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open && !voidVisit.isPending) close();
        }}
      >
        {selected && (
          <VoidDialog
            visit={selected}
            now={now}
            error={voidVisit.error}
            pending={voidVisit.isPending}
            onCancel={close}
            onConfirm={(reason) =>
              voidVisit.mutate(
                { visitId: selected.visitId, reason },
                {
                  onSuccess: () => {
                    setVoided(selected.customerName);
                    close();
                  },
                },
              )
            }
          />
        )}
      </Dialog>
    </>
  );
}

const cell = 'px-3 py-2.5 max-md:p-0';

function VisitRow({ visit, now, onVoid }: { visit: MerchantVisit; now: Date; onVoid: () => void }) {
  const { time, yesterday } = visitTime(visit.createdAt, now);

  return (
    <tr className="border-b border-line-muted last:border-b-0 max-md:flex max-md:flex-col max-md:items-start max-md:gap-1 max-md:p-3">
      <td className={`${cell} font-mono whitespace-nowrap`}>{yesterday ? `Ayer ${time}` : time}</td>
      <td className={`${cell} font-semibold`}>{visit.customerName}</td>
      <td className={cell}>
        {visit.method === 'customer_scans'
          ? 'QR del comercio'
          : `QR del cliente · ${visit.staffName}`}
      </td>
      <td className={cell}>
        {visit.voided ? (
          <Badge className="border-error text-error">Anulada</Badge>
        ) : visit.stampRedeemed ? (
          <Badge className="bg-lime">Sello canjeado</Badge>
        ) : visit.hasReview ? (
          <Badge>Con reseña</Badge>
        ) : (
          'Sello en el cartón'
        )}
      </td>
      <td className={`${cell} text-right max-md:text-left`}>
        {visit.voided ? (
          <span className="text-xs text-ink-muted">Motivo: {visit.voidReason}</span>
        ) : visit.stampRedeemed ? (
          <span className="text-xs text-ink-muted">
            No se puede anular: el sello ya se usó en un canje
          </span>
        ) : (
          <Button
            variant="secondary"
            aria-label={`Anular la visita de ${visit.customerName} de las ${time}`}
            onClick={onVoid}
          >
            Anular
          </Button>
        )}
      </td>
    </tr>
  );
}

function ReasonInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const field = useFieldControl({});
  return (
    <textarea
      {...field}
      rows={3}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="w-full rounded-sm border-2 border-ink bg-paper p-3 font-sans text-base text-ink focus-visible:shadow-sm aria-invalid:border-error"
    />
  );
}

function VoidDialog({
  visit,
  now,
  error,
  pending,
  onCancel,
  onConfirm,
}: {
  visit: MerchantVisit;
  now: Date;
  error: Error | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();
  const { time, yesterday } = visitTime(visit.createdAt, now);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const parsed = voidVisitRequestSchema.safeParse({ reason });
    setReasonError(parsed.success ? undefined : parsed.error.issues[0]?.message);
    if (parsed.success) onConfirm(parsed.data.reason);
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>
          Anular la visita de {visit.customerName} {yesterday ? 'de ayer a las' : 'de las'} {time}
        </DialogTitle>
      </DialogHeader>
      {visit.hasReview && (
        <div className="rounded-md border-2 border-ink bg-sunken p-3 text-sm">
          <p className="font-semibold">Esta visita ya tiene una reseña</p>
          <p>
            La reseña no se oculta: queda denunciada a tu nombre, con este motivo, para que la
            revise el administrador.
          </p>
        </div>
      )}
      <DialogDescription className="text-ink">
        El sello sale de su cartón. La visita queda en el historial y sigue ocupando el día: no se
        puede volver a sumar {yesterday ? 'por ese día' : 'hoy'}.
      </DialogDescription>
      <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
        <FormAlert error={error} />
        <Field error={reasonError}>
          <FieldLabel>Motivo</FieldLabel>
          <ReasonInput value={reason} onChange={setReason} />
          <FieldError />
        </Field>
        <DialogFooter>
          <Button variant="secondary" disabled={pending} onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" variant="destructive" loading={pending}>
            Anular visita
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
