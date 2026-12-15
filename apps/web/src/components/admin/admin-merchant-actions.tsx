'use client';

import {
  adminMerchantDetailSchema,
  transferMerchantRequestSchema,
  type AdminMerchantSummary,
} from '@cartio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useSessionApiClient } from '@/lib/auth/session-provider';

type Merchant = Pick<AdminMerchantSummary, 'id' | 'name' | 'owner' | 'active'>;
type Action = 'transfer' | 'deactivate' | 'reactivate';

export function AdminMerchantActions({
  merchant,
  onSuccess,
}: {
  merchant: Merchant;
  onSuccess?: (message: string) => void;
}) {
  const client = useSessionApiClient();
  const cache = useQueryClient();
  const [dialog, setDialog] = useState<Action | null>(null);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const path = `/admin/merchants/${encodeURIComponent(merchant.id)}`;
  const action = useMutation({
    mutationFn: async (selected: Action) => {
      if (selected === 'transfer') {
        const parsed = transferMerchantRequestSchema.safeParse({ ownerEmail: email });
        if (!parsed.success) throw new Error('Ingresá un email válido.');
        return client.post(`${path}/transfer`, {
          auth: true,
          request: transferMerchantRequestSchema,
          response: adminMerchantDetailSchema,
          body: parsed.data,
        });
      }
      return client.post(`${path}/${selected}`, {
        auth: true,
        response: adminMerchantDetailSchema,
      });
    },
    onSuccess: async (_, selected) => {
      setDialog(null);
      setError('');
      setEmail('');
      const notice =
        selected === 'transfer'
          ? `Transferiste ${merchant.name}.`
          : selected === 'deactivate'
            ? `Desactivaste ${merchant.name}.`
            : `Reactivaste ${merchant.name}.`;
      if (onSuccess) onSuccess(notice);
      else setMessage(notice);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['admin-merchants'] }),
        cache.invalidateQueries({ queryKey: ['admin-merchant', merchant.id] }),
      ]);
    },
    onError: (err) => setError(err.message),
  });
  const open = (selected: Action, trigger: HTMLButtonElement) => {
    triggerRef.current = trigger;
    setError('');
    setMessage('');
    setDialog(selected);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        aria-label={`Transferir ${merchant.name}`}
        onClick={(event) => open('transfer', event.currentTarget)}
      >
        Transferir<span className="sr-only"> {merchant.name}</span>
      </Button>
      <Button
        variant={merchant.active ? 'destructive' : 'secondary'}
        aria-label={`${merchant.active ? 'Desactivar' : 'Reactivar'} ${merchant.name}`}
        onClick={(event) =>
          open(merchant.active ? 'deactivate' : 'reactivate', event.currentTarget)
        }
      >
        {merchant.active ? 'Desactivar' : 'Reactivar'}
        <span className="sr-only"> {merchant.name}</span>
      </Button>
      {message && <p role="status">{message}</p>}
      <Dialog
        open={dialog !== null}
        onOpenChange={(openValue) => {
          if (!openValue && !action.isPending) setDialog(null);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <DialogTitle>
            Confirmar{' '}
            {dialog === 'transfer'
              ? 'transferencia'
              : dialog === 'deactivate'
                ? 'desactivación'
                : 'reactivación'}{' '}
            de {merchant.name}
          </DialogTitle>
          <DialogDescription>Revisá la acción antes de confirmar.</DialogDescription>
          {dialog === 'transfer' && (
            <>
              <p>
                Dueño actual:{' '}
                {merchant.owner ? `${merchant.owner.name} · ${merchant.owner.email}` : 'Sin dueño'}
              </p>
              <p>
                El dueño actual dejará de serlo al confirmar. Cada comercio tiene un solo dueño.
              </p>
              <label>
                Email del nuevo dueño
                <input
                  className="block w-full rounded border-2 p-2"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
                <span>Debe ser una cuenta verificada y disponible.</span>
              </label>
            </>
          )}
          {dialog === 'deactivate' && (
            <p>
              El comercio dejará de aparecer públicamente. Sus clientes no podrán sumar sellos ni
              canjear, se cancelarán los canjes pendientes y sus miembros no podrán usar el panel ni
              el Modo caja. Las visitas recientes no podrán reseñarse mientras esté desactivado. Los
              sellos seguirán venciendo.
            </p>
          )}
          {dialog === 'reactivate' && <p>Los canjes cancelados no se restablecen.</p>}
          {error && <p role="alert">{error}</p>}
          <div className="flex gap-2">
            <Button
              disabled={action.isPending}
              onClick={() => {
                if (dialog) action.mutate(dialog);
              }}
            >
              Confirmar
            </Button>
            <Button variant="secondary" disabled={action.isPending} onClick={() => setDialog(null)}>
              Cancelar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
