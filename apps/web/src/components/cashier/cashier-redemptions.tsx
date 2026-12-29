'use client';

import {
  cashierRedemptionCodeRequestSchema,
  type CashierRedemptionPreviewResponse,
} from '@cartio/shared';
import { onlineManager } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useCashierRedemptions } from '@/lib/cashier/use-cashier-redemptions';
import {
  computeRemainingSeconds,
  formatRemainingTime,
  formatRedemptionCode,
} from '@/lib/redemptions/format-redemption';

type Step = 'entry' | 'pending' | 'review' | 'delivered' | 'closed' | 'access';
type Props = {
  merchantId: string;
  onExit: () => void;
  onAccessLost: () => void;
  onDeliveryPendingChange?: (pending: boolean) => void;
};

export function CashierRedemptions({
  merchantId,
  onExit,
  onAccessLost,
  onDeliveryPendingChange,
}: Props) {
  const [step, setStep] = useState<Step>('entry');
  const [found, setFound] = useState<CashierRedemptionPreviewResponse | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [invalidCode, setInvalidCode] = useState(false);
  const [activeDigit, setActiveDigit] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const codeInput = useRef<HTMLInputElement | null>(null);
  const operation = useRef<AbortController | null>(null);
  const idempotencyKey = useRef('');
  const { register, control, setValue, handleSubmit } = useForm<{ code: string }>({
    defaultValues: { code: '' },
  });
  const code = useWatch({ control, name: 'code' });
  const codeField = register('code');
  const { pending, preview, deliver } = useCashierRedemptions(merchantId, step === 'pending');

  const pendingAccessLost =
    step === 'pending' &&
    pending.error instanceof ApiError &&
    (pending.error.code === 'not_found' ||
      pending.error.code === 'forbidden' ||
      pending.error.status === 401);

  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    heading.current?.focus();
  }, [step, pendingAccessLost]);
  useEffect(() => {
    if (step !== 'review') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step]);

  function updateCode(value: string) {
    setValue('code', value.replace(/[^0-9]/g, '').slice(0, 6));
    setMessage('');
    setInvalidCode(false);
    setActiveDigit(Math.min(value.replace(/[^0-9]/g, '').length, 5));
  }

  function handleError(error: unknown, action: 'preview' | 'deliver') {
    if (error instanceof ApiError) {
      if (error.code === 'not_found' || error.code === 'forbidden' || error.status === 401) {
        setStep('access');
        onAccessLost();
        return;
      }
      if (error.code === 'redemption_code_invalid' || error.code === 'redemption_expired') {
        setStep('entry');
        setInvalidCode(true);
        setMessage(
          'Código inválido o vencido. Revisá los números con el cliente. Si pasaron 15 minutos, tiene que pedir el canje de nuevo.',
        );
        return;
      }
      if (error.code === 'member_cannot_redeem') {
        setStep('closed');
        setMessage(error.message);
        return;
      }
      if (error.status === 409) {
        setStep('closed');
        setMessage(error.message);
        return;
      }
      if (
        action === 'deliver' &&
        (error.status === 0 || error.status >= 500 || error.code === 'invalid_response')
      ) {
        setUncertain(true);
        setMessage('No pudimos comprobar el resultado. Reintentá la entrega.');
        return;
      }
      setMessage(error.message);
      return;
    }
    setMessage('No pudimos completar la operación. Probá de nuevo.');
  }

  async function search(input: { code: string }) {
    if (operation.current || !cashierRedemptionCodeRequestSchema.safeParse(input).success) return;
    if (!onlineManager.isOnline()) {
      setMessage('Sin conexión. Volvé a conectarte y buscá de nuevo.');
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setMessage('');
    try {
      const result = await preview.mutateAsync({ code: input.code, signal: controller.signal });
      if (!controller.signal.aborted) {
        setFound(result);
        idempotencyKey.current = crypto.randomUUID();
        setNow(Date.now());
        setStep('review');
      }
    } catch (error) {
      if (!controller.signal.aborted) handleError(error, 'preview');
    } finally {
      operation.current = null;
      preview.reset();
      setBusy(false);
    }
  }

  async function confirm() {
    if (!found || operation.current) return;
    if (!uncertain && computeRemainingSeconds(found.expiresAt, Date.now()) === 0) {
      setNow(Date.now());
      return;
    }
    if (!onlineManager.isOnline()) {
      setMessage('Sin conexión. Volvé a conectarte y confirmá de nuevo.');
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    onDeliveryPendingChange?.(true);
    setBusy(true);
    setMessage('');
    try {
      await deliver.mutateAsync({
        code: found.code,
        idempotencyKey: idempotencyKey.current,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) {
        setUncertain(false);
        onDeliveryPendingChange?.(false);
        setStep('delivered');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const resultUnknown =
          !(error instanceof ApiError) ||
          error.status === 0 ||
          error.status >= 500 ||
          error.code === 'invalid_response';
        if (!resultUnknown) {
          setUncertain(false);
          onDeliveryPendingChange?.(false);
        } else {
          setUncertain(true);
        }
        handleError(error, 'deliver');
      }
    } finally {
      operation.current = null;
      deliver.reset();
      setBusy(false);
    }
  }

  if (step === 'access' || pendingAccessLost) {
    return (
      <div>
        <h1 ref={heading} tabIndex={-1} className="sr-only">
          Caja no disponible
        </h1>
        <Banner tone="warning" title="La caja ya no está disponible." />
      </div>
    );
  }
  if (step === 'delivered')
    return (
      <div className="flex flex-col gap-4">
        <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
          Canje entregado
        </h1>
        <p role="status">
          Registramos la entrega de {found?.reward.name} a {found?.customerFirstName}.
        </p>
        <Button size="cashier" onClick={onExit}>
          Volver al inicio
        </Button>
      </div>
    );
  if (step === 'closed')
    return (
      <div className="flex flex-col gap-4">
        <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
          No entregues la recompensa
        </h1>
        <Banner tone="error" title={message} />
        <Button size="cashier" variant="secondary" onClick={onExit}>
          Volver al inicio
        </Button>
      </div>
    );
  if (step === 'pending')
    return (
      <div className="flex flex-col gap-4">
        <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
          Canjes pendientes
        </h1>
        <p>Se muestran hasta 50 canjes pendientes.</p>
        {pending.isPending ? (
          <div role="status" aria-busy="true" className="flex flex-col gap-3">
            <span className="sr-only">Cargando canjes…</span>
            <Skeleton className="h-20 w-full rounded-md" />
            <Skeleton className="h-20 w-full rounded-md" />
          </div>
        ) : pending.isError ? (
          <>
            <Banner tone="error" title="No pudimos cargar los canjes." />
            <Button size="cashier" onClick={() => void pending.refetch()}>
              Reintentar
            </Button>
          </>
        ) : pending.data.items.length === 0 ? (
          <p>No hay canjes pendientes.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {pending.data.items.map((item) => (
              <li key={item.id}>
                <Card>
                  <p className="font-bold">{item.reward.name}</p>
                  <p>
                    Para {item.customerFirstName} · {item.stampCost} sellos
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        )}
        <Button size="cashier" variant="secondary" onClick={() => setStep('entry')}>
          Volver
        </Button>
      </div>
    );
  if (step === 'review' && found)
    return (
      <div className="flex flex-col gap-4">
        <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
          Canje encontrado
        </h1>
        <p className="font-mono text-xl">{formatRedemptionCode(found.code)}</p>
        <Card>
          <p>Canje pendiente</p>
          <h2 className="font-display text-2xl font-bold">{found.reward.name}</h2>
          <p>
            Para {found.customerFirstName} · {found.stampCost} sellos
          </p>
          <p role="timer">
            Vence en {formatRemainingTime(computeRemainingSeconds(found.expiresAt, now))}
          </p>
        </Card>
        {uncertain ? (
          <p>No vuelvas a entregar la recompensa. Reintentá para comprobar el resultado.</p>
        ) : computeRemainingSeconds(found.expiresAt, now) === 0 ? (
          <Banner tone="error" title="Código vencido. No entregues la recompensa." />
        ) : (
          <p>Entregá la recompensa y después marcala. Los sellos se descuentan en ese momento.</p>
        )}
        {message && <Banner tone="error" title={message} />}
        <Button
          size="cashier"
          loading={busy}
          disabled={!uncertain && computeRemainingSeconds(found.expiresAt, now) === 0}
          onClick={() => void confirm()}
        >
          {uncertain ? 'Comprobar entrega' : 'Marcar como entregado'}
        </Button>
        <Button
          size="cashier"
          variant="secondary"
          disabled={busy || uncertain}
          onClick={() => {
            setMessage('');
            setStep('entry');
          }}
        >
          Volver
        </Button>
      </div>
    );
  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void handleSubmit(search)(event)}>
      <h1 ref={heading} tabIndex={-1} className="font-display text-3xl font-bold">
        Código de canje
      </h1>
      <p>Pedile al cliente el código de 6 dígitos de su app.</p>
      <label htmlFor="cashier-redemption-code">Código de canje de 6 dígitos</label>
      <div className="relative w-fit">
        <input
          {...codeField}
          ref={(element) => {
            codeField.ref(element);
            codeInput.current = element;
          }}
          id="cashier-redemption-code"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          disabled={busy}
          aria-invalid={invalidCode || undefined}
          aria-describedby={invalidCode ? 'cashier-code-error' : undefined}
          value={code}
          onChange={(event) => updateCode(event.target.value)}
          onSelect={(event) => setActiveDigit(Math.min(event.currentTarget.selectionStart ?? 0, 5))}
          className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
        />
        <div aria-hidden="true" className="flex gap-2 font-mono text-xl">
          {Array.from({ length: 6 }, (_, index) => (
            <span
              key={index}
              className={`grid h-12 w-10 place-items-center rounded-md border-2 bg-paper ${invalidCode ? 'border-error' : index === activeDigit ? 'border-blue shadow-sm' : 'border-ink'} ${index === 3 ? 'ml-3' : ''}`}
            >
              {code[index] ?? ''}
            </span>
          ))}
        </div>
      </div>
      <div aria-label="Teclado numérico" className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <Button
            key={digit}
            size="cashier"
            variant="secondary"
            disabled={busy}
            onClick={() => updateCode(code + digit)}
          >
            {digit}
          </Button>
        ))}
        <Button size="cashier" variant="secondary" disabled={busy} onClick={() => updateCode('')}>
          Borrar todo
        </Button>
        <Button
          size="cashier"
          variant="secondary"
          disabled={busy}
          onClick={() => updateCode(code + '0')}
        >
          0
        </Button>
        <Button
          size="cashier"
          variant="secondary"
          disabled={busy}
          onClick={() => updateCode(code.slice(0, -1))}
        >
          Borrar un dígito
        </Button>
      </div>
      {message && (
        <div id={invalidCode ? 'cashier-code-error' : undefined}>
          <Banner tone="error" title={message} />
        </div>
      )}
      {invalidCode && (
        <Button
          size="cashier"
          variant="secondary"
          onClick={() => {
            setInvalidCode(false);
            setMessage('');
            codeInput.current?.focus();
          }}
        >
          Corregir el código
        </Button>
      )}
      <Button type="submit" size="cashier" disabled={code.length !== 6} loading={busy}>
        Buscar canje
      </Button>
      <Button size="cashier" variant="secondary" disabled={busy} onClick={() => setStep('pending')}>
        Ver canjes pendientes
      </Button>
      <Button size="cashier" variant="secondary" disabled={busy} onClick={onExit}>
        Volver al inicio
      </Button>
    </form>
  );
}
