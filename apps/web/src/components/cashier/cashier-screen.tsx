'use client';

import { merchantMembershipSchema } from '@cartio/shared';
import { ArrowLeftRight, ChevronRight, Store } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type ComponentType } from 'react';
import type { QrCameraScannerProps } from '@/components/stamps/qr-camera-scanner';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useMerchantMemberships } from '@/lib/cashier/use-merchant-memberships';
import { useNavigationLock } from '@/lib/navigation/navigation-lock';
import { cashierPath, routes } from '@/lib/routes';
import { CashierCheckout } from './cashier-checkout';
import { CashierRedemptions } from './cashier-redemptions';

type Props = { merchantId?: string; Scanner?: ComponentType<QrCameraScannerProps> };

function accessDenied(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

export function CashierScreen({ merchantId, Scanner }: Props) {
  const [redemptionsOpen, setRedemptionsOpen] = useState(false);
  const [deliveryPending, setDeliveryPending] = useState(false);
  const { setLocked } = useNavigationLock();
  useEffect(() => () => setLocked(false), [setLocked]);
  const handleDeliveryPendingChange = (pending: boolean) => {
    setDeliveryPending(pending);
    setLocked(pending);
  };
  const user = useCurrentUser();
  const profile = user.data;
  const canOperate = profile?.role === 'customer' && profile.emailVerified;
  const memberships = useMerchantMemberships(canOperate);
  const parsedId = merchantMembershipSchema.shape.merchantId.safeParse(merchantId);
  const selected = parsedId.success
    ? memberships.data?.items.find((item) => item.merchantId === parsedId.data.toLowerCase())
    : undefined;

  return (
    <main className="flex flex-1 flex-col bg-cream text-ink">
      <header className="border-b-3 border-orange bg-ink px-4 py-4 text-cream sm:px-6">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
          <div className="min-w-0">
            {selected && (
              <p className="wrap-break-word font-display text-xl font-extrabold text-cream">
                {selected.name}
              </p>
            )}
            <p
              className={
                selected
                  ? 'font-mono text-xs text-cream/80'
                  : 'font-display text-xl font-extrabold text-cream'
              }
            >
              Modo caja{profile && selected ? ` · ${profile.name}` : ''}
            </p>
          </div>
          {!deliveryPending && (
            <Link
              href={routes.profile}
              className="inline-flex min-h-12 shrink-0 items-center rounded-md border-2 border-cream/60 px-4 font-sans text-sm font-bold text-cream transition-colors hover:border-lime hover:bg-lime hover:text-ink"
            >
              Salir
            </Link>
          )}
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
        {user.isError && (!profile || accessDenied(user.error)) ? (
          <>
            <Banner tone="error" title="No pudimos cargar tu sesión." />
            <Button size="cashier" onClick={() => void user.refetch()}>
              Reintentar
            </Button>
          </>
        ) : !profile || (canOperate && memberships.isPending) ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">Cargando Modo caja…</span>
            <Skeleton className="h-24 w-full" />
          </div>
        ) : !canOperate ? (
          <Banner
            tone="warning"
            title={
              profile.role === 'admin'
                ? 'Esta cuenta no puede operar en caja.'
                : 'Verificá tu email para usar el Modo caja.'
            }
          />
        ) : memberships.isError && (!memberships.data || accessDenied(memberships.error)) ? (
          <>
            <Banner tone="error" title="No pudimos cargar tus comercios." />
            <Button size="cashier" onClick={() => void memberships.refetch()}>
              Reintentar
            </Button>
          </>
        ) : merchantId !== undefined ? (
          !selected?.active ? (
            <>
              <Banner
                tone="warning"
                title={
                  selected ? 'Este comercio está desactivado.' : 'No tenés acceso a este comercio.'
                }
              />
              <Button asChild size="cashier" variant="secondary">
                <Link href={routes.cashier}>Ver mis comercios</Link>
              </Button>
            </>
          ) : (
            <>
              {!deliveryPending && (
                <Link
                  href={routes.cashier}
                  className="inline-flex min-h-11 self-start items-center gap-2 rounded-md border-2 border-ink bg-paper px-3.5 py-2 font-sans text-sm font-semibold text-ink no-underline shadow-sm transition-colors hover:bg-sunken"
                >
                  <ArrowLeftRight aria-hidden="true" className="size-4 shrink-0" />
                  <span>Cambiar de comercio</span>
                </Link>
              )}
              {redemptionsOpen ? (
                <CashierRedemptions
                  key={selected.merchantId}
                  merchantId={selected.merchantId}
                  onExit={() => {
                    handleDeliveryPendingChange(false);
                    setRedemptionsOpen(false);
                  }}
                  onDeliveryPendingChange={handleDeliveryPendingChange}
                  onAccessLost={() => {
                    void user.refetch();
                    void memberships.refetch();
                  }}
                />
              ) : (
                <CashierCheckout
                  key={selected.merchantId}
                  merchantId={selected.merchantId}
                  operatorName={profile.name}
                  onOpenRedemptions={() => setRedemptionsOpen(true)}
                  {...(Scanner ? { Scanner } : {})}
                  onAccessLost={() => {
                    void user.refetch();
                    void memberships.refetch();
                  }}
                />
              )}
            </>
          )
        ) : (
          <>
            <h1 className="font-display text-3xl font-bold">Elegí un comercio</h1>
            {memberships.data?.items.length ? (
              <ul className="flex flex-col gap-3" aria-label="Tus comercios">
                {memberships.data.items.map((item) => (
                  <li key={item.merchantId}>
                    {item.active ? (
                      <Button
                        asChild
                        size="cashier"
                        variant="secondary"
                        className="w-full justify-between"
                      >
                        <Link href={cashierPath(item.merchantId)}>
                          <span className="inline-flex items-center gap-2.5">
                            <Store aria-hidden="true" className="size-5 shrink-0" />
                            {item.name}
                          </span>
                          <ChevronRight
                            aria-hidden="true"
                            className="size-5 shrink-0 text-ink-muted"
                          />
                        </Link>
                      </Button>
                    ) : (
                      <Banner tone="warning" title={item.name} announce={false}>
                        Comercio desactivado
                      </Banner>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Tu cuenta no está asignada a ningún comercio.</p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
