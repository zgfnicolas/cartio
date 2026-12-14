'use client';

import { addMerchantStaffRequestSchema, type MerchantStaffMember } from '@cartio/shared';
import { useState, type FormEvent } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useMerchantMemberships } from '@/lib/cashier/use-merchant-memberships';
import { accessDenied } from '@/lib/owner/access-denied';
import { useMerchantStaff } from '@/lib/owner/use-merchant-staff';

// RN-40: las fechas visibles van en hora de Argentina.
const sinceFormatter = new Intl.DateTimeFormat('es-AR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Argentina/Buenos_Aires',
});

/** Errores que son del email cargado y van debajo del campo. */
const emailErrorCodes = ['staff_account_unavailable', 'merchant_membership_exists'];

const columns = ['Nombre', 'Email', 'Desde'] as const;

/** "Empleados" (HU-17, `14b-panel-empleados-desktop`). */
export function OwnerStaffScreen({ merchantId }: { merchantId: string }) {
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl font-bold">Empleados</h1>
        <p className="text-ink-muted">
          Los empleados usan el Modo caja para sumar sellos y entregar recompensas. No responden
          reseñas ni editan el comercio.
        </p>
      </header>
      <StaffContent key={merchantId} merchantId={merchantId} />
    </>
  );
}

function StaffContent({ merchantId }: { merchantId: string }) {
  const { list, add, remove } = useMerchantStaff(merchantId);
  const memberships = useMerchantMemberships(true);
  const merchantName = memberships.data?.items.find(
    (item) => item.merchantId === merchantId.toLowerCase(),
  )?.name;
  const [email, setEmail] = useState('');
  const [invalidEmail, setInvalidEmail] = useState(false);
  const [removing, setRemoving] = useState<MerchantStaffMember>();

  if (list.isPending)
    return (
      <div aria-busy="true" className="flex max-w-190 flex-col gap-4">
        <span className="sr-only">Cargando empleados…</span>
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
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

  const { staff, lookupsRemaining } = list.data;
  const addError = add.error;
  const emailError =
    addError instanceof ApiError && emailErrorCodes.includes(addError.code) ? addError : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (add.isPending) return;
    const parsed = addMerchantStaffRequestSchema.safeParse({ email });
    setInvalidEmail(!parsed.success);
    add.reset();
    if (parsed.success) add.mutate(parsed.data.email, { onSuccess: () => setEmail('') });
  }

  function closeDialog() {
    setRemoving(undefined);
    remove.reset();
  }

  return (
    <>
      <Card className="max-w-190 gap-3">
        <form noValidate className="flex flex-col gap-3" onSubmit={submit}>
          <CardTitle as="h2">Agregar empleado</CardTitle>
          <p className="text-sm text-ink-muted">
            La persona tiene que tener una cuenta de Cartio con el email verificado. No mandamos
            invitaciones.
          </p>
          {addError && !emailError && <FormAlert error={addError} />}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <Field
              className="flex-1"
              error={invalidEmail ? 'Ingresá un email válido' : emailError?.message}
            >
              <FieldLabel>Email</FieldLabel>
              <Input
                type="email"
                autoComplete="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <FieldError />
            </Field>
            <Button type="submit" className="sm:mt-6" loading={add.isPending}>
              Agregar
            </Button>
          </div>
          <p className="text-xs text-ink-muted">
            Podés hacer hasta 20 búsquedas por hora. Te quedan {lookupsRemaining}.
          </p>
        </form>
      </Card>

      {add.data && (
        <Banner
          tone="success"
          className="max-w-190"
          title={`Agregaste a ${add.data.name} como empleado`}
        >
          Ya puede abrir el Modo caja de {merchantName ?? 'tu comercio'}.
        </Banner>
      )}

      {staff.length === 0 ? (
        <EmptyState icon="0" title="Todavía no agregaste empleados." />
      ) : (
        <div className="max-w-205 overflow-hidden rounded-md border-2 border-ink bg-paper">
          <table className="w-full text-left text-sm max-md:block">
            <caption className="sr-only">Empleados del comercio</caption>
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
              {staff.map((member) => (
                <tr
                  key={member.userId}
                  className="border-b border-line-muted last:border-b-0 max-md:flex max-md:flex-col max-md:gap-1 max-md:p-3"
                >
                  <td className="px-3 py-2.5 font-semibold max-md:p-0">{member.name}</td>
                  <td className="px-3 py-2.5 break-all max-md:p-0">{member.email}</td>
                  <td className="px-3 py-2.5 font-mono max-md:p-0">
                    <span className="font-sans text-ink-muted md:sr-only">Desde </span>
                    {sinceFormatter.format(new Date(member.since))}
                  </td>
                  <td className="px-3 py-2.5 text-right max-md:p-0 max-md:pt-2 max-md:text-left">
                    <Button
                      variant="secondary"
                      className="text-error"
                      aria-label={`Quitar a ${member.name}`}
                      onClick={() => setRemoving(member)}
                    >
                      Quitar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) closeDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Quitar a {removing?.name}?</DialogTitle>
            <DialogDescription>
              Pierde el acceso al Modo caja en su próximo pedido. Los sellos que sumó siguen
              valiendo.
            </DialogDescription>
          </DialogHeader>
          <FormAlert error={remove.error} />
          <DialogFooter>
            <Button variant="secondary" disabled={remove.isPending} onClick={closeDialog}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              loading={remove.isPending}
              onClick={() => {
                if (!removing) return;
                // El aviso del alta deja de valer si se quita a alguien.
                add.reset();
                remove.mutate(removing.userId, { onSuccess: closeDialog });
              }}
            >
              Quitar empleado
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
